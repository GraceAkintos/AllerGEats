# AllerG Eats

AllerG Eats is a prototype that helps people find nearby restaurants based on their food allergies and dietary preferences. Users can search by restaurant name, ZIP code, or map area, choose a distance, and filter for Gluten, Lactose, Nuts, Shellfish, or Vegan. They can view menus, explore AI findings, read reviews, and save favorites. Results show restaurant-verified information, supported menu options, or restaurants needing confirmation. AI findings stay separate from restaurant answers approved by an admin.

## Getting started

1. **Install:** run `npm install` in both the `server` and `client` folders.
2. **Database:** create it from [`server/db/schema.sql`](server/db/schema.sql):
   ```bash
   mysql -u <user> -p -e "CREATE DATABASE allerg_eats CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci"
   mysql -u <user> -p allerg_eats < server/db/schema.sql
   ```
3. **Settings:** copy `server/.env.example` to `server/.env` and fill in the database, Firecrawl, Gemini and Gmail (for account emails) settings. Put the Google Maps key in `client/.env` as `VITE_GOOGLE_MAPS_API_KEY`.
4. **Run:** `npm run dev` in `server` (API on port 5001) and in `client` (app on http://localhost:3000).
5. **Test:** `npm test` in `server`.

Schema changes for an existing database go in dated files in [`server/db/migrations/`](server/db/migrations/); run one with `node scripts/runSql.js db/migrations/<file>.sql` from `server`, and update `schema.sql` to match.

## Accounts

Users sign up with an email address and get a verification link by email (verified email is needed to post reviews). They can reset a forgotten password by email, change their name, email and password, and delete their account from the Profile page. Favorites are saved to the account. See the [Privacy Policy](client/src/pages/PrivacyPolicy.jsx) page (`/privacy`) for what is stored.

## How the pipeline works

1. **Find restaurants.** Google Places finds up to 20 restaurants matching the search within the selected distance.
2. **Check saved information.** Menus and scraped pages are reusable for **30 days from collection**. Current validated analysis is reused without calling Firecrawl or Gemini. If only recent dishes or scraped pages are saved, the app sends those to Gemini without scraping again. Analysis must also be under 30 days old and pass the current validation rules. Reusing or reanalyzing a menu does not restart its collection date; outdated information is refreshed when the restaurant appears in a search.
3. **Collect missing menus.** Firecrawl reads restaurant websites, menu pages, and available allergy statements. If main-content extraction misses menu links, the app checks the page’s HTML navigation and embedded PDFs, and can follow one menu page to its PDF. Food menus rank ahead of drinks. The existing PDF reader is a fallback when Firecrawl returns no readable PDF text. Up to three restaurants are collected at a time. A shared scheduler spaces Firecrawl request starts by at least 6.5 seconds, including retries; responses can still be processed concurrently. Collection stays limited to two menu pages and one allergy page per restaurant. If a linked menu or allergy page fails, the app logs it and continues using readable pages already collected. The page text and source URLs are saved before analysis. Homepage-only source text has a 15-minute cache instead of 30 days so incomplete discovery can be retried; existing queue cooldowns still apply.
4. **Analyze the menus.** Gemini reviews allergy and dietary information in groups of **up to five restaurants** while collection continues. Groups are split further if their input exceeds the configured budget. If Gemini returns a truncated response, the group is split into smaller requests and retried. A single restaurant that exceeds the input budget is skipped. Splitting changes request size, not the number of restaurants we try to cover, and every request counts toward the same shared limits. The queue pauses and resumes when needed; an overloaded primary model can switch to the configured fallback.
5. **Check and save the results.** The backend checks extracted text against the restaurant’s source page, validates quoted findings, and saves valid results. A failed restaurant does not discard successful results for others; partially usable menus keep their validated dishes.
6. **Display the findings.** Results update automatically. “View menu” opens the saved menu, and “View AI menu analysis” opens the findings with selected preferences first. Restaurant-level allergy information appears when available. Gemini may summarize it without exact-quote matching; generated text is labeled “AI allergy summary” and hidden when empty. Dish-level evidence checks and admin verification stay separate. Filters prioritize verified information and supported menu options, followed by restaurants needing confirmation; approved unsafe answers exclude a restaurant.

## Site crawler (restaurant allergy statements)

The site crawler reads a restaurant's website more deeply than the pipeline (up to 12 pages, about 25 Firecrawl credits) to find its allergy statements: policies, shared-equipment and cross-contact warnings. Each statement is the restaurant's exact words, checked against the page, and is shown in the restaurant panel under **Restaurant published allergy statement** with a link to its source.

- It runs automatically when a logged-in user opens a restaurant that was never crawled or was last crawled 30+ days ago, up to `CRAWL_AUTO_DAILY_LIMIT` crawls a day (default 10). `CRAWL_AUTO=off` in `server/.env` turns it off.
- To crawl by hand: `npm run crawl -- --name "Craft Sushi"` from `server`.
- If Google lists no website for a restaurant (or only Facebook or a delivery app), set one in the database: `UPDATE restaurants SET website_override = 'https://…' WHERE google_place_id = '…';`

## Allergy and dietary filter groups

Your saved preferences are selected initially; you can change the active filters. When preferences are selected, restaurants appear in these three groups, in order:

| Group | What it means |
| --- | --- |
| **Restaurant verified** | Restaurant-reported answers approved by an admin support every selected preference. |
| **Menu options found** | At least one dish has current, validated explicit menu claims supporting all selections not already covered by restaurant verification. These claims must be on the same dish, with no concerns for any selected preference. |
| **Needs confirmation** | Available information does not establish a match for all selections. The restaurant remains visible to explore, but is not presented as a supported match. |

All three groups stay visible. An approved restaurant answer marked **not safe** for any selected preference excludes that restaurant. Unknown information never counts as safe. Distance limits apply to every group, and selected preferences appear first in the AI analysis panel.

## Understanding the backend terminal

Menu processing messages start with `[menu preparation]` and appear in the backend terminal. The app displays results as they become available.

| Message | What it means |
| --- | --- |
| `QUEUED 20 restaurants — 20 waiting to be processed.` | Restaurants have been added to the queue. |
| `CACHE … saved analysis reused; no Gemini call.` | Current results were reused; Firecrawl and Gemini were skipped. |
| `MENU CACHE … saved menu items reused; Firecrawl skipped; Gemini analysis needed.` | Saved dishes are ready for Gemini. |
| `SOURCE CACHE … saved source pages reused; Firecrawl skipped; Gemini analysis needed.` | Previously collected website text is being reused. |
| `PAGE SKIPPED … continuing with available pages.` | One linked page failed; collection continues and readable pages are kept. |
| `COLLECTED … source pages saved and ready.` | Firecrawl text was saved to the database; analysis is still pending. |
| `ANALYZING 5 restaurants together in a Gemini request.` | A group is being submitted for analysis, subject to the shared budget. |
| `SPLITTING … restaurants into smaller requests` | The response was truncated or the request was too large; smaller groups will be tried. |
| `SUCCESS … menu items analyzed and saved.` | Validated dishes and findings were saved for that restaurant. |
| `PARTIAL … saved verified dishes; excluded dishes with unverifiable menu text.` | Some dishes were saved, but the result does not cover the full menu. |
| `ERROR … collection / Gemini request / validation / database save …` | The named restaurant failed at the indicated step; the reason follows. |
| `OVERLOADED … (HTTP 503)` / `FALLBACK … shared budget reserved; sending the same request.` | The primary model is busy; the fallback is considered, then sent when budget allows. |
| `PAUSED — retry at …` / `RESUMED — request budget is available` | Work is waiting for budget, then continues automatically. A pause requesting budget configuration needs configuration first. |

`MENU_UNAVAILABLE` means the app could not find a website or readable menu. `MENU_TEXT_MISMATCH` means extracted text could not be verified against the source. Neither means a restaurant is unsuitable for an allergy.

`Menu analysis finished: …` summarizes ready, unavailable, and failed attempts. After a pause, the summary may cover only the remaining restaurants. Progress such as `[12/20]` counts finished attempts, including errors. The whole queue is finished when you see:

```text
[menu preparation] Queue idle: all queued restaurant attempts have finished.
```

Finished means every queued restaurant was attempted, not that every restaurant succeeded.

## Technologies and resources

| Resource | What we use it for |
| --- | --- |
| React and Vite | User interface and frontend development |
| JavaScript, HTML, and CSS | App behavior, structure, and styling |
| Node.js and Express | Backend API and background menu processing |
| MySQL | Accounts, restaurants, menus, analysis, reviews, and verification data |
| Google Maps, Places, and Geocoding | Map, restaurant search, locations, and distance filtering |
| Firecrawl | Collecting text from restaurant websites and menus |
| Google Gemini | AI menu extraction and allergy/dietary analysis |
| Gmail (Nodemailer) | Email verification and password reset emails |
| Git and [GitHub](https://github.com/GraceAkintos/CSC-450-group-3) | Version control and team collaboration |
