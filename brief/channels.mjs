// ─────────────────────────────────────────────────────────────────────────
//  The Inference — Notion channel upkeep (best-effort)
//  New YouTube subscriptions land in the "YouTube Channels" DB untagged;
//  this categorizes them (AI / Tech / CS / Other), assigns a source-authority
//  Tier (Must-watch / Trusted / Standard), and mutes the non-tech ones.
//  Only rows missing a Category are touched — your manual edits stick.
//  YT_RECAT=all re-does every row (repair).
//
//  Usage: node brief/channels.mjs
// ─────────────────────────────────────────────────────────────────────────
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const MODEL = process.env.CLASSIFY_MODEL || process.env.DEK_MODEL || "claude-sonnet-5";
function envVal(key){
  if (process.env[key]) return process.env[key].trim();
  try { const m = readFileSync(join(HERE, ".env"), "utf8").match(new RegExp(`^\\s*${key}\\s*=\\s*(.+)\\s*$`, "m")); if (m) return m[1].trim().replace(/^["']|["']$/g, ""); } catch {}
  return null;
}
const KEY = envVal("ANTHROPIC_API_KEY"), NOTION = envVal("NOTION_API_KEY");
let cfg = {}; try { cfg = JSON.parse(readFileSync(join(HERE, "notion.config.json"), "utf8")); } catch {}
if (!KEY || !NOTION || !cfg.youtube){ console.log("• channels: missing key/config — skipped."); process.exit(0); }

const napi = async (method, path, body) => {
  const r = await fetch("https://api.notion.com/v1/" + path, { method,
    headers: { Authorization: "Bearer " + NOTION, "Notion-Version": "2022-06-28", "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(`${path} ${r.status}`); return r.json();
};

async function claude(prompt, schema, maxTokens){
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, thinking: { type: "disabled" },
        output_config: { format: { type: "json_schema", schema } },
        messages: [{ role: "user", content: prompt }] }),
    });
    if (!res.ok){ console.error(`  ✗ Claude ${res.status}`); return null; }
    const d = await res.json();
    if (d.stop_reason === "refusal" || d.stop_reason === "max_tokens") return null;
    try { return JSON.parse((d.content || []).find(b => b.type === "text")?.text || "{}"); } catch { return null; }
  } catch (e){ console.error(`  ✗ Claude call failed: ${e.message}`); return null; }
}

try {
  const tt = p => p?.title?.[0]?.plain_text || "";
  const recatAll = process.env.YT_RECAT === "all";
  const todo = []; let cur = "";
  do {
    const q = await napi("POST", `databases/${cfg.youtube}/query`, cur ? { page_size: 100, start_cursor: cur } : { page_size: 100 });
    for (const p of q.results) if (recatAll || !p.properties.Category?.select) todo.push({ id: p.id, name: tt(p.properties.Name) });
    cur = q.has_more ? q.next_cursor : "";
  } while (cur);
  if (!todo.length){ console.log("• channels: nothing new to categorize."); process.exit(0); }

  const schema = { type: "object", properties: { items: { type: "array", items: {
    type: "object", properties: {
      n: { type: "integer" },
      category: { type: "string", enum: ["AI", "Tech", "CS", "Other"] },
      tier: { type: "string", enum: ["Must-watch", "Trusted", "Standard"] },
    }, required: ["n", "category", "tier"], additionalProperties: false } } },
    required: ["items"], additionalProperties: false };

  // Batch so the JSON response never truncates; key by list number, not name.
  const got = {};   // row id → {category, tier}
  for (let i = 0; i < todo.length; i += 40){
    const chunk = todo.slice(i, i + 40);
    const prompt = `For an AI product manager's daily brief, classify each YouTube channel:
- category: "AI" (AI/ML), "Tech" (software, hardware, tech industry, startups), "CS" (computer science, programming), or "Other" (anything else — sports, chess, music, cooking, vlogs, entertainment, general news).
- tier: "Must-watch" (official/primary sources — AI labs & vendors, major AI conferences, top-authority researchers), "Trusted" (consistently high-quality tech/CS analysis or education), "Standard" (everything else; always use for Other).

Channels:
${chunk.map((c, j) => `${j + 1}. ${c.name}`).join("\n")}

Return one entry per channel, keyed by its list number n (1-${chunk.length}).`;
    const out = await claude(prompt, schema, 4000);
    for (const r of out?.items || []){ const row = chunk[r.n - 1]; if (row) got[row.id] = { category: r.category, tier: r.tier }; }
  }

  // Only patch rows we actually got a verdict for — never default-mute.
  let n = 0, skipped = 0;
  for (const c of todo){
    const v = got[c.id];
    if (!v){ skipped++; continue; }
    try { await napi("PATCH", `pages/${c.id}`, { properties: {
      Category: { select: { name: v.category } },
      Tier: { select: { name: v.category === "Other" ? "Standard" : v.tier } },
      Active: { checkbox: v.category !== "Other" } } }); n++; } catch {}
  }
  console.log(`✓ channels: categorized + tiered ${n}/${todo.length}${skipped ? ` · ${skipped} skipped (no verdict)` : ""}`);
} catch (e){ console.error(`• channels: skipped — ${e.message.slice(0, 60)}`); }
