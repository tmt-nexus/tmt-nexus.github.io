"""Test the directory without network or public writes."""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
def make_profile(owner,repo,creator,description="",listed=False,site=None):
    title = creator+"'s MyTube"
    return dict(owner=owner, repo=repo, title=title, name=title, description=description,
                listed=listed, platform="MyTube", version=1,
                site=site or f"https://{owner}.github.io/{repo}/")

URL = "https://directory.test/"
profiles = {
    "sam":make_profile("sam","tv","Sam","Art <b>and animation</b>",listed=True),
    "alex":make_profile("alex","tv","Alex","Walks",site="https://alex.test/films/",listed=True),
    "hidden":make_profile("hidden","tv","Hidden"),
    "fake":make_profile("other","tv","Wrong",listed=True),
    "unsafe":dict(make_profile("unsafe","tv","Unsafe",listed=True),site="javascript:alert(1)"),
    "different":dict(make_profile("different","tv","Other",listed=True),platform="Other"),
}


def route(request):
    url = request.request.url
    if url.startswith(URL):
        request.fulfill(path=ROOT/(url[len(URL):] or "index.html"))
    elif url.endswith("/channels.json"):
        request.fulfill(json=[owner+"/tv" for owner in profiles if owner!="sam" and owner!="newcreator"]+["bad/../repo","sam/tv"])
    elif url.startswith("https://api.github.com/search/"):
        request.fulfill(json={"items":[{"full_name":"sam/tv","topics":["mytube-channel"]}]})
    elif url.split("?")[0].endswith("/mytube.json"):
        request.fulfill(json=profiles[url.split("/")[3]])
    elif url.endswith("/channel-art.json"):
        request.fulfill(json={"version":1,"images":{}})
    elif url.endswith("banner.png") or ".png?size=" in url:
        request.fulfill(path=ROOT/"play.svg",content_type="image/svg+xml")
    else:
        request.fulfill(status=404,body="")


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome",headless=True)
    page = browser.new_page(has_touch=True,viewport={"width":1280,"height":840})
    page.set_default_timeout(5000)
    errors = []
    page.on("pageerror",lambda e:errors.append(e))
    page.route("**/*",route)
    page.goto(URL)
    page.wait_for_selector("article")
    assert page.locator("article").count()==2 and not page.locator("video, .info b").count()
    assert page.locator("h2 a").first.inner_text()=="Sam's MyTube"
    page.wait_for_function("document.querySelector('article .cover img').naturalWidth > 0")
    page.select_option("#sort","alpha")
    assert page.locator(".domain").first.get_attribute("href")=="https://alex.test/films/"
    for selector in (".cover",".profile-link","h2 a",".domain",".visit"):
        assert page.locator(selector).first.get_attribute("href")=="https://alex.test/films/"
    assert page.title()=="The MyTube Nexus"
    assert page.locator(".source").get_attribute("href")=="https://github.com/tmt-nexus/tmt-nexus.github.io"
    page.keyboard.press("/")
    page.keyboard.type("walks")
    assert page.locator("article").count()==1
    page.locator(".save").click()
    page.locator("#theme").click()
    page.reload()
    page.locator("[data-filter=saved]").tap()
    page.wait_for_selector("article")
    assert page.locator("article").count()==1 and page.locator("html.light").count()
    assert page.locator("article .visit").get_attribute("href")=="https://alex.test/films/"
    page.locator(".save").tap()
    assert page.locator("#empty").is_visible()
    page.locator("[data-filter=all]").tap()
    for width in (320,375,680,768,1100,1440):
        page.set_viewport_size({"width":width,"height":800})
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"),width
    page.set_viewport_size({"width":375,"height":812})
    page.locator("#create").tap()
    assert page.locator("dialog a").first.get_attribute("href").endswith("/MyTube/generate")
    page.keyboard.press("Escape")
    assert not page.locator("dialog").is_visible()
    profiles["sam"]["listed"] = False
    page.locator("#refresh").tap()
    page.wait_for_function("document.querySelectorAll('article').length === 1")
    page.fill("#query","no match")
    assert page.locator("#empty").is_visible()
    profiles["newcreator"]=make_profile("newcreator","tv","New Creator",listed=True)
    page.fill("#query","https://github.com/newcreator/tv/")
    page.keyboard.press("Enter")
    page.wait_for_selector("[data-id='newcreator/tv']")
    assert page.locator("article").count()==1
    assert not errors,errors
    print("Passed Nexus opt-in, identity checks, sorting, search, bookmarks, theme, refresh, keyboard and touch.")
    browser.close()
