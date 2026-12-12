// Idempotent: refresh the "Setup & Status" page inside The Inference — Control.
// Re-run after each milestone to keep Notion current.  Usage: node brief/notion_status.mjs
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(readFileSync(join(HERE, "notion.config.json"), "utf8"));
function tok(k){ for (const p of [join(HERE, ".env"), "/Users/apathi/workspace/PycharmProjects/youtube_transcript_summarizer/youtube_transcript_summarizer/.env"]){ try { const m = readFileSync(p, "utf8").match(new RegExp(`^\\s*${k}\\s*=\\s*(.+)\\s*$`, "m")); if (m) return m[1].trim().replace(/^["']|["']$/g, ""); } catch {} } }
const TOKEN = process.env.NOTION_API_KEY || tok("NOTION_API_KEY");

async function api(method, path, body){
  const r = await fetch("https://api.notion.com/v1/" + path, { method,
    headers: { Authorization: "Bearer " + TOKEN, "Notion-Version": "2022-06-28", "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined });
  const j = await r.json(); if (!r.ok) throw new Error(`${method} ${path} ${r.status}: ${JSON.stringify(j).slice(0,200)}`); return j;
}
const txt = s => [{ text: { content: s } }];
const h2 = s => ({ heading_2: { rich_text: txt(s) } });
const bul = s => ({ bulleted_list_item: { rich_text: txt(s) } });
const td = (s, c) => ({ to_do: { rich_text: txt(s), checked: c } });
const today = new Date().toISOString().slice(0, 10);

// find-or-create the "Setup & Status" child page
const kids = await api("GET", `blocks/${cfg.controlPageId}/children?page_size=100`);
let setup = kids.results.find(b => b.type === "child_page" && b.child_page?.title === "Setup & Status");
if (setup){
  const old = await api("GET", `blocks/${setup.id}/children?page_size=100`);
  for (const b of old.results) await api("DELETE", `blocks/${b.id}`);
} else {
  setup = await api("POST", "pages", { parent: { type: "page_id", page_id: cfg.controlPageId },
    icon: { emoji: "⚙️" }, properties: { title: { title: txt("Setup & Status") } } });
}

const children = [
  bul(`Last updated: ${today}  ·  Live brief: https://apathi.github.io/the-inference/`),
  h2("Status"),
  td("Live brief — HN, Product Hunt, Newsletters, Job Wire, X, YouTube", true),
  td("The editor — ONE Claude pass judges every source: relevance → source authority (Tier) → relative engagement → freshness; writes deks/gists; clusters the same story across sources ('also on HN · X')", true),
  td("No repeats — seen ledger (data/editorial.json) committed back daily; yesterday's items excluded", true),
  td("Follow lists consolidated in Notion — YouTube Channels · X Accounts · Publications, each with Active + Tier", true),
  td("YouTube — OAuth subscriptions → RSS + Data API stats (views/likes/comments, Shorts filtered); new subs auto-categorized + tiered, non-tech muted", true),
  td("Free-API migration (HN→Algolia, Newsletters→RSS, YouTube→RSS+API) — Apify only for X + Product Hunt", true),
  td("Ingest: iOS Shortcut / Telegram → Inbox (send-a-Reel, bookmarks, uploads)", false),
  h2("Curation (all in this page's databases — no code changes)"),
  bul("Active checkbox = monitored; Tier (Must-watch/Must-read · Trusted · Standard) = ranking weight"),
  bul("YouTube Channels: 68 active of 400 subscriptions (AI 15 · Tech 37 · CS 16); review Active for misfiled names"),
  h2("Secrets (GitHub repo → Settings → Secrets → Actions)"),
  td("APIFY_TOKEN", true),
  td("ANTHROPIC_API_KEY", true),
  td("NOTION_API_KEY", true),
  td("GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_REFRESH_TOKEN  (YouTube auto-subscriptions)", true),
  h2("How it runs"),
  bul("GitHub Actions, daily 7am PT: fetch → channels (Notion upkeep) → editor (Claude) → generate → GitHub Pages"),
  bul("Apify-backed: X + Product Hunt only. Everything else free official feeds."),
  bul("Code: github.com/apathi/the-inference  ·  DB IDs: brief/notion.config.json"),
];
await api("PATCH", `blocks/${setup.id}/children`, { children });
console.log(`✓ Updated "Setup & Status" (${today})`);
