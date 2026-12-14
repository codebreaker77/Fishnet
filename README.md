# Fishnet

Fishnet is a pixel-art radar for nearby hackathons and tech events. Enter a city or town and cast the net to search live sources. Inspect a fish for its event details, or save it to the browser's Logbook. Ocean, List, and Calendar share the same results.

## Run locally

Use Node.js 22 or later. Copy `.dev.vars.example` to `.dev.vars` and set `TINYFISH_API_KEY` locally. The browser receives results and signed recheck tokens. The API key stays on the server.

```sh
npm run dev
npm test
npm run build
```

The local site listens on http://127.0.0.1:8788. The production build copies the static site to `dist`.

## Deploy to Cloudflare Workers

The production site is a Cloudflare Worker named `fishnet`. The root `wrangler.toml` deploys the JavaScript search worker and the static site together. For Workers Builds, connect this repository, select `main` and the repository root, and use `npx wrangler deploy` as the deploy command. The Worker serves `public` directly.

For manual deployments, run `npx wrangler deploy` from the repository root after signing in to the Cloudflare account that owns `fishnet`. Set `TINYFISH_API_KEY` as an encrypted Worker secret under **Settings → Variables and Secrets**, or with `npx wrangler secret put TINYFISH_API_KEY`. Configure Cloudflare rate limiting on `/api/search` and `/api/recheck` before sharing the site publicly because each search can run paid TinyAgent tasks.

Check `/api/health` after deploying. A Fishnet JSON response with `liveSearchConfigured: true` confirms that the Worker and its secret binding are present. A working homepage with a 404 or HTML from `/api/health` indicates that the deployed Worker is serving static files without the API entrypoint from `wrangler.toml`.

## Live data

- Six configurable source targets are in `public/_worker.js/sources.js`. TinySearch suggests relevant source pages. TinyAgent reads each source and attempts to verify registration through the public registration page. The app reports failed or partially checked sources.
- Results include sources, the last check time, published eligibility, the profile match, and the ranking reasons. Registration is unverified when the provider cannot confirm an open action. Open registration links lead to the official page.
- The entered location is geocoded with Open-Meteo. The default search covers the next 60 days within 100 km. Distances are straight-line estimates from city centers. On-site and hybrid events with a verifiable nearby city qualify. Interests and the student profile are optional filters.
- The source tasks run three at a time. Fishnet can stream nearby events from published structured event pages while TinyAgent verifies registration. A fallback event stays unverified until a registration check succeeds. Fishnet waits up to 105 seconds for each agent response, and listings beyond the search limits can appear as partial coverage.
- Saved events are stored in local storage on the current browser. They reopen immediately with their last checked time. Recheck sends a signed event link to the server, tries TinyFetch for explicit closure notices, and falls back to TinyAgent for interactive verification. If the server key is rotated, find the event again to get a new check token.
- CSV, JSON, calendar files and the copyable digest use the displayed results. Calendar dates are grouped in IST. Test fixtures stay in the test runner.

## Demo checks

Run two different live searches with different interests or student profiles. Check the coverage report, inspect the eligibility evidence, and open a sample of registration links. Save one event, reload the Logbook, and use the recheck action.
