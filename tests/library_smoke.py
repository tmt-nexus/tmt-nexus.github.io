"""Chrome integration test. Pass the path to a local MyTube template checkout."""
import json
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
CREATOR = Path(sys.argv[1]).resolve() if len(sys.argv)>1 else ROOT.parent/"MyTube"
sys.path.insert(0,str(CREATOR))
import build_site
from mytube_config import make_profile

NEXUS = "https://tmt-nexus.github.io/"
emulate = "--likes" in sys.argv
profiles = {
    "alex":make_profile("alex","films","Alex",site="https://alex.example/tv/",listed=True),
    "jo":make_profile("jo","films","Jo",listed=True,accent="#15b853"),
}
pages = {key:build_site.render(profile) for key,profile in profiles.items()}
errors = []


def feed(key):
    return [dict(id=123,tag_name="mytube/v1/clip/public",name=key+" clip",body="",
                 published_at="2026-10-15T14:30:00Z",
                 assets=[{"name":"clip.mp4","browser_download_url":profiles[key]["site"]+"clip.mp4"}])]


def serve(route):
    raw = route.request.url
    url = urlsplit(raw)
    if emulate and url.hostname=="tmt-nexus-likes.web.app":
        if url.path=="/__/firebase/init.json":
            route.fulfill(json={"projectId":"tmt-nexus-likes","apiKey":"demo"})
        else:
            assert url.path in ("/session.html","/session.js")
            route.fulfill(path=ROOT/"hosting"/url.path[1:])
    elif emulate and url.hostname=="identitytoolkit.googleapis.com":
        assert urlsplit(route.request.frame.url).hostname=="tmt-nexus-likes.web.app"
        response=route.fetch(url="http://127.0.0.1:9098/identitytoolkit.googleapis.com"+url.path+"?key=demo")
        route.fulfill(response=response)
    elif emulate and url.hostname=="tmt-nexus-likes-default-rtdb.firebaseio.com":
        response=route.fetch(url="http://127.0.0.1:9097"+url.path+"?ns=demo-mytube-default-rtdb&"+url.query)
        route.fulfill(response=response)
    elif url.hostname=="tmt-nexus.github.io":
        file = ROOT/url.path.lstrip("/")
        route.fulfill(path=file/"index.html" if file.is_dir() else file)
    elif raw.endswith("/channels.json"):
        route.fulfill(json=["alex/films","jo/films"])
    elif raw.endswith("/mytube.json"):
        route.fulfill(json=profiles[url.path.split("/")[1]])
    elif raw.endswith("channel-art.json"):
        route.fulfill(json={"version":1,"images":{}})
    elif url.hostname=="api.github.com":
        route.fulfill(json=feed(url.path.split("/")[2]) if url.path.endswith("/releases") else [])
    elif url.path.endswith(".mp4"):
        start = int(route.request.headers.get("range","bytes=0-")[6:].split("-")[0])
        route.fulfill(status=206,body=media[start:],content_type="video/mp4",
                      headers={"Accept-Ranges":"bytes","Content-Range":f"bytes {start}-{len(media)-1}/{len(media)}"})
    elif url.hostname in ("jo.github.io","alex.example"):
        route.fulfill(body=pages[url.hostname.split(".")[0]],content_type="text/html")
    elif ".png" in url.path:
        route.fulfill(path=ROOT/"play.svg",content_type="image/svg+xml")
    else:
        route.fulfill(status=404,body="")


def play_and_like(scope):
    scope.locator(".card a").first.click()
    video = scope.locator("video").first
    video.evaluate("v=>{v.muted=true;return v.play()}")
    expect(scope.locator("#position")).to_have_text("0:01")
    video.evaluate("v=>v.pause()")
    scope.locator("[data-like=clip]").click()
    expect(scope.locator("[data-like=clip]")).to_have_attribute("aria-pressed","true")
    if emulate:
        expect(scope.locator("[data-votes]")).to_have_text("1")


