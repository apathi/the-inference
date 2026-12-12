// ─────────────────────────────────────────────────────────────────────────
//  The Inference — one-time Notion data-layer setup.
//  Creates an isolated "Control" page + 5 clean databases under it, using the
//  EXISTING Notion integration (reused from the youtube summarizer project).
//  Writes the resulting IDs to brief/notion.config.json (IDs are not secret).
//
//  Usage:  node brief/notion_setup.mjs
//  Reads NOTION_API_KEY + NOTION_PARENT_PAGE_ID from env, or from the
//  summarizer's .env if not set.
// ─────────────────────────────────────────────────────────────────────────
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

function fromEnvFile(key){
  const paths = [
    join(HERE, ".env"),
    "/Users/apathi/workspace/PycharmProjects/youtube_transcript_summarizer/youtube_transcript_summarizer/.env",
  ];
  for (const p of paths){
    try {
      const m = readFileSync(p, "utf8").match(new RegExp(`^\\s*${key}\\s*=\\s*(.+)\\s*$`, "m"));
      if (m) return m[1].trim().replace(/^["']|["']$/g, "");
    } catch {}
  }
  return null;
}
const TOKEN  = process.env.NOTION_API_KEY || fromEnvFile("NOTION_API_KEY");
const PARENT = (process.env.NOTION_PARENT_PAGE_ID || fromEnvFile("NOTION_PARENT_PAGE_ID") || "").replace(/-/g, "");
if (!TOKEN || !PARENT){ console.error("✗ Missing NOTION_API_KEY or NOTION_PARENT_PAGE_ID"); process.exit(1); }

async function notion(path, body){
  const r = await fetch("https://api.notion.com/v1/" + path, {
    method: "POST",
    headers: { "Authorization": "Bearer " + TOKEN, "Notion-Version": "2022-06-28", "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`${path} → ${r.status}: ${JSON.stringify(j).slice(0, 300)}`);
  return j;
}
const sel = (...names) => ({ select: { options: names.map(name => ({ name })) } });
const title = t => [{ text: { content: t } }];

// 1. the isolated control page
const page = await notion("pages", {
  parent: { type: "page_id", page_id: PARENT },
  icon: { emoji: "🗞️" },
  properties: { title: { title: title("The Inference — Control") } },
});
console.log("✓ Control page:", page.url);

async function db(name, emoji, properties){
  const d = await notion("databases", {
    parent: { type: "page_id", page_id: page.id },
    icon: { emoji }, title: title(name), properties,
  });
  console.log(`  ✓ ${emoji} ${name}`);
  return d.id;
}

const ids = {
  controlPageId: page.id,
  controlPageUrl: page.url,
  inbox: await db("Inbox", "📥", {
    Name: { title: {} }, URL: { url: {} },
    Type: sel("Reel", "Article", "Video", "Tweet", "Note", "File"),
    Note: { rich_text: {} },
    Status: sel("New", "Processed", "Archived"),
    Summary: { rich_text: {} },
    Added: { created_time: {} },
  }),
  bookmarks: await db("Bookmarks", "🔖", {
    Name: { title: {} }, URL: { url: {} },
    Source: sel("Hacker News", "Substack", "Product Hunt", "X", "YouTube", "Inbox", "Manual"),
    Topic: { multi_select: { options: [] } },
    Status: sel("To read", "Read", "Archived"),
    Saved: { created_time: {} },
  }),
  todos: await db("To-dos", "✅", {
    Name: { title: {} }, Done: { checkbox: {} },
    Due: { date: {} }, Priority: sel("High", "Medium", "Low"),
    Added: { created_time: {} },
  }),
  youtube: await db("YouTube Channels", "📺", {
    Name: { title: {} }, "Channel ID": { rich_text: {} },
    Handle: { rich_text: {} }, Active: { checkbox: {} },
    Category: sel("AI", "Tech", "CS", "Other"),
    Tier: sel("Must-watch", "Trusted", "Standard"),
    Added: { created_time: {} },
  }),
  x: await db("X Accounts", "🐦", {
    Name: { title: {} }, Handle: { rich_text: {} },
    Active: { checkbox: {} }, Added: { created_time: {} },
  }),
  publications: await db("Publications", "📰", {
    Name: { title: {} }, "Feed URL": { url: {} },
    Medium: sel("Substack", "RSS", "Blog"),
    Active: { checkbox: {} },
    Tier: sel("Must-read", "Trusted", "Standard"),
    Section: sel("Newsletters", "ByteByteGo"),   // route a publication to its own pane
    Added: { created_time: {} },
  }),
};

writeFileSync(join(HERE, "notion.config.json"), JSON.stringify(ids, null, 2) + "\n");
console.log("→ wrote brief/notion.config.json");
console.log("\nOpen your workspace:", page.url);
