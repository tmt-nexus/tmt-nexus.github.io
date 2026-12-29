# MyTube Nexus

[**Browse channels**](https://tmt-nexus.github.io/) · [Create a MyTube channel](https://github.com/FIRECATCHER404/MyTube#readme)

Nexus lists public, opted-in MyTube channels. Click **Visit channel** to watch on the creator’s own website. Each channel has its own GitHub repository. No uploads or viewer accounts are stored here.

## Get listed

Open `setup_channel.py` in your MyTube copy, check **List my public channel on MyTube Nexus** and publish. Uncheck and republish to leave. No pull request is required.

The **Refresh MyTube Nexus** workflow searches public repositories with the `mytube-channel` topic twice an hour. It saves up to 1,000 repository names. GitHub indexing and caches may delay changes. The browser checks the live `mytube.json` in each repository, verifies the owner, repository and opt-in, and loads the channel’s public artwork. Saved channels stay on the viewer’s device.

## Development

Serve this directory with `python -m http.server 8000`. Run `python tests/nexus_smoke.py` with Playwright and Chrome for isolated browser checks. The site uses GitHub Pages on the main branch. The workflow writes the repository list only when it changes.