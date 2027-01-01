# India Under Construction

A free, independent website that follows India's infrastructure as it is built:
expressways, metro, freight corridors and new airports and terminals on one zoomable map, with
sourced progress and deadlines, what opened this year, where the money goes, and a short
section on how that building helps India move from lower-middle to upper-middle income.

It is a static site: HTML, CSS, a little JavaScript and JSON data files. No build
step to run it, no server, no database. It can be hosted free on GitHub Pages or Cloudflare Pages.

## Run it on your computer

```bash
cd building-india
python3 -m http.server 8000
# open http://localhost:8000
```

(Opening `index.html` directly from disk will not work, because the page loads its data with `fetch`.)

To try the project pages and the 3D cities locally, build them first (the deploy workflow does this on every publish; the output is not kept in git):

```bash
python3 scripts/build_pages.py      # expressways/<slug>/ ... one page per project, and sitemap.xml
python3 scripts/pack_geo.py         # data/geo/pack/*.json, smaller copies of the map shapes (optional)
scripts/build_cities.sh             # data/cities/<id>.pmtiles, needs the pmtiles tool
npx http-server -p 8000             # the 3D maps need a server that answers byte-range requests
```

## What is where

```
index.html               page shell: header, nav, ticker, footer
assets/css/site.css      the whole look (black ground, IBM Plex, status colours)
assets/js/data.js        loads data/*.json, splits route kilometres by state, totals
assets/js/charts.js      small SVG charts (line, bars, then-vs-now, route thumbnails)
assets/js/map.js         the MapLibre atlas: street base map, states, routes, metro, airports
assets/js/views.js       every page: home story, category, project, following, method
assets/js/config.js      your settings: email, form, analytics token, domain
assets/js/cities.js      the 3D city views (#cities, #city-mumbai ...)
assets/js/app.js         routing (#expressways, #cities ...), events, story scrolling, calculator, year replay
data/                    all content (see "Data" below)
data/geo/                state outlines and the "outside India" mask (DataMeet)
scripts/                 refresh and check the data
.github/workflows/       daily data refresh and monthly route refresh (open PRs), deploy to GitHub Pages
llms.txt                 a guide for AI agents to the open data ("agent-ready", first step)
```

## Pages

- **Home**: opens on the all-India map itself, with search, status and category filters beside it and
  the year replay under it. On a first visit the replay plays once, 2012 to today (never with reduced
  motion). Then headline numbers since 2014, the year in short (from `data/review-2026.json`) and what
  opens next, where the money goes (Union capital spending by year, this year's split by ministry from
  `data/macro.json` `capex.split`, and the published cost of the projects we track), big projects,
  a short "why it matters" with the income ladder and a folded calculator, and latest updates.
- **2026 in review** (its own address, `2026/`): the year's biggest openings numbered on a map, then month by
  month, what didn't open on time and what to watch next year. All of it is in `data/review-2026.json`; totals are
  added up from the entries (`assets/js/review.js`), and the home page shows a short version. The page and its share
  picture are made by `scripts/build_pages.py`, so run that before opening `/2026/` locally.
- **Colour rule**: mint is open, amber is being built, grey is proposed, everywhere. Categories are
  marked by icons (`ICON` in `views.js`), not colours; gold is money. Small maps on cards and lists
  come from `CH.map()` in `charts.js`: real road and metro shapes on the state outlines.
- **Category pages** (`#expressways`, `#metro`, `#freight`): map for
  India or one state, built / under construction / proposed toggles with kilometre totals,
  project cards and a state-by-state table.
- **Airports: what's new** (`#airports`): only new airports and big new or rebuilt terminals,
  each with a one-line status ("New terminal opened Apr 2025", "Under construction, opening
  2027") in a list beside the map. Airports that aren't changing are left off. Filters for new
  airports or terminals, and for opened, being built or approved.
- **Vande Bharat** (`#vande-bharat`, a route at `#vb-<id>`): every Vande Bharat running today, chair car
  (blue) and sleeper (gold), drawn through each train's stops. Tap a route on the map or in the list for its
  timings both ways, every stop, distance, speed and launch date. A year slider and Play button show the network
  growing since 2019. The list searches by city, station or train number. Code in `assets/js/vande.js`.
- The Rail section was removed in Dec 2026 (too big to cover well). Its old project pages
  forward to the home page (`RETIRED` in `scripts/build_pages.py`).
- **Project pages** (their own addresses, e.g. `expressways/delhi-mumbai-expressway/`, made by
  `scripts/build_pages.py`; old `#p-<id>` links redirect): facts, progress, note, a "How we know
  this" box (who checked it and when, how many sources are official, where the line on the map
  comes from), route map, timeline, cost revisions when the data has `cost_history`, sections or
  metro lines, updates, sources, Follow. Each page has its own title, description and share tags.
