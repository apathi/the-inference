# The Inference

A self-updating morning brief for an AI product manager. Every morning it pulls live data, scores it, and publishes a newspaper-style page.

**Live:** https://apathi.github.io/the-inference/
**Control (Notion):** The Inference — Control · **Code:** github.com/apathi/the-inference

## How it works

```
sources ──▶ fetch ──▶ Claude (HN: score + deks · YouTube: rank + gist) ──▶ render ──▶ GitHub Pages
            + Notion (lists, inbox, bookmarks, to-dos)
```

GitHub Actions runs it daily at 7am PT (and on demand). Only one source costs money (X, via Apify); the rest use free official feeds.

## Sources

| Source | Via | Cost |
|---|---|---|
| Hacker News + Job Wire | Algolia API | free |
| Substack | per-publication RSS | free |
| Product Hunt | Apify | credits |
| YouTube | OAuth subscriptions + per-channel RSS | free |
| X / Twitter | Apify | credits |

## Layout

```
brief/
├── config.mjs          # topics, scoring, sources — the tuning surface
├── fetch.mjs           # pull sources → data/*.json
├── classify.mjs        # Claude classifies + scores HN relevance + writes deks (keyword fallback in generate.mjs)
├── youtube.mjs         # Claude ranks the day's videos (drops off-topic), gists each, auto-sorts channels in Notion
├── generate.mjs        # filter → render → out/brief.html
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

One isolated page, **The Inference — Control**, with five databases:

- **Inbox** — things you send in (Reels, articles, uploads) to surface/process
- **Bookmarks** — saved reads
- **To-dos** — tasks
- **YouTube Channels** / **X Accounts** — the follow lists (toggle `Active` to curate). New YouTube subscriptions are auto-tagged `Category` (AI / Tech / CS / Other) by Claude; non-tech ones are muted automatically.

Edit lists in Notion's apps; the brief reads them each morning. No code change to add/remove a source.

## Tuning

Everything lives in `config.mjs`: topic keywords + priorities + caps, scoring weights, and the source lists. Change a value, push — the next build uses it.

## Run locally

```sh
cp .env.example .env     # add APIFY_TOKEN, ANTHROPIC_API_KEY, NOTION_API_KEY
node brief/fetch.mjs && node brief/classify.mjs && node brief/youtube.mjs && node brief/generate.mjs
open brief/out/brief.html
```
