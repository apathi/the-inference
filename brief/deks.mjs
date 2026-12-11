// ─────────────────────────────────────────────────────────────────────────
//  The Inference — editorial deks (Claude-written)
//  Scores today's HN pull, then asks Claude to write a one-line "why it
//  matters for an AI PM" dek for the top stories. Writes data/deks.json.
//
//  Needs ANTHROPIC_API_KEY (env or brief/.env). If absent, exits cleanly and
//  the generator falls back to a templated dek — the brief still builds.
//
//  Usage:  node brief/deks.mjs
// ─────────────────────────────────────────────────────────────────────────
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { TOPICS, SCORING } from "./config.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const NOW = new Date();
const MODEL = process.env.DEK_MODEL || "claude-sonnet-5";
const DEK_COUNT = 6;   // write deks for the top N scored stories (covers the flagged 3)

// ── token (env or brief/.env) ───────────────────────────────────────────────
function apiKey(){
  if (process.env.ANTHROPIC_API_KEY) return process.env.ANTHROPIC_API_KEY.trim();
  try {
    const env = readFileSync(join(HERE, ".env"), "utf8");
    const m = env.match(/^\s*ANTHROPIC_API_KEY\s*=\s*(.+)\s*$/m);
    if (m) return m[1].trim().replace(/^["']|["']$/g, "");
  } catch {}
  return null;
}
const KEY = apiKey();
if (!KEY){
  console.log("• No ANTHROPIC_API_KEY — skipping Claude deks (generator will use templates).");
  process.exit(0);
}

// ── score (mirrors generate.mjs / config.mjs) ───────────────────────────────
const { items } = JSON.parse(readFileSync(join(HERE, "data/hn.json"), "utf8"));
const domainOf = u => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
const kwHit = (hay, k) => new RegExp("(?<![a-z0-9])" + k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).test(hay);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function classify(it){
  const hay = (it.title + " " + domainOf(it.url)).toLowerCase();
  let best = null, hits = 0;
  for (const t of TOPICS){
    let n = 0; for (const k of t.keywords) if (kwHit(hay, k)) n++;
    if (n > hits || (n === hits && n > 0 && best && t.priority > best.priority)) { best = t; hits = n; }
  }
  return hits > 0 ? best : null;
}
function score(it, t){
  const w = SCORING.weights;
  const p = clamp(it.score, 0, SCORING.pointsCap) / SCORING.pointsCap;
  const c = clamp(it.comments, 0, SCORING.commentsCap) / SCORING.commentsCap;
  const ageH = (NOW - new Date(it.created_at)) / 3.6e6;
  const r = clamp(1 - ageH / SCORING.recencyHours, 0, 1);
  return (w.points * p + w.comments * c + w.recency * r) * t.priority;
}
const top = items.map(it => {
    const t = classify(it);
    return t ? { ...it, topicLabel: t.label, score_: score(it, t) } : null;
  }).filter(Boolean)
  .sort((a, b) => b.score_ - a.score_)
  .slice(0, DEK_COUNT);

if (!top.length){ console.log("• No scored stories — nothing to write deks for."); process.exit(0); }

// ── ask Claude for deks ─────────────────────────────────────────────────────
const list = top.map((s, i) =>
  `${i + 1}. [${s.topicLabel}] "${s.title}" — ${s.score} points, ${s.comments} comments, ${domainOf(s.url) || "news.ycombinator.com"}\n   id: ${s.hn_url}`
).join("\n");

const prompt = `You are the editor of "The Inference", a morning intelligence brief for a busy AI product manager. For each Hacker News story below, write a "dek" — the one-to-two sentence standfirst that sits under a headline and tells the reader why it matters to *them as an AI PM* before they click.

Rules:
- Punchy and specific. Lead with the stakes, not a summary.
- No hedging, no "this article", no "the author argues". Name the real implication.
- 1–2 sentences, under ~40 words each.
- Write for someone who ships AI products and cares about capability, cost, adoption, risk, and strategy.

Stories:
${list}

Return a dek for every story, keyed by its id.`;

const schema = {
  type: "object",
  properties: {
    deks: {
      type: "array",
      items: {
        type: "object",
        properties: { id: { type: "string" }, dek: { type: "string" } },
        required: ["id", "dek"],
        additionalProperties: false,
      },
    },
  },
  required: ["deks"],
  additionalProperties: false,
};

const res = await fetch("https://api.anthropic.com/v1/messages", {
  method: "POST",
  headers: {
    "content-type": "application/json",
    "x-api-key": KEY,
    "anthropic-version": "2023-06-01",
  },
  body: JSON.stringify({
    model: MODEL,
    max_tokens: 1500,
    thinking: { type: "disabled" },
    output_config: { format: { type: "json_schema", schema } },
    messages: [{ role: "user", content: prompt }],
  }),
});

if (!res.ok){
  console.error(`✗ Claude API ${res.status}: ${(await res.text()).slice(0, 300)}`);
  console.error("  Leaving existing deks.json in place; generator will fall back to templates.");
  process.exit(0);
}
const data = await res.json();
if (data.stop_reason === "refusal"){
  console.error("✗ Claude declined the request; keeping existing deks.json.");
  process.exit(0);
}
const text = (data.content || []).find(b => b.type === "text")?.text || "{}";
const parsed = JSON.parse(text);

const deks = {};
for (const d of parsed.deks || []) if (d.id && d.dek) deks[d.id] = d.dek.trim();
writeFileSync(join(HERE, "data/deks.json"), JSON.stringify(deks, null, 2) + "\n");

console.log(`✓ Wrote ${Object.keys(deks).length} Claude deks (model: ${MODEL}) → brief/data/deks.json`);
