// ─────────────────────────────────────────────────────────────────────────
//  The Inference — YouTube LLM pass
//  1. Ranks the day's candidate videos (from your subscriptions) for an
//     AI / tech / CS audience, drops off-topic ones (chess, vlogs, …), and
//     writes a one-line gist for each → rewrites data/youtube.json.
//  2. Best-effort: categorizes your channels in the Notion "YouTube Channels"
//     DB (AI / Tech / CS / Other) and mutes the non-tech ones.
//
//  No ANTHROPIC_API_KEY → exits; generate.mjs then shows top candidates by views.
//  Usage: node brief/youtube.mjs
// ─────────────────────────────────────────────────────────────────────────
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SOURCES } from "./config.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const MODEL = process.env.CLASSIFY_MODEL || process.env.DEK_MODEL || "claude-sonnet-5";
function envVal(key){
  if (process.env[key]) return process.env[key].trim();
  try { const m = readFileSync(join(HERE, ".env"), "utf8").match(new RegExp(`^\\s*${key}\\s*=\\s*(.+)\\s*$`, "m")); if (m) return m[1].trim().replace(/^["']|["']$/g, ""); } catch {}
  return null;
}
const KEY = envVal("ANTHROPIC_API_KEY");
if (!KEY){ console.log("• No ANTHROPIC_API_KEY — YouTube ranking skipped (top-by-views shown)."); process.exit(0); }

const raw = JSON.parse(readFileSync(join(HERE, "data/youtube.json"), "utf8"));
const cands = raw.items || [];

async function claude(prompt, schema, maxTokens){
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, thinking: { type: "disabled" },
        output_config: { format: { type: "json_schema", schema } },
        messages: [{ role: "user", content: prompt }] }),
    });
    if (!res.ok){ console.error(`✗ Claude ${res.status}: ${(await res.text()).slice(0, 160)}`); return null; }
    const d = await res.json();
    if (d.stop_reason === "refusal") return null;
    return JSON.parse((d.content || []).find(b => b.type === "text")?.text || "{}");
  } catch (e){ console.error(`✗ Claude call failed: ${e.message}`); return null; }
}

// ── 1. rank + gist the videos ───────────────────────────────────────────────
if (cands.length){
  const list = cands.map((v, i) => `${i + 1}. url: ${v.url}\n   [${v.channel}] ${v.views.toLocaleString()} views — "${v.title}"\n   ${(v.description || "").slice(0, 200)}`).join("\n");
  const prompt = `You are the video editor of "The Inference", a daily brief for someone who follows AI, technology, and computer science. Below are recent videos from channels they subscribe to.

Select the ${SOURCES.youtube.keep} most worth-watching for an AI/tech/CS audience, ranked best first. DROP anything off-topic for that audience (sports, chess, cooking, music, vlogs, general entertainment). Weigh BOTH topical relevance (AI, ML, software, hardware, CS, startups, tech industry) AND popularity (view count).

For each selected video write a "gist": one tight sentence on what it covers and why it's worth the time — concrete, no "this video".

Videos:
${list}

Return only the selected videos, best first, keyed by url.`;
  const schema = { type: "object", properties: { items: { type: "array", items: {
    type: "object", properties: { url: { type: "string" }, gist: { type: "string" } },
    required: ["url", "gist"], additionalProperties: false } } }, required: ["items"], additionalProperties: false };

  const out = await claude(prompt, schema, 2000);
  if (out && Array.isArray(out.items)){
    const byUrl = Object.fromEntries(cands.map(v => [v.url, v]));
    const ranked = out.items.map(r => byUrl[r.url] && { ...byUrl[r.url], gist: (r.gist || "").trim() }).filter(Boolean).slice(0, SOURCES.youtube.keep);
    if (ranked.length){
      writeFileSync(join(HERE, "data/youtube.json"), JSON.stringify({ ...raw, items: ranked, ranked_at: new Date().toISOString() }, null, 2) + "\n");
      console.log(`✓ Ranked ${ranked.length}/${cands.length} videos with gists (model: ${MODEL})`);
    }
  }
}

// ── 2. categorize channels in Notion (best-effort) ──────────────────────────
try {
  const NOTION = envVal("NOTION_API_KEY");
  let cfg = {}; try { cfg = JSON.parse(readFileSync(join(HERE, "notion.config.json"), "utf8")); } catch {}
  if (NOTION && cfg.youtube){
    const napi = async (method, path, body) => {
      const r = await fetch("https://api.notion.com/v1/" + path, { method,
        headers: { Authorization: "Bearer " + NOTION, "Notion-Version": "2022-06-28", "content-type": "application/json" },
        body: body ? JSON.stringify(body) : undefined });
      if (!r.ok) throw new Error(`${path} ${r.status}`); return r.json();
    };
    const tt = p => p?.title?.[0]?.plain_text || "";
    // By default only channels missing a Category; YT_RECAT=all re-does every row (repair).
    const recatAll = process.env.YT_RECAT === "all";
    const todo = []; let cur = "";
    do {
      const q = await napi("POST", `databases/${cfg.youtube}/query`, cur ? { page_size: 100, start_cursor: cur } : { page_size: 100 });
      for (const p of q.results) if (recatAll || !p.properties.Category?.select) todo.push({ id: p.id, name: tt(p.properties.Name) });
      cur = q.has_more ? q.next_cursor : "";
    } while (cur);

    const schema = { type: "object", properties: { items: { type: "array", items: {
      type: "object", properties: { name: { type: "string" }, category: { type: "string", enum: ["AI", "Tech", "CS", "Other"] } },
      required: ["name", "category"], additionalProperties: false } } }, required: ["items"], additionalProperties: false };

    // Batch so the JSON response never gets truncated at max_tokens.
    const BATCH = 40;
    const cat = {};
    for (let i = 0; i < todo.length; i += BATCH){
      const chunk = todo.slice(i, i + BATCH);
      const prompt = `Classify each YouTube channel into ONE category for an AI product manager's interests: "AI" (AI/ML), "Tech" (software, hardware, tech industry, startups), "CS" (computer science, programming), or "Other" (anything else — sports, chess, music, cooking, vlogs, entertainment, news).\n\nChannels:\n${chunk.map((c, j) => `${j + 1}. ${c.name}`).join("\n")}\n\nReturn one entry per channel, keyed by its exact name.`;
      const out = await claude(prompt, schema, 4000);
      for (const r of (out?.items || [])) if (r?.name && r?.category) cat[r.name] = r.category;
    }

    if (todo.length){
      // Only patch channels we actually got a category for — never default-mute on a failed call.
      let n = 0, skipped = 0;
      for (const c of todo){
        const category = cat[c.name];
        if (!category){ skipped++; continue; }
        try { await napi("PATCH", `pages/${c.id}`, { properties: { Category: { select: { name: category } }, Active: { checkbox: category !== "Other" } } }); n++; } catch {}
      }
      console.log(`✓ Categorized ${n}/${todo.length} channels in Notion (muted non-tech)${skipped ? ` · ${skipped} skipped (no category returned)` : ""}`);
    }
  }
} catch (e){ console.error(`    (channel categorize skipped — ${e.message.slice(0, 50)})`); }
