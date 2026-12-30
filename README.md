# The MyTube Nexus

[**Browse channels**](https://tmt-nexus.github.io/) · [Create a MyTube channel](https://github.com/FIRECATCHER404/MyTube#readme)

Nexus lists public, opted-in MyTube channels. Select a banner, avatar, channel name or **Visit channel** to go directly to the creator’s website. History and Liked videos link to the original player with your saved playback position. Each channel has its own GitHub repository.

## Popular channels

[Popular channels](https://tmt-nexus.github.io/?view=popular) shows the top three channels by the combined number of likes on public videos and Shorts. Click **Like** on a video to vote and click again to undo. Each anonymous browser session can like a video once. Ties share a rank, with repository name deciding which tied channels fit in the three places.

Nexus checks live GitHub releases against the public counters. Hidden, deleted, scheduled and draft videos, posts and playlists are excluded. Multipart uploads count once. Refresh to see new totals. GitHub API limits can temporarily prevent verification.

Only counts are public. Firebase Authentication creates anonymous sessions for votes. The database keeps private receipts for undoing a vote across the channel and Nexus. Watch history and drafts stay on the device. Opening a different browser or clearing its data may give you a new identity. Older browser-only likes are not uploaded in bulk. Update your channel from the [MyTube template](https://github.com/FIRECATCHER404/MyTube#upgrade-an-existing-channel) to count direct visits.

## Your library

[History](https://tmt-nexus.github.io/library/?view=history) and [Liked videos](https://tmt-nexus.github.io/library/?view=liked) include public videos and Shorts across MyTube channels. Nexus keeps your activity in this browser. If you watch on the creator site directly, open History or Liked videos from its menu to bring that activity into your Nexus library. Unlisted videos, drafts and Watch later stay separate.

## Get listed

Open `setup_channel.py` in your MyTube copy, check **List my public channel on The MyTube Nexus** and publish. Uncheck and republish to leave. Press Refresh to check live GitHub results. If GitHub search has not indexed the repo yet, paste its GitHub URL into Nexus search and press Enter to verify the profile directly. No pull request is required.

The **Refresh The MyTube Nexus** workflow searches public repositories with the `mytube-channel` topic on a 15-minute schedule. It saves up to 1,000 repository names. GitHub indexing and caches may delay changes. The browser checks the live `mytube.json` in each repository, verifies the owner, repository and opt-in, and loads the channel’s public artwork. Saved channels stay on the viewer’s device.

## Development

Serve this directory with `python -m http.server 8000`. Run `python tests/nexus_smoke.py` with Playwright and Chrome for isolated browser checks. The site uses GitHub Pages on the main branch. The workflow writes the repository list only when it changes.

Run `python tests/library_smoke.py ../MyTube` with a local MyTube checkout, Chrome, Playwright and FFmpeg to test two independent channels.

Run `python tests/popular_smoke.py` for a directory with more than 24 test channels. To exercise the database rules, run `firebase emulators:start --project demo-mytube --only auth,database` in this directory. Then run `python tests/likes_rules.py` and `python tests/library_smoke.py ../MyTube --likes`. These tests use local emulators.

### Voting service

Only the service maintainer deploys `hosting/` using `firebase deploy --only hosting --project tmt-nexus-likes`. For sign-in or refresh, the client opens a temporary hidden frame at the fixed Firebase origin and gives it a private message port. The frame reads [Firebase Hosting's public web configuration](https://firebase.google.com/docs/hosting/reserved-urls) at runtime. It returns only that viewer's anonymous session. No shared API key belongs in this repository, the channel template or generated HTML.

The [Firebase web identifier](https://firebase.google.com/docs/projects/api-keys) is visible in browser network tools. Keep its API restrictions limited to Identity Toolkit and Token Service. Authentication and `database.rules.json` enforce each counter and receipt change. Never publish service account keys or deployment credentials. Keep `likes.js` identical to `assets/likes.js` in the MyTube template.
