"""Popular channels must be ranked across the full public catalog."""
import json
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
site = "https://tmt-nexus.github.io/"
names = ["amy","bo","cal","dan","eve","frank"]+["empty"+str(i) for i in range(25)]+["zed"]
counts = {"amy!tv":{"video:a":5,"short:b":4,"post:pic":30},
          "bo!tv":{"video:a":7,"video:hidden":1_000_000,"short:later":100,"video:draft":90},
          "cal!tv":{"video:a":11},"dan!tv":{"video:a":8},
          "eve!tv":{"video:a":4000},"frank!tv":{"video:deleted":200},
          "zed!tv":{"video:a":6,"short:b":6}}
fail=False


def release(key,kind="video",suffix="",**meta):
    data=dict(id=key,type=kind,**meta)
    return dict(tag_name=f"mytube/v1/{key}/public"+suffix,body="<!-- mytube:"+json.dumps(data)+" -->",
                assets=[dict(name="test.mp4")],draft=bool(meta.get("draft")))


def route(r):
    url=urlsplit(r.request.url)
    path=url.path
    if url.hostname=="tmt-nexus.github.io":
        r.fulfill(path=ROOT/(path.lstrip("/") or "index.html"))
    elif path.endswith("counts.json"):
        if fail:r.fulfill(status=503,body="")
        else:r.fulfill(json=counts)
    elif path.endswith("channels.json"):
        r.fulfill(json=[n+"/tv" for n in names])
    elif path.endswith("mytube.json"):
        name=path.split("/")[1]
        r.fulfill(json=dict(platform="MyTube",version=1,listed=name!="eve",owner=name,repo="tv",
                           title=name.title()+"'s MyTube",name=name,description="Channel by "+name,
                           site=f"https://{name}.github.io/tv/"))
    elif path.endswith("releases"):
        name=path.split("/")[2]
        entries=[release("a",suffix="/part-001-of-002"),release("a",suffix="/part-002-of-002"),
                 release("b","short"),release("pic","post"), release("hidden",hidden=True),
                 release("later","short",scheduledAt="2099-01-01"),release("draft",draft=True)]
        if name=="zed" and url.query.endswith("page=1"):
            entries=[release("pic","post")]*100
        r.fulfill(json=entries)
    elif path.endswith("channel-art.json"):
        r.fulfill(json={})
    elif path.endswith(".png"):
        r.fulfill(path=ROOT/"play.svg",content_type="image/svg+xml")
    else:r.fulfill(status=404,body="")


with sync_playwright() as pw:
    browser=pw.chromium.launch(channel="chrome",headless=True)
    page=browser.new_page(has_touch=True)
    page.set_default_timeout(6000)
    errors=[]
    page.on("pageerror",lambda exc:errors.append(str(exc)))
    page.route("**/*",route)
    page.goto(site)
    expect(page.locator("#more")).to_be_visible()
    page.locator("[data-filter=popular]").tap()
    expect(page.locator(".score b")).to_have_text(["12 likes","11 likes","9 likes"])
    expect(page.locator("article h2")).to_have_text(["Zed's MyTube","Cal's MyTube","Amy's MyTube"])
    expect(page.locator(".visit").first).to_have_attribute("href","https://zed.github.io/tv/")
    assert not page.locator("#sort").is_visible() and not page.locator("#more").is_visible()
    page.fill("#query","amy")
    expect(page.locator(".score strong")).to_have_text("#3")
    page.fill("#query","")
    for width in (320,360,390,414,420,540,760,980,1366):
        page.set_viewport_size({"width":width,"height":840})
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"),width
        assert page.locator("[data-filter=popular]").evaluate("b=>b.scrollWidth<=b.clientWidth"),width
    page.reload()
    expect(page.locator("article")).to_have_count(3)
    counts["amy!tv"]["short:b"]=2
    page.locator("#refresh").click()
    expect(page.locator(".score b")).to_have_text(["12 likes","11 likes","8 likes"])
    counts["cal!tv"]["video:a"]=12
    page.locator("#refresh").click()
    expect(page.locator(".score strong")).to_have_text(["Tied #1","Tied #1","#3"])
    fail=True
    page.locator("#refresh").click()
    expect(page.locator("#notice")).to_contain_text("last ranking")
    page.locator("[data-filter=all]").click()
    expect(page.locator("#sort")).to_be_visible()
    expect(page.locator("#more")).to_be_visible()
    assert not errors,errors
    browser.close()
print("Passed all-page ranking, likes across videos and Shorts, hidden and removed exclusions, ties, refresh and layouts.")
