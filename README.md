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

## Deploy to Cloudflare Pages

Connect this repository, choose `main` as the production branch, set the build command to `npm run build`, and set the output directory to `dist`. The repository root is the project root. The API ships in `_worker.js/` inside the published directory. If the project already publishes `public` directly, that directory also includes the worker. Set `TINYFISH_API_KEY` as an encrypted Pages secret for every environment that needs live search, then redeploy. Configure Cloudflare rate limiting on `/api/search` and `/api/recheck` before sharing the site publicly because each search can run paid TinyAgent tasks.

After deployment, open the project URL shown in Cloudflare and check `/api/health`. A Fishnet JSON response with `liveSearchConfigured: true` confirms that Pages loaded the worker and the secret binding is present. A working homepage with a 404 or HTML from `/api/health` indicates that the host served only the static files. Confirm the deployment picked up the commit containing `_worker.js/` and used Cloudflare Pages Git integration or Wrangler.

## Live data

- Six configurable source targets are in `public/_worker.js/sources.js`. TinySearch suggests relevant source pages. TinyAgent reads each source and attempts to verify registration through the public registration page. The app reports failed or partially checked sources.
- Results include sources, the last check time, published eligibility, the profile match, and the ranking reasons. Registration is unverified when the provider cannot confirm an open action. Open registration links lead to the official page.
- The entered location is geocoded with Open-Meteo. The default search covers the next 60 days within 100 km. Distances are straight-line estimates from city centers. On-site and hybrid events with a verifiable nearby city qualify. Interests and the student profile are optional filters.
- The source tasks run three at a time. Fishnet can stream nearby events from published structured event pages while TinyAgent verifies registration. A fallback event stays unverified until a registration check succeeds. Fishnet waits up to 105 seconds for each agent response, and listings beyond the search limits can appear as partial coverage.
- Saved events are stored in local storage on the current browser. They reopen immediately with their last checked time. Recheck sends a signed event link to the server, tries TinyFetch for explicit closure notices, and falls back to TinyAgent for interactive verification. If the server key is rotated, find the event again to get a new check token.
- CSV, JSON, calendar files and the copyable digest use the displayed results. Calendar dates are grouped in IST. Test fixtures stay in the test runner.

## Demo checks

Run two different live searches with different interests or student profiles. Check the coverage report, inspect the eligibility evidence, and open a sample of registration links. Save one event, reload the Logbook, and use the recheck action.
