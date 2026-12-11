// ─────────────────────────────────────────────────────────────────────────
//  The Inference — LLM classifier (replaces keyword classification)
//  ONE batched Claude call over today's HN stories → per story:
//    { topic (one of config's topic ids, or "other"), relevance 0-10, dek }
//  Writes data/classify.json (keyed by hn_url).
//
//  No ANTHROPIC_API_KEY or any failure → exits cleanly; generate.mjs then
//  falls back to keyword classification. Costs ~a cent or two per run.
//
//  Usage: node brief/classify.mjs
// ─────────────────────────────────────────────────────────────────────────
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { TOPICS } from "./config.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const MODEL = process.env.CLASSIFY_MODEL || process.env.DEK_MODEL || "claude-sonnet-5";

function apiKey(){
  if (process.env.ANTHROPIC_API_KEY) return process.env.ANTHROPIC_API_KEY.trim();
  try { const m = readFileSync(join(HERE, ".env"), "utf8").match(/^\s*ANTHROPIC_API_KEY\s*=\s*(.+)\s*$/m); if (m) return m[1].trim().replace(/^["']|["']$/g, ""); } catch {}
  return null;
}
const KEY = apiKey();
if (!KEY){ console.log("• No ANTHROPIC_API_KEY — skipping LLM classify (generator uses keyword fallback)."); process.exit(0); }

const { items } = JSON.parse(readFileSync(join(HERE, "data/hn.json"), "utf8"));
if (!items.length){ console.log("• No HN items."); process.exit(0); }
const domainOf = u => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };

const menu = TOPICS.map(t => `  ${t.id} — ${t.label}`).join("\n");
const list = items.map((s, i) =>
  `${i + 1}. id: ${s.hn_url}\n   "${s.title}" — ${s.score} pts, ${s.comments} comments, ${domainOf(s.url) || "news.ycombinator.com"}`
).join("\n");

const prompt = `You are the desk editor of "The Inference", a morning intelligence brief for a busy AI product manager. Classify each Hacker News story below — judge meaning and importance, not keywords.

For each story return:
- topic: the single best-fit bucket id, or "other" if it is NOT relevant to an AI PM (general news, unrelated tech, obituaries, hobby projects).
- relevance: integer 0-10 — how important this is to an AI PM who cares about AI capability, agents, evals, cost, adoption, safety, regulation, and strategy. 0 = not AI/PM at all; 10 = must-read.
- dek: ONE sharp sentence on why it matters to an AI PM — lead with the stakes, no hedging, no "this article". Use "" when relevance < 4.

Topic ids:
${menu}
  other — not relevant to an AI PM

Stories:
${list}

Return every story, keyed by its id.`;

const schema = {
  type: "object",
  properties: { items: { type: "array", items: {
    type: "object",
    properties: {
      id: { type: "string" },
      topic: { type: "string", enum: [...TOPICS.map(t => t.id), "other"] },
      relevance: { type: "integer" },
      dek: { type: "string" },
    },
    required: ["id", "topic", "relevance", "dek"],
    additionalProperties: false,
  } } },
  required: ["items"],
  additionalProperties: false,
};

let data;
try {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({
      model: MODEL, max_tokens: 4000, thinking: { type: "disabled" },
      output_config: { format: { type: "json_schema", schema } },
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!res.ok){ console.error(`✗ Claude API ${res.status}: ${(await res.text()).slice(0, 300)}`); console.error("  Keeping keyword fallback."); process.exit(0); }
  data = await res.json();
} catch (e){ console.error(`✗ Claude call failed: ${e.message} — keeping keyword fallback.`); process.exit(0); }
if (data.stop_reason === "refusal"){ console.error("✗ Claude declined; keeping keyword fallback."); process.exit(0); }
const text = (data.content || []).find(b => b.type === "text")?.text || "{}";
const parsed = JSON.parse(text);

const out = {};
for (const r of parsed.items || []){
  if (r.id && r.topic) out[r.id] = { topic: r.topic, relevance: Number(r.relevance) || 0, dek: (r.dek || "").trim() };
}
writeFileSync(join(HERE, "data/classify.json"), JSON.stringify(out, null, 2) + "\n");

const relevant = Object.values(out).filter(v => v.topic !== "other" && v.relevance >= 5).length;
console.log(`✓ Classified ${Object.keys(out).length} stories (model: ${MODEL}) — ${relevant} relevant → brief/data/classify.json`);
