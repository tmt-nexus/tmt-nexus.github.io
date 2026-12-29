# The MyTube Nexus

[**Browse channels**](https://tmt-nexus.github.io/) · [Create a MyTube channel](https://github.com/FIRECATCHER404/MyTube#readme)

Nexus lists public, opted-in MyTube channels. Click **Visit channel** to watch the creator site in Nexus. Select the website address to open it directly. Each channel has its own GitHub repository. No uploads or viewer accounts are stored here.

## Your library

[History](https://tmt-nexus.github.io/library/?view=history) and [Liked videos](https://tmt-nexus.github.io/library/?view=liked) include public videos and Shorts across MyTube channels. Nexus keeps your activity in this browser. If you watch on the creator site directly, open History or Liked videos from its menu to bring that activity into your Nexus library. Unlisted videos, drafts and Watch later stay separate.

## Get listed

Open `setup_channel.py` in your MyTube copy, check **List my public channel on The MyTube Nexus** and publish. Uncheck and republish to leave. Press Refresh to check live GitHub results. If GitHub search has not indexed the repo yet, paste its GitHub URL into Nexus search and press Enter to verify the profile directly. No pull request is required.

The **Refresh The MyTube Nexus** workflow searches public repositories with the `mytube-channel` topic on a 15-minute schedule. It saves up to 1,000 repository names. GitHub indexing and caches may delay changes. The browser checks the live `mytube.json` in each repository, verifies the owner, repository and opt-in, and loads the channel’s public artwork. Saved channels stay on the viewer’s device.

## Development

Serve this directory with `python -m http.server 8000`. Run `python tests/nexus_smoke.py` with Playwright and Chrome for isolated browser checks. The site uses GitHub Pages on the main branch. The workflow writes the repository list only when it changes.

Run `python tests/library_smoke.py ../MyTube` with a local MyTube checkout, Chrome, Playwright and FFmpeg to test two independent channels.
