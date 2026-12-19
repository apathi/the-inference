# The Inference

A self-updating morning brief for an AI product manager. Every morning it pulls live data, scores it, and publishes a newspaper-style page.

**Live:** https://apathi.github.io/the-inference/
**Control (Notion):** The Inference — Control · **Code:** github.com/apathi/the-inference

## How it works

```
sources ──▶ fetch ──▶ the editor (ONE Claude pass: relevance · gists · dedupe) ──▶ render ──▶ GitHub Pages
            + Notion (follow lists with Active + Tier, inbox, bookmarks, to-dos)
```

Every item from every source is judged by one LLM "editor" on: relevance to an AI PM → **source authority** (Tier) → engagement *relative to the source's size* → freshness. Items shown on a previous day are skipped (seen ledger in `data/editorial.json`, committed back daily), and the same story covered on multiple sources is clustered ("also on HN · X").

GitHub Actions runs it daily at 7am PT (and on demand). Only X and Product Hunt cost money (Apify); the rest use free official feeds.

## Sources

| Source | Via | Cost |
|---|---|---|
| Hacker News + Job Wire | Algolia API | free |
| Newsletters | RSS, list in Notion "Publications" | free |
| Product Hunt | Apify | credits |
| YouTube | OAuth subscriptions → RSS + Data API stats (views, likes, comments, Shorts filtered) | free |
| X / Twitter | Apify | credits |

## Layout

```
brief/
├── config.mjs          # topics, scoring, sources — the tuning surface
├── fetch.mjs           # pull sources → data/*.json
├── channels.mjs        # Claude categorizes + tiers new YouTube subs in Notion, mutes non-tech
├── editor.mjs          # ONE Claude pass over all sources → relevance, deks/gists, cross-source clusters
├── generate.mjs        # filter → render → out/brief.html + archive/YYYY-MM-DD.html (keyword fallback if the editor didn't run)
├── archive/            # every past edition + index.json manifest — the dateline navigator browses these
├── notion_setup.mjs    # one-time: create the Notion data layer
├── notion_seed.mjs     # one-time: seed X handles + Setup doc
├── notion_status.mjs   # re-run to refresh the Notion Setup & Status page
├── notion.config.json  # Notion DB IDs (not secret)
└── data/*.json         # one file per source
.github/workflows/brief.yml   # daily build + deploy
```

## Setup (GitHub → Settings → Secrets → Actions)

| Secret | For | Required |
|---|---|---|
| `APIFY_TOKEN` | X (and on-demand Instagram) | yes |
| `ANTHROPIC_API_KEY` | Claude deks | optional (falls back to templates) |
| `NOTION_API_KEY` | data layer read/write | yes |
| `GOOGLE_CLIENT_ID` / `_SECRET` / `_REFRESH_TOKEN` | YouTube auto-subscriptions | optional |

## Data layer (Notion)

One isolated page, **The Inference — Control**, with six databases:

- **Inbox** — things you send in (Reels, articles, uploads) to surface/process
- **Bookmarks** — saved reads
- **To-dos** — tasks
- **YouTube Channels** / **X Accounts** / **Publications** — the follow lists, every medium in one place. Toggle `Active` to curate; set `Tier` (Must-watch / Trusted / Standard) to weight a source's authority in ranking. A publication's `Section` routes it to its own pane in the brief (e.g. ByteByteGo) — add a row, pick a section name, done. New YouTube subscriptions are auto-tagged `Category` + `Tier` by Claude; non-tech ones are muted automatically (your manual edits always stick).

Edit lists in Notion's apps; the brief reads them each morning. No code change to add/remove a source.

## Tuning

Everything lives in `config.mjs`: topic keywords + priorities + caps, scoring weights, and the source lists. Change a value, push — the next build uses it.

## Run locally

```sh
cp .env.example .env     # add APIFY_TOKEN, ANTHROPIC_API_KEY, NOTION_API_KEY
node brief/fetch.mjs && node brief/channels.mjs && node brief/editor.mjs && node brief/generate.mjs
open brief/out/brief.html
```