- **Photos**: airport pages open with a photo where we have one we may reuse (Wikimedia Commons, or a PIB
  release), with its photographer, terms and source. Expressway, freight and metro pages open with the map and
  carry the photo lower down, beside the creator videos. Lists and cards always use the map drawing. Leave out
  photos that are blurry or could show any project. NHAI's own website asks for permission first, so its pictures are not used.
- **Replay** (home atlas): a year slider and Play button that redraw the lines as they stood in
  each year since 2012. Years come per project from its timeline: approval, start of works, first
  opening. Not yet per section.
- **3D cities** (`#cities`, `#city-<id>`): Mumbai, Delhi NCR, Bengaluru, Chennai, Hyderabad and
  Kolkata, tilted, with OpenStreetMap buildings raised to their height and our routes on top.
  Each city is one 10-30 MB PMTiles file cut from the Protomaps build by `scripts/build_cities.sh`
  (areas in `data/cities.json`). Only a few percent of Indian buildings have a height in
  OpenStreetMap; the rest are drawn at an illustrative 7-19 m.
- **Following** (`#following`): saved in the browser for now.
- **Method** (`#method`): sources, update process, definitions, corrections, open data.

## Data

| File | What | How it is updated |
|---|---|---|
| `projects.json` | Expressways and freight corridors. Each has segments through named places with a status, plus timeline, sources, a `verified` date and, optionally, `partial` on a segment that is still being built but already takes some traffic (who can use it, e.g. "small vehicles only"; drawn orange and green, not counted as open), `label` (green status text for a road in use before it is finished, e.g. "Open on trial"; needs `open_km`) and `cost_history` (`[{date: "YYYY-MM", amount, note, source: {label, url}}]`, oldest first). `note` is two or three sentences (at most 400 characters); anything longer goes in `details` (`[{title, text}]`), folded under "Read more" | By hand, prompted by the daily news PR |
| `metro.json` | 25 city metro systems, km by status and stations (lines for Mumbai, Bengaluru) | By hand |
| `airports.json` | New airports (`kind: new`) and big new terminals (`kind: terminal`): `opened`, `due`, optional `headline` for the card's status line, `what`, capacity, sources | By hand |
| `cities.json` | The six 3D cities: area to cut, opening view, metro system | By hand |
| `videos.json` | YouTube videos by creators who visit the sites, shown on project pages (`project`, `youtube` video id, `title`, `channel`, `channel_url`, `date`, short `about`). Newest first | By hand |
| `photos.json` | One photo per project: `caption`, `by`, `license`, `license_url`, `source` page, `original` file, and `date` taken or `released` by PIB. Pictures are in `assets/photos` | By hand: add the entry, then run `scripts/fetch_photos.py` |
| `vande_bharat.json` | Vande Bharat routes running today (chair car and sleeper): launch date, coaches, zone, sources, and per train number the running days and every stop as `[station code, arrives, departs, km, day]`; `stations` holds each station's name and position (OpenStreetMap); `next` lists announced routes; `watch` is written by the checker | By hand, prompted by `scripts/check_vande_bharat.py` in the daily refresh PR |
| `news.json` | Dated updates, each tagged with a project and linked to its source | `scripts/fetch_news.py`, daily |
| `macro.json` | GNI per person, World Bank thresholds, capex, indicators, multiplier | `scripts/fetch_worldbank.py` monthly; thresholds by hand each July |
| `places.json` | Towns used to draw routes (lon, lat, state) | By hand when a new route needs one |
| `meta.json` | State codes and category names | Rarely |
| `geo/states.json`, `geo/mask.json` | State outlines and outside-India mask, from DataMeet (CC BY 4.0). In `states.json`, harbours, creeks and lagoons are cut out with OpenStreetMap water (ODbL) by `scripts/cut_coast.py` | `scripts/build_geo.sh` |
| `geo/routes.json` | Real expressway shapes from OpenStreetMap (ODbL), by status | `scripts/build_routes.py`, monthly PR |
| `geo/metro.json` | City metro lines in their own colours, by status, and open stations, from OpenStreetMap (ODbL) | `scripts/build_metro.py`, monthly PR |

