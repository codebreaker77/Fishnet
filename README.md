# Fishnet

Fishnet is a pixel-art radar for hackathons and tech events. Cast the net to search live sources, inspect a fish for its event details, or save it to the browser's Logbook. Ocean, List, and Calendar share the same results.

## Run locally

Use Node.js 22 or later. Copy `.dev.vars.example` to `.dev.vars` and set `TINYFISH_API_KEY` locally. The browser receives results and signed recheck tokens. The API key stays on the server.

```sh
npm run dev
npm test
npm run build
```

The local site listens on http://127.0.0.1:8788. The production build copies the static site to `dist`.

## Deploy to Cloudflare Pages

Connect this repository, choose `main` as the production branch, set the build command to `npm run build`, and set the output directory to `dist`. The repository root is the project root. Set `TINYFISH_API_KEY` as an encrypted Pages secret for every environment that needs live search, then redeploy. Pages discovers the API handlers under `functions/api`. Configure Cloudflare rate limiting on `/api/search` and `/api/recheck` before sharing the site publicly because each search can run paid TinyAgent tasks.

## Live data

- Six configurable source targets are in `server/sources.js`. TinySearch suggests relevant source pages. TinyAgent reads each source and attempts to verify registration through the public registration page. The app reports failed or partially checked sources.
- Results include sources, the last check time, published eligibility, the profile match, and the ranking reasons. Registration is unverified when the provider cannot confirm an open action. Open registration links lead to the official page.
- The source tasks run three at a time. Each source has a 90-second provider time budget and can return at most six matches. Listings beyond these limits can appear as partial coverage.
- Saved events are stored in local storage on the current browser. They reopen immediately with their last checked time. Recheck sends a signed event link to the server, tries TinyFetch for explicit closure notices, and falls back to TinyAgent for interactive verification. If the server key is rotated, find the event again to get a new check token.
- CSV, JSON, calendar files and the copyable digest use the displayed results. Calendar dates are grouped in IST. Test fixtures stay in the test runner.

## Demo checks

Run two different live searches with different interests or student profiles. Check the coverage report, inspect the eligibility evidence, and open a sample of registration links. Save one event, reload the Logbook, and use the recheck action.
