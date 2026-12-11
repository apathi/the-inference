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
  td("Live brief — HN, Product Hunt, Substack, Job Wire, X", true),
  td("LLM classifier — Claude judges topic + relevance + writes deks (keyword fallback if no key)", true),
  td("Notion data layer — Inbox · Bookmarks · To-dos · YouTube Channels · X Accounts", true),
  td("Free-API migration (HN→Algolia, Substack→RSS, Product Hunt→RSS) — removes Apify for 3/5 sources", false),
  td("Read X / YouTube lists from these Notion DBs (Active toggle drives the brief)", false),
  td("YouTube section via per-channel RSS", false),
  td("Ingest: iOS Shortcut / Telegram → Inbox (send-a-Reel, bookmarks, uploads)", false),
  h2("Secrets (GitHub repo → Settings → Secrets → Actions)"),
  td("APIFY_TOKEN", true),
  td("ANTHROPIC_API_KEY", true),
  td("NOTION_API_KEY  (reuse the youtube-summarizer integration token)", false),
  td("GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_REFRESH_TOKEN  (YouTube auto-subscriptions — optional)", false),
  h2("How it runs"),
  bul("GitHub Actions, daily 7am PT → fetch sources + read Notion → Claude scores/writes → publish to GitHub Pages"),
  bul("Only Apify-backed source: X (+ on-demand Instagram). Everything else free."),
  bul("Code: github.com/apathi/the-inference  ·  DB IDs: brief/notion.config.json"),
];
await api("PATCH", `blocks/${setup.id}/children`, { children });
console.log(`✓ Updated "Setup & Status" (${today})`);