**Loading order.** Words and numbers come first, the map after. `index.html` holds the home headline and
starts the small data files (`EARLY`); the page draws as soon as they are in. Only then do the map library
and the shapes in `geo/` load: the shapes are drawn as a still picture (`sketch()` in `map.js`) until the
live map is ready. So text must never read `D.states` or `RT` without waiting for `geo()`. The deploy
workflow packs the shapes to under half the download with `scripts/pack_geo.py` (points unchanged). If a
state name in `geo/states.json` changes, change `all_states` in `meta.json` too (the data check tells you).

Status codes: `b` built, `u` under construction, `p` proposed. Dates are `YYYY-MM`.

**Route lengths by state.** Each project's `segments` list the towns it passes. The
script measures the straight pieces between them, then scales the pieces so they add up to the
official length. A piece that crosses a state border is split half and half. This is good for
state totals but not exact.

**Route shapes on the map** come from OpenStreetMap. The "Expressway routes" workflow
(`.github/workflows/routes.yml`) downloads Geofabrik's India extract on GitHub's machine, keeps
only big roads, and runs `scripts/build_routes.py`. `scripts/routes_config.json` lists, per
project, the OSM road names and numbers that belong to it; only roads near the project's own
towns count. Each piece is coloured by OSM's status (open, `highway=construction`,
`highway=proposed`), capped by the project's status in `projects.json`. Stretches with no OSM
road nearby are drawn as faint straight lines between towns. The workflow runs on the 2nd of
each month and opens a pull request; `routes-report.md` (attached to the `osm-roads` release)
shows what matched. To add a project, add a rule to `routes_config.json`.

**Metro lines** on a metro system's page (and on the Metro page once a state is chosen) are
drawn line by line in each line's colour: solid where open, dashed where being built, dotted
where proposed. The "Metro lines" workflow (`.github/workflows/metro.yml`) cuts the metro
cities out of Geofabrik's India extract on GitHub's machine and runs `scripts/build_metro.py`.
OSM metro route relations give a line its name and colour; tracks under construction or
proposed are matched to a line by the words in `scripts/metro_config.json`, which also holds
the official line names and colours and each city's search box. Anything no rule claims is
drawn grey as "Other lines" and listed in `metro-report.md` (attached to the `osm-metro`
release). The workflow runs on the 3rd of each month and opens a pull request. The home page
keeps showing each city as circles.

