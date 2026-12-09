# The Inference — your morning brief

A newspaper-style daily brief for an AI product manager. Pulls live data via Apify,
scores Hacker News against 12 topic clusters, and renders a vertical-scroll broadsheet
with drill-in panes for HN, Substack, X, and the HN "Who's Hiring" job wire.

## Layout

```
brief/
├── config.mjs        # the 12 HN topics (keywords, priority, caps), scoring, + SOURCES
├── fetch.mjs         # pulls all 4 sources from Apify (REST API) → data/*.json
├── generate.mjs      # classify → score → filter → render → out/brief.html
├── data/*.json       # one file per source (hn, substack, x, jobs) + deks.json
├── out/brief.html    # the finished brief
├── run.sh            # fetch → generate → open (what the schedule runs)
└── schedule/com.ariharas.theinference.plist   # launchd agent (daily 7am)
```

## One-time setup

1. **Create an Apify API token:** https://console.apify.com/settings/integrations
2. **Save it locally** (never committed):
   ```sh
   cp brief/.env.example brief/.env
   # then edit brief/.env and paste: APIFY_TOKEN=apify_api_xxx
   ```
3. **Test it:**
   ```sh
   node brief/fetch.mjs && node brief/generate.mjs && open brief/out/brief.html
   ```

## Schedule it (daily 7am, local)

```sh
cp brief/schedule/com.ariharas.theinference.plist ~/Library/LaunchAgents/
launchctl load ~/Library/LaunchAgents/com.ariharas.theinference.plist
```

Runs `run.sh` every morning at 7am (and when the Mac wakes if it was asleep).
Logs go to `brief/out/run.log`. To stop: `launchctl unload ~/Library/LaunchAgents/com.ariharas.theinference.plist`.

## Tuning

Everything lives in `config.mjs`:
- **Topics** — keywords, `priority` (how much you care), `cap` (max per topic).
- **SOURCES** — which Substacks, which X handles, HN depth.
- **SCORING** — weights, threshold, caps.

Run `node brief/generate.mjs` after any change.

## Editorial deks

`data/deks.json` holds Claude-written "why it matters" blurbs keyed by story URL.
Stories without a matching dek fall back to a generated template line.
