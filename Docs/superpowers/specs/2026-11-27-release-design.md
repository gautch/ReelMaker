# Release: Reel Maker 1.1 as a free website (M7)

Status: draft for user review. Date: 2026-11-27.

## Why

Other people will use the app, and the user has changes to make that wait until this version is wrapped up. Most of those people are musicians and small creators, so they should get it from a link with nothing to install.

## Goal

Reel Maker 1.1, Lyrics included, free for anyone at a web address, built from a private GitHub repo by Cloudflare Pages, with documentation a first-time visitor can follow.

## Approaches

How people get it:

- **A website (picked).** Nothing to install; files stay on the visitor's computer.
- The code on GitHub for people to run themselves. A hurdle for non-developers.
- Both. Needs a public repo and a code licence.

Hosting:

- **Private GitHub repo with Cloudflare Pages (picked).** The code stays private, a push updates the site, and the user already works this way on another project.
- Uploading the built folder to Cloudflare or Netlify by hand. No repo needed, but every update is manual.
- GitHub Pages. Needs a public repo on a free account.

## What changes

1. **Published build.** Only the app is built. The spike, soak and decode check pages stay available from the dev server and leave the build. The hidden `#` pages inside the app stay.
2. **Build settings in the repo.** The Node version is pinned (`app/.node-version`, Node 20). Cloudflare settings: root directory `app`, build command `npm run build`, output `dist`.
3. **Credits.** A plain text page of third-party notices ships with the site and is linked from Help: the full OFL text and copyright line for each font, and the notices for the libraries that end up in the app (MIT, BSD, Apache). A test fails if a dependency in `package.json` is missing from it.
4. **Browser message.** Help, README and the unsupported-browser page say: Chrome or Edge on a desktop or laptop. Opera passes the feature check but cannot open the export folder, so it shows a notice saying export does not work there. The notice does not block the app.
5. **Help and README.** The FAQ gains Lyrics questions: getting lyrics in, fixing timing, why export fails or is slow, which browsers work, green screen advice, and where drafts and projects live. Help says that Lead-in is best paired with Overlap. The README describes Lyrics mode and the website.
6. **Checklist.** A short release pass at the top of the manual checklist, run on the live site: one Reel and one Lyrics project end to end in both shapes, save and reopen, and a timed full-song Lyrics export (target: no more than twice the song length on the RX 6600). The older unticked boxes stay as they are.

## Publishing

- Nothing is pushed or put online without the user saying so at that step.
- The user creates the GitHub repo and connects Cloudflare. I give the exact settings, and check the current Cloudflare terms and screens at that time.
- Only `master` is pushed, and Cloudflare preview deployments are turned off, so unfinished work gets no public address.
- When the live site passes the release pass, the commit is tagged `reel-maker-v1.1`.

## Constraints

- No server, account, analytics or upload of visitors' files.
- Free to run.
- Saved projects keep opening. Browser drafts made on `localhost` do not carry over to the website.

## Not included (my calls, change any)

- Reaction-dial source for lyric intensity (in the PRD, never built). It goes to the backlog.
- Green screen editor tests (dropped with M6).
- The remaining small review leftovers: rare hand-edited overlap cases, glint band start with unusual hand-edited styles, one wasted draw call.
- A contact or feedback link. With a private repo, visitors have no way to report problems. Tell me an address or form if you want one.
- Custom domain, app rename, mobile support.
- The user's own change list: after this release.

## Left to the builder

Wording of Help, FAQ, README and notices, where the Opera notice sits, and how the notices file is produced.

## Done when

The site is live, the release pass is ticked, and the full-song export time is written down. If it misses the target, we decide then whether to fix it before announcing.
