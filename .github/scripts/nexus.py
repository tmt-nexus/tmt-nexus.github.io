"""Refresh the public list of repositories. The browser verifies each profile."""
import json
import os
from pathlib import Path
import re
import time
from urllib.request import Request, urlopen

TARGET = Path(__file__).resolve().parents[2] / "channels.json"


def discover(token):
    names = []
    for page in range(1,11):
        url = ("https://api.github.com/search/repositories?"
               "q=topic:mytube-channel+is:public+archived:false+fork:true"
               f"&sort=updated&order=desc&per_page=100&page={page}")
        request = Request(url,headers={"Authorization":"Bearer "+token,
                          "Accept":"application/vnd.github+json","User-Agent":"MyTube-Nexus"})
        with urlopen(request,timeout=35) as result:
            data = json.load(result)
        if data.get("incomplete_results"):
            raise RuntimeError("Incomplete results. Keeping the previous list.")
        for repo in data["items"]:
            slug = repo["full_name"]
            if (not repo["private"] and not repo["archived"] and "mytube-channel" in repo["topics"]
                    and re.fullmatch(r"[a-zA-Z0-9-]+/[\w.-]+",slug)):
                names.append(slug)
        if page * 100 >= data["total_count"]:
            break
        time.sleep(7)
    return list(dict.fromkeys(names))


if __name__ == "__main__":
    names = discover(os.environ["GITHUB_TOKEN"])
    TARGET.write_text(json.dumps(names,indent=2)+"\n",encoding="utf8",newline="\n")
    print(f"Found {len(names)} candidate repositories.")
