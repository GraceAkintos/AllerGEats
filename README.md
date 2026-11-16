# AllerG Eats

## Purpose
A web application that helps users find restaurants based on food allergy safety.

## Technology Stack
- React
- Vite
- Node.js
- Express
- MySQL
- Aiven
- GitHub

## Current Architecture

React Frontend
      ↓
Express REST API
      ↓
Aiven MySQL Database

## Local development

From `client`, run `npm install` and `npm run dev` to start the frontend on http://localhost:3000. Run `npm run build` for a production build and
`npm run lint` to check the frontend code.

## Frontend organization

`client/src/App.jsx` defines the routes and shared providers. `pages/` contains
route screens: `auth/` groups login, registration, and password recovery, while
landing, preferences, and restaurants each have their own page file. Folder
names do not determine URLs; the route map in `App.jsx` does.

Shared UI lives in `components/`, navigation in `router/`, form helpers in
`utils/`, and allergy options in `constants/allergens.js`. `index.css` defines
the global baseline and `styles/pages.css` holds the shared visual design.

## Frontend routing

The frontend uses browser history with clean paths such as `/register`,
`/preferences`, and `/account/preferences`. Links and form redirects navigate without reloading the app, and browser Back/Forward buttons are supported.
Vite handles direct links and refreshes during local development.

When deploying `client/dist`, configure the frontend host to serve `index.html` for application routes that do not match a static file. Keep API routes separate from this fallback. Otherwise, refreshing or directly opening a nested URL can return a 404. The Express server currently serves only the API.

## Allergy information: the site crawler

The crawler explores a restaurant's own website for menu, ingredient and allergy pages, extracts
what they say, and saves it with the exact URL it came from. It runs on the server only; opening the
map or a restaurant never starts a crawl.

Code: `server/crawler/` (crawl loop, link scoring, tree-nut rules, AI checks, storage),
`server/crawl-routes.js` (API), `server/scripts/crawlSite.js` (command line),
`server/sql/2026-11-15_site_crawler.sql` (tables), `server/test/crawler.test.js` (offline tests).

### Setup

1. In `server/`, run `npm install` (adds `unpdf`, used to read PDF menus).
2. `server/.env` needs `FIRECRAWL_API_KEY`. The other settings are optional; `server/.env.example`
   lists them with their defaults.
3. Create the tables once per database: `npm run crawl -- --migrate`. It only creates new tables.

### Running it

From `server/`:

| Command | What it does |
| --- | --- |
| `npm run crawl -- --name "Craft Sushi" --free --dry-run` | Discovery only: no Firecrawl credits, nothing saved. Use this first. |
| `npm run crawl -- --name "Craft Sushi"` | Crawl one restaurant and save the results. |
| `npm run crawl -- --place <googlePlaceId>` | The same, by Google place ID. |
| `npm run crawl -- --show --name "Craft Sushi"` | Print what is saved for a restaurant. |
| `npm run crawl -- --due --limit 5` | Refresh the restaurants whose saved data is most overdue. |
| `npm test` | Offline tests (no network, database or credits). |

Add `--max-credits N` to cap what a run may spend, and `--force` to extract pages again even if
they have not changed.

Admins can do the same through the API (logged in as an admin):

- `POST /api/admin/crawl/:placeId` starts a crawl in the background; `GET` on the same address
  shows its status, pages, items and findings.
- `GET /api/admin/crawl` lists crawls and how many findings await review.
- `POST /api/admin/crawl/findings/:id/review` and `.../statements/:id/review` with
  `{ "decision": "approved" }` or `"rejected"`.
- `GET /api/restaurants/:placeId/allergy-info` is public and returns approved findings only.

### What it costs

Reading pages, following links, PDF text and the keyword rules are free. Firecrawl credits are
spent only on AI extraction (about 5 per page, at most 4 pages per restaurant) and on rendering
JavaScript pages (1 each, at most 2). A page whose content has not changed keeps its saved results
and costs nothing. Each crawl's report lists the credits it used.

### Rules it follows

- Every item gets a tree nut status: `contains_tree_nuts`, `explicit_free_claim`,
  `possible_tree_nuts` or `unknown`. `unknown` never means safe.
- AI output is checked against the page text. Items, ingredients and quotes that are not on the
  page are dropped.
- Everything is saved as pending and is not served publicly until an admin approves it.
- It obeys robots.txt, does not retry sites that refuse automated requests, and does not read
  images or scanned PDFs (they are recorded as unsupported, with their URL).
- Scheduled refresh is off unless `CRAWL_SCHEDULE_HOURS` is set.