**Vande Bharat routes** are kept by hand in `data/vande_bharat.json`. New ones start every few months, so the
daily refresh runs `scripts/check_vande_bharat.py`: it reads Wikipedia's lists of Vande Bharat services and
writes any service we don't have (or any of ours Wikipedia no longer lists) into the file's `watch` block, which
shows up in the refresh pull request. Timetables come from the Indian Railways timetable (checked on
ConfirmTkt's copy, Dec 2026); station positions from OpenStreetMap. On Konkan Railway routes the timetable
counts a longer fare distance, so those routes carry the real track length in `km`.

### Check before you publish

```bash
python3 scripts/validate_data.py
```

It catches unknown places and states, bad dates, missing sources on "verified" entries,
and news tagged with a project that does not exist. The deploy workflow runs it on every
push and pull request.

## Keeping it accurate

1. **Every day (07:00 IST)** GitHub runs `fetch_news.py`, which reads News On AIR and
   a few Google News searches (they carry PIB releases and the papers), matches headlines to
   projects, and opens a pull request. PIB's own RSS feed has returned an error page since
   Dec 2026, so it isn't read directly. If every feed fails, the run fails, so it shows up in Actions.
2. **A person reviews the PR**: delete wrong matches; if an item changes a status, date or
   progress figure, edit `projects.json` and set `verified` to today.
3. **On the 1st of each month** the same job refreshes India's GNI per person from the World Bank API.
4. **Every July** update `income.thresholds_fy27` (rename the key for the new year) and
   `umic_line` from the World Bank's new classification.
5. Readers report errors through the GitHub "Correction" issue form.

Rule of thumb: an entry is only marked verified when its numbers match an official source
(PIB release, Parliament answer, ministry or agency site). News reports are fine as
pointers, not as proof.

## Publish it

**Street base map (one-time, about 20 minutes):** see "Base map setup" below.

**Before the first deploy**, fill in `assets/js/config.js` (email, Google Form link, Cloudflare
analytics token). The site addresses in `index.html`, `robots.txt`, `sitemap.xml` and `config.js`
point at https://indiaunderconstruction.work. The domain is registered at Porkbun and set under Settings →
Pages → Custom domain; GitHub then forwards the old octavian115.github.io/building_india links to it. `python3 scripts/validate_data.py` prints a reminder for anything still empty.


**GitHub Pages (free):** create a repository, push this folder, then in the repo settings
under Pages choose "GitHub Actions" as the source. `.github/workflows/deploy.yml` publishes
on every push to `main`. The custom domain is set on the same settings page.

**Cloudflare Pages (free, faster in India):** connect the repo, leave the build command
empty, set the output folder to `/`.

For the daily refresh PRs, allow Actions to create pull requests: Settings → Actions →
General → Workflow permissions → "Allow GitHub Actions to create and approve pull requests".

## Decisions made (and why)

- **Static site, no framework.** Free to host, fast on phones, nothing to patch. JSON files
  in Git give a full history of every change to every number.
- **MapLibre with a self-hosted OpenStreetMap base map.** The street map is one file,
  `india.pmtiles` (about 1.8 GB, every street in India), cut from the free daily Protomaps
  build and stored on Cloudflare R2 (free up to 10 GB, no bandwidth charges). No API key, no
  per-view fees. OpenStreetMap's own borders and country names are switched off; India's
  official boundary and states are drawn from DataMeet on top, and everything outside India
  is dimmed. If `tiles` is empty in `config.js`, the map falls back to plain state shapes.
- **Honest numbers over impressive ones.** Every project shows "Checked <date>" or
  "Not yet verified". The calculator says plainly that it is arithmetic, not a forecast.
- **The income story uses the World Bank's Atlas method**, because that is what decides the
  income group. It is in US dollars, so the rupee's exchange rate matters as much as growth.
- **Route thumbnails instead of stock photos.** Real photos only when they are credited and
  freely licensed.
- **Alerts live in the browser for now.** Email alerts need a sign-up service (for example
  Buttondown or a Cloudflare Worker with a mail provider); that is on the roadmap.

## Known gaps (read before launch)

- **Only 13 of 77 entries are verified** against sources as of 10 Dec 2026, mostly
  the big ones. Most metro and airport figures and the smaller expressways still need a pass.
- **GNI history before 2025 and the upper-middle line history are rounded.** Run
  `fetch_worldbank.py` (needs internet access to api.worldbank.org) for exact values; the
  threshold history comes from the World Bank's OGHIST file.
- **Capital spending FY15–FY25 is approximate**; FY26–FY27 are budget estimates.
- **About 30 expressways are not in OpenStreetMap yet** (mostly proposed ones) and are still
  drawn as faint straight lines between towns. Each month's refresh picks up newly mapped roads
  if their names match `scripts/routes_config.json`.
- **The 2.45 multiplier is from a 2013 study**; newer RBI work gives similar or higher
  figures. Cite carefully.
- **Name**: the site was called "Building India" until 26 Dec 2026. The repository and a few
  internal names (bot user agents, the saved-projects key) still use the old name so links and saved
  projects keep working. Check the trademark before launch.
- **Licences**: code is MIT (`LICENSE`), data and text CC BY 4.0 (`data/LICENSE.md`), map
  outlines DataMeet (CC BY 4.0), base map OpenStreetMap (ODbL). Credits are on the Terms page.

## Roadmap

1. Verify the remaining entries; add `keywords` to projects to improve news matching.
2. Real, credited photos on project pages (Wikimedia Commons, PIB photos, contributors).
3. Email alerts for followed projects.
4. Real shapes for metro lines too; a Mappls or Google base map as an option.
5. Agent-ready: `llms.txt` is in place; next, a small JSON API and an MCP server so
   assistants can answer "what opened in Maharashtra this month?".
6. Hindi and other Indian languages.
7. Shareable cards for X, Instagram and YouTube Shorts from each project page.

## Base map setup (Cloudflare R2)

1. In Cloudflare: R2 → create a bucket called `building-india-tiles`. Under its Settings, connect a
   custom domain such as `tiles.yourdomain.in` (the domain's DNS must be on Cloudflare), and add a
   CORS rule allowing `GET` and `HEAD` from your site's address with the `Range` header.
2. R2 → Manage API tokens → create a token with "Object Read & Write" on that bucket.
3. In GitHub: Settings → Secrets and variables → Actions → add `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`,
   `R2_SECRET_ACCESS_KEY` and `R2_BUCKET`.
4. Actions → "Base map" → Run workflow. It cuts India out of the latest Protomaps build and uploads
   `india.pmtiles` (about 1.8 GB). Once that works, switch the monthly timer back on
   (the lines to add are at the top of `.github/workflows/basemap.yml`) to pick up new roads.
5. Set `tiles: 'https://tiles.yourdomain.in/india.pmtiles'` in `assets/js/config.js`.

Change `MAXZOOM` in the workflow to trade detail for size: 12 is about 0.5 GB (cities and highways),
14 about 1.8 GB (every street), 15 about 3.6 GB.