with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    clip = Path(tmp)/"clip.mp4"
    subprocess.run(["ffmpeg","-loglevel","error","-f","lavfi","-i","testsrc=size=200x120:rate=10",
                    "-t","10","-pix_fmt","yuv420p","-c:v","libx264","-movflags","+faststart",str(clip)],check=True)
    media = clip.read_bytes()
    browser = pw.chromium.launch(channel="chrome",headless=True,args=["--mute-audio"])
    ctx = browser.new_context(has_touch=True,viewport={"width":1280,"height":800})
    ctx.set_default_timeout(6500)
    ctx.on("page",lambda page:page.on("pageerror",lambda exc:errors.append(str(exc))))
    ctx.route("**/*",serve)
    direct = ctx.new_page()
    direct.goto(profiles["alex"]["site"])
    play_and_like(direct)
    direct.locator("#menu").click()
    with ctx.expect_page() as opened:
        direct.locator("[data-nexus=history]").click()
    page = opened.value
    expect(page.locator(".creator")).to_have_text("Alex's MyTube")
    assert not urlsplit(page.url).fragment
    page.locator(".brand").click()
    assert not page.locator("video").count()
    directory = page.url
    page.locator("article[data-id='jo/films'] .visit").click()
    expect(page).to_have_url(profiles["jo"]["site"])
    expect(page.locator(".channel h1")).to_have_text("Jo's MyTube")
    expect(page.locator(".brand rect")).to_have_css("fill","rgb(21, 184, 83)")
    assert page.evaluate("window.top===window") and not page.locator("iframe").count()
    page.go_back()
    expect(page).to_have_url(directory)
    page.locator("article[data-id='jo/films'] .cover").tap()
    expect(page).to_have_url(profiles["jo"]["site"])
    play_and_like(page)
    page.locator("video").evaluate("v=>v.currentTime=5")
    page.wait_for_function("document.querySelector('video').currentTime>=5")
    page.locator("#menu").click()
    jo=page
    with ctx.expect_page() as opened:
        jo.locator("[data-nexus=liked]").click()
    page=opened.value
    expect(page.locator(".watch")).to_have_count(2)
    expect(page.locator(".creator").first).to_have_text("Jo's MyTube")
    expect(page.locator(".creator").first).to_have_attribute("href",profiles["jo"]["site"])
    expect(page.locator(".watch").first).to_have_attribute("href",profiles["jo"]["site"]+"?video=clip&play=1&t=5")
    page.select_option("#filter","alex/films")
    expect(page.locator(".watch")).to_have_count(1)
    expect(page.locator(".watch")).to_have_attribute("href",profiles["alex"]["site"]+"?video=clip&play=1")
    page.select_option("#filter","")
    page.fill("#query","jo")
    expect(page.locator("h2")).to_have_text("jo clip")
    page.fill("#query","")
    for width in (320,375,768,1440):
        page.set_viewport_size({"width":width,"height":800})
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"),width
    page.locator(".caption button").first.tap()
    expect(page.locator(".watch")).to_have_count(1)
    expect(jo.locator("[data-like=clip]")).to_have_attribute("aria-pressed","false")
    if emulate:
        page.wait_for_function("""async () => {
          const totals = await videoLikes.totals();
          return totals['jo!films']['video:clip']===0 && totals['alex!films']['video:clip']===1;
        }""",polling=250)
    page.locator("#history").click()
    page.reload()
    expect(page.locator(".watch")).to_have_count(2)
    page.locator(".watch").filter(has_text="jo clip").click()
    expect(page).to_have_url(profiles["jo"]["site"]+"?video=clip&play=1&t=5")
    expect(page.locator("[data-like=clip]")).to_have_attribute("aria-pressed","false")
    page.wait_for_function("document.querySelector('video')?.currentTime>=5")
    page.go_back()
    expect(page.locator(".watch")).to_have_count(2)
    page.once("dialog",lambda dialog:dialog.accept())
    page.locator("#clear").click()
    expect(page.locator("#empty")).to_be_visible()
    page.locator("#liked").click()
    expect(page.locator(".watch")).to_have_count(1)
    if emulate:
        page.locator(".caption button").click()
        page.wait_for_function("async()=> (await videoLikes.totals())['alex!films']['video:clip']===0",polling=250)
        page.wait_for_function("""() => !Object.keys(localStorage).some(k=>
            k.startsWith('mytube:vote:1:') && JSON.parse(localStorage.getItem(k)).dirty)""")
        print("Passed independent public counters and removing both direct votes from the library.")
    for suffix,target in [("", ""),("#short=clip&t=5&play=1","?short=clip&t=5&play=1"),("#video=clip&play=1","?video=clip&play=1")]:
        page.goto(NEXUS+"library/?channel=alex%2Ffilms"+suffix)
        expect(page).to_have_url(profiles["alex"]["site"]+target)
        assert page.evaluate("window.top===window")
    page.goto(NEXUS+"library/?channel=invalid")
    expect(page.locator("#libraryStatus")).to_be_visible()
    assert not page.locator("iframe").count()
    assert not errors,errors
    print("Passed direct import, cross-site playback, two channels with one video ID, filtering, persistence, unlike and history clearing.")
    ctx.unroute_all(behavior="wait")
    browser.close()
