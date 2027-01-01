# Franchowo AniManga Hub

A static website that collects my anime resources: challenges, yearly ranks, milestones, past-year recaps, my all-time top and my YouTube channel. Anime data comes from my public [MyAnimeList](https://myanimelist.net/animelist/Franchowo) list.

No build step: plain HTML, CSS and JavaScript, hosted on GitHub Pages.

## Structure

| Path | What it is |
| --- | --- |
| `index.html` | Hub home with every section |
| `yearly-ranks.html` | Year index: overview, timeline, decades, cross-year search |
| `year.html?y=2024` | One year: banner, stats, top 3, cover grid, search and genre filter |
| `milestones.html` | Every 50th completed anime, progress to the next one, pace and journey chart |
| `youtube.html` | Latest videos from the YouTube channel, playable on the page, filtered by series |
| `challenges.html` | Anime Watching and Manga Reading challenges: badge, status, progress and level |
| `past-years.html`, `past-year.html?y=2025` | Yearly wrapped (image or live template) and every anime completed that year, by score |
| `alltime.html` | All-Time Top: every scored anime, franchises merged (mean score), top 10 podium, editions with NEW!/▲/▼/= |
| `rankings.html` | Genres & Studios: both rankings by mean score, top 10 highlighted, with ▲/▼, mean changes and the anime behind each one |
| `history.html` | Completed History: every stat card made with the Templates tool, by year (anime/manga filter, click to play the Imgur animation) |
| `data/history.json`, `assets/history/` | History entries and their card images (added from Templates → **Añadir a historial**). Each card plays music when opened: a YouTube OST for anime, an original melody (`assets/melody.js`) for manga; set them in the editor's **History** tab |
| `editor.html`, `editor-milestones.html`, `editor-years.html`, `editor-alltime.html` | Private editor: Yearly Ranks, Milestones, Past Years, Challenges and All-Time Top tabs |
| `editor-templates.html`, `editor-templates-tool.html` | Templates: makes the stat cards and adds them to the history |
| `assets/editor-cloud.js` | Runs the editor on the web: does in the browser what `tools/editor_server.py` does on the computer, and saves to GitHub |
| `data/mal.json` | Snapshot of my MAL list (all completed anime; unscored ones have score 0) |
| `data/years/AAAA.json`, `data/profile.json` | Past Years: your picks per year and, once closed, its frozen stats |
| `tools/year_stats.py` | Computes each year's wrapped stats (single source for editor, auto-close and site) |
| `data/challenges.json` | Challenges (edited from the Challenges tab; images in `assets/challenges/`) |
| `data/milestones.json` | Milestones: number, MAL id, optional date, image and header |
| `data/overrides.json` | My manual edits: cover crops, banners, titles, years, hidden entries |
| `assets/banners/`, `assets/milestones/` | Images uploaded from the editor |
| `data/alltime.json` | All-Time Top: your order, franchise edits and closed editions (history) |
| `data/relations.json`, `tools/anilist_relations.py` | AniList relations (sequel, movie, side story…) used to group franchises; fetched on every MAL sync |
| `assets/alltime-core.js` | Franchise grouping and ranking, shared by the page and the editor |
| `tools/sync_mal.py` | Downloads my MAL list into `data/mal.json` |
| `data/rankings.json`, `tools/taste_ranks.py` | Genre and studio rankings with their change history; updated on every MAL sync (`--rebuild` redoes the history from git) |
| `data/studios.json`, `assets/studios/`, `tools/studio_logos.py` | Studio logos from MAL; a new studio's logo is downloaded when it enters the ranking |
| `tools/yt_loudness.py` | Fills in the volume of new OSTs on each sync (the web editor cannot read it) |
| `assets/genre-icons.js` | Hand-drawn SVG icon for each genre |
| `tools/editor_server.py` | Local server for the editor |
| `private.html`, `assets/vault/` | Private area (see below), opened with the 🔒 in the home footer |
| `data/library.json` | Full anime and manga list, every status; updated on every MAL sync |
| `manifest.json`, `sw.js`, `assets/install.js`, `assets/icons/` | Installable app and offline copy |
| `apps-script/`, `docs/` | Google Apps Script backend of the private area, with its setup and security guides |

## Private area

Tools moved from OTAKU HUB, in Spanish: **Calificador**, **Planificador**, **Registro** (full list, search and exports), **OP y ED**, **Plantillas** and **Top global**.

- It opens with an access key that the Apps Script backend checks (`OTAKU_HUB_KEY`, see `docs/SEGURIDAD.md`). Ratings, planner and exported rankings live in a private Google Sheet; the key is never in this repo.
- The code of these pages and `data/library.json` are public, like the MAL profile they come from. MAL notes and tags are left out.
- **Editor**: the same editor as on the computer, from any device. Once per device it asks for a fine-grained GitHub token limited to this repo (Contents and Actions, read and write). The token stays on that device; 🔒 removes it. *Save changes* keeps a draft on the device and *Publish* uploads every draft in one commit, merging with whatever changed on GitHub meanwhile.
- Exports: Excel, CSV, MAL XML, JSON, text, and a full backup that also includes the Sheet and this device's rankings.
- Phone: open the site in Chrome → menu → **Install app**. The home, the list and the unlocked tools also open offline.
- After changing `SHELL` or `sw.js`, raise `VERSION` in `sw.js`.

## Editing

From any device: private area → **Editor**. On the computer you can also double-click **Open AniManga Editor** on the Desktop (or `Open Editor.bat` in this folder). A small window opens and the editor appears in your browser. Keep that window open while you edit; close it to stop the editor.

In the editor:

- **Sync MAL**: pull the latest list from MyAnimeList.
- Click a cover to change its crop, title, airing year or alternative cover, or hide it.
- Set a banner per year, from a URL or an uploaded image.
- **Save changes**: stores your edits locally.
- **Publish**: saves and uploads your data to GitHub. The live site updates in 1–2 minutes.

Publish only uploads `data/` and the image folders in `assets/`. Code changes are committed separately.

Requirements: Python 3, and GitHub CLI logged in (`gh auth login`) for Publish.

## Automatic MAL and YouTube sync

A GitHub Action (`.github/workflows/sync-mal.yml`) downloads the MAL list and the latest YouTube videos (`tools/sync_youtube.py`) every 3 hours and publishes it if your list changed, so new scores appear on the site without opening the editor. You can also run it now from the repo's **Actions** tab → *Sync MyAnimeList and YouTube* → **Run workflow**.

The editor pulls those updates when it opens, and **Publish** merges with them before uploading.

## Past Years

- The **Past Years** editor tab shows the current year's template live, in both formats (1920×1080 for MAL, 500×700 for AniList), with buttons to download each as PNG.
- You choose the Top 10 order, the featured anime of each season and the avatar. Everything else comes from MAL.
- The current year is not public. On **1 January** the MAL sync closes the previous year (its numbers are frozen) and it appears on the site.
- Rules: completed = finish date in that year; Top 5 genres/studios = best mean score across all your history up to that year (genres with at least 5% of your scored anime, studios with at least 15); seasonals = premiered that year by month (Winter Jan–Mar, Spring Apr–Jun, Summer Jul–Sep, Fall Oct–Dec) and watched that year.
- Top 5 genres and studios show their genre icon and studio logo. The 2026 PNGs were saved before that, so they don't have them.
- 2025 and earlier are kept as the original images.

## Rules

- Genres & Studios: mean of scored anime only; studios need at least 5 scored anime. Arrows compare with the ranking before the last change.
- The year is the anime's **airing year**, taken from MAL.
- Yearly Ranks shows only **completed and scored** anime; Milestones counts **every completed** anime.
- Past milestones are set by hand. New ones (1050, 1100…) are added by the MAL sync when the count crosses them.
- Manual edits live in `overrides.json`, so a MAL sync never overwrites them.
