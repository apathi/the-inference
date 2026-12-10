// One-time: seed the X Accounts DB with current handles + add a Setup doc page.
// Usage: node brief/notion_seed.mjs
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SOURCES } from "./config.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(readFileSync(join(HERE, "notion.config.json"), "utf8"));
function tok(key){
  for (const p of [join(HERE, ".env"), "/Users/apathi/workspace/PycharmProjects/youtube_transcript_summarizer/youtube_transcript_summarizer/.env"]){
    try { const m = readFileSync(p, "utf8").match(new RegExp(`^\\s*${key}\\s*=\\s*(.+)\\s*$`, "m")); if (m) return m[1].trim().replace(/^["']|["']$/g, ""); } catch {}
  }
}
const TOKEN = process.env.NOTION_API_KEY || tok("NOTION_API_KEY");
async function notion(path, body){
  const r = await fetch("https://api.notion.com/v1/" + path, { method: "POST",
    headers: { Authorization: "Bearer " + TOKEN, "Notion-Version": "2022-06-28", "content-type": "application/json" },
    body: JSON.stringify(body) });
  const j = await r.json(); if (!r.ok) throw new Error(`${path} ${r.status}: ${JSON.stringify(j).slice(0,200)}`); return j;
}
const txt = s => [{ text: { content: s } }];

// seed X handles
for (const h of SOURCES.x.handles){
  await notion("pages", { parent: { database_id: cfg.x }, properties: {
    Name: { title: txt("@" + h) }, Handle: { rich_text: txt(h) }, Active: { checkbox: true },
  }});
}
console.log(`✓ Seeded ${SOURCES.x.handles.length} X accounts`);

// Setup & Status doc page
await notion("pages", {
  parent: { type: "page_id", page_id: cfg.controlPageId },
  icon: { emoji: "⚙️" },
  properties: { title: { title: txt("Setup & Status") } },
  children: [
    { heading_2: { rich_text: txt("Secrets (GitHub repo → Settings → Secrets)") } },
    { to_do: { rich_text: txt("APIFY_TOKEN — set"), checked: true } },
    { to_do: { rich_text: txt("ANTHROPIC_API_KEY — set"), checked: true } },
    { to_do: { rich_text: txt("NOTION_API_KEY — add (reuse summarizer integration token)"), checked: false } },
    { heading_2: { rich_text: txt("Data layer") } },
    { bulleted_list_item: { rich_text: txt("Inbox · Bookmarks · To-dos · YouTube Channels · X Accounts (this page)") } },
    { bulleted_list_item: { rich_text: txt("DB IDs stored in repo: brief/notion.config.json") } },
    { heading_2: { rich_text: txt("Sources") } },
    { to_do: { rich_text: txt("Migrate HN / Substack / Product Hunt to free official APIs (drop Apify)"), checked: false } },
    { to_do: { rich_text: txt("YouTube section via per-channel RSS (fill YouTube Channels DB below)"), checked: false } },
    { to_do: { rich_text: txt("X stays on Apify (only credit-spend source)"), checked: false } },
    { heading_2: { rich_text: txt("Ingest (send-me-this)") } },
    { to_do: { rich_text: txt("iOS Shortcut / Telegram bot → Inbox DB (reels, articles, uploads)"), checked: false } },
  ],
});
console.log("✓ Added Setup & Status page");
