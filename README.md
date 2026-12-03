# Franchowo AniManga Hub

A static, read-only website that collects my anime resources: challenges, yearly ranks, milestones, past-year recaps and my YouTube channel. Anime data comes from my public [MyAnimeList](https://myanimelist.net/animelist/Franchowo) list.

No build step: plain HTML, CSS and JavaScript, hosted on GitHub Pages.

## Structure

| Path | What it is |
| --- | --- |
| `index.html` | Hub home with the five sections |
| `yearly-ranks.html` | Year index: overview, timeline, decades, cross-year search |
| `year.html?y=2024` | One year: banner, stats, top 3, cover grid, search and genre filter |
| `editor.html` | Private editor (only works through the local server) |
| `data/mal.json` | Snapshot of my MAL list (completed and scored anime only) |
| `data/overrides.json` | My manual edits: cover crops, banners, titles, years, hidden entries |
| `assets/banners/` | Banner images uploaded from the editor |
| `tools/sync_mal.py` | Downloads my MAL list into `data/mal.json` |
| `tools/editor_server.py` | Local server for the editor |

## Editing

```powershell
python tools/editor_server.py
```

Then open <http://localhost:8765/editor.html>. From there you can:

- **Sync MAL**: pull the latest list from MyAnimeList.
- Click a cover to change its crop, title, airing year or alternative cover, or hide it.
- Set a banner per year, from a URL or an uploaded image.
- **Save changes**: writes `data/overrides.json`.

## Publishing changes

After editing or syncing, commit and push. GitHub Pages updates in a minute or two.

```powershell
git add -A
git commit -m "Update Yearly Ranks"
git push
```

## Rules

- The year is the anime's **airing year**, taken from MAL.
- Only **completed and scored** anime appear.
- Manual edits live in `overrides.json`, so a MAL sync never overwrites them.
