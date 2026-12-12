// ─────────────────────────────────────────────────────────────────────────
//  The Inference — the editor
//  ONE unified LLM pass over every source (HN, YouTube, Substack, X,
//  Product Hunt). For each item: relevance 0-10 + a one-line dek/gist,
//  judged on (1) relevance to an AI PM, (2) source authority (Tier),
//  (3) engagement relative to the source's size, (4) freshness.
//  Then clusters items that cover the same story across sources.
//
//  Skips anything surfaced on a previous day (seen ledger carried in
//  data/editorial.json; generate.mjs appends what it actually showed).
//
//  Writes data/editorial.json. Any failure degrades gracefully: a missing
//  source section just means generate.mjs uses its non-LLM fallback.
//
//  Usage: node brief/editor.mjs
// ─────────────────────────────────────────────────────────────────────────
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { TOPICS } from "./config.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const MODEL = process.env.CLASSIFY_MODEL || process.env.DEK_MODEL || "claude-sonnet-5";
const SEEN_DAYS = 14;

function envVal(key){
  if (process.env[key]) return process.env[key].trim();
  try { const m = readFileSync(join(HERE, ".env"), "utf8").match(new RegExp(`^\\s*${key}\\s*=\\s*(.+)\\s*$`, "m")); if (m) return m[1].trim().replace(/^["']|["']$/g, ""); } catch {}
  return null;
}
const KEY = envVal("ANTHROPIC_API_KEY");
if (!KEY){ console.log("• No ANTHROPIC_API_KEY — editor skipped (generator uses fallbacks)."); process.exit(0); }

const load = f => { try { return JSON.parse(readFileSync(join(HERE, "data", f), "utf8")); } catch { return { items: [] }; } };
const prev = load("editorial.json");

// ── seen ledger: exclude anything shown on a previous day ────────────────────
const today = new Date().toISOString().slice(0, 10);
const seen = {};
for (const [url, d] of Object.entries(prev.seen || {}))
  if ((Date.now() - new Date(d).getTime()) / 86400000 <= SEEN_DAYS) seen[url] = d;
const seenBefore = url => seen[url] && seen[url] < today;

// ── formatting helpers for the prompt ────────────────────────────────────────
const k = n => n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? (n / 1e3).toFixed(1) + "k" : String(n || 0);
const age = iso => { const h = Math.max(0, (Date.now() - new Date(iso).getTime()) / 36e5); return h < 48 ? Math.round(h) + "h" : Math.round(h / 24) + "d"; };
const domainOf = u => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };

// ── one guarded, truncation-safe Claude call ─────────────────────────────────
async function claude(prompt, schema, maxTokens){
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: MODEL, max_tokens: Math.min(maxTokens, 8000), thinking: { type: "disabled" },
        output_config: { format: { type: "json_schema", schema } },
        messages: [{ role: "user", content: prompt }] }),
    });
    if (!res.ok){ console.error(`  ✗ Claude ${res.status}: ${(await res.text()).slice(0, 140)}`); return null; }
    const d = await res.json();
    if (d.stop_reason === "refusal"){ console.error("  ✗ Claude declined"); return null; }
    if (d.stop_reason === "max_tokens"){ console.error("  ✗ response truncated — batch dropped"); return null; }
    try { return JSON.parse((d.content || []).find(b => b.type === "text")?.text || "{}"); }
    catch (e){ console.error(`  ✗ bad JSON: ${e.message}`); return null; }
  } catch (e){ console.error(`  ✗ Claude call failed: ${e.message}`); return null; }
}

const PERSONA = `You are the desk editor of "The Inference", a daily intelligence brief for a busy AI product manager who tracks: frontier models, agents, evals/reliability, MCP/integration, coding agents & dev tools, open weights, inference cost, safety/security, regulation, strategy/funding, adoption reality, developer culture.

Score each item's relevance 0-10 for that reader (0 = irrelevant, 10 = must-see industry news) weighing, in order:
1. Topical relevance — real AI/tech/CS industry substance beats entertainment or generic content.
2. Source authority — "Must-watch"/"Must-read" tier sources and official/primary sources (AI labs, major conferences) outrank commentary.
3. Engagement relative to the source's size — 80k views on a 100k-sub channel means more than 300k on a 10M-sub channel.
4. Freshness — prefer the newest coverage of a development.`;

const judgeSchema = withTopic => ({ type: "object", properties: { items: { type: "array", items: {
  type: "object", properties: {
    n: { type: "integer" },
    relevance: { type: "integer" },
    ...(withTopic ? { topic: { type: "string", enum: [...TOPICS.map(t => t.id), "other"] } } : {}),
    line: { type: "string" },
  }, required: ["n", "relevance", ...(withTopic ? ["topic"] : []), "line"], additionalProperties: false,
} } }, required: ["items"], additionalProperties: false });

async function judge(label, rows, intro, withTopic){
  // rows: [{ url, text }] — returns { url: {relevance, line, topic?} }
  const out = {};
  for (let i = 0; i < rows.length; i += 50){
    const chunk = rows.slice(i, i + 50);
    const prompt = `${PERSONA}\n\n${intro}\n\nItems:\n${chunk.map((r, j) => `${j + 1}. ${r.text}`).join("\n")}\n\nReturn every item, keyed by its list number n (1-${chunk.length}).`;
    const res = await claude(prompt, judgeSchema(withTopic), 400 + chunk.length * 90);
    for (const r of res?.items || []){
      const row = chunk[r.n - 1]; if (!row) continue;
      out[row.url] = { relevance: Number(r.relevance) || 0, line: (r.line || "").trim(), ...(withTopic ? { topic: r.topic } : {}) };
    }
  }
  console.log(`  ✓ ${label}: judged ${Object.keys(out).length}/${rows.length}`);
  return out;
}

// ── normalize each source into prompt rows ───────────────────────────────────
const fresh = items => items.filter(it => !seenBefore(it.url));

const hnRaw = fresh(load("hn.json").items || []);
const hnRows = hnRaw.map(s => ({ url: s.hn_url,
  text: `[HN] "${s.title}" — ${s.score} pts, ${s.comments} comments, ${domainOf(s.url) || "news.ycombinator.com"}, ${age(s.created_at)} old` }));

const ytRaw = fresh(load("youtube.json").items || []);
const ytRows = ytRaw.map(v => ({ url: v.url,
  text: `[YouTube · ${v.channel}${v.channelSubs ? ` (${k(v.channelSubs)} subs` : "("}${v.tier && v.tier !== "Standard" ? `, ${v.tier}` : ""})] "${v.title}" — ${k(v.views)} views${v.likes ? `, ${k(v.likes)} likes` : ""}${v.comments ? `, ${k(v.comments)} comments` : ""}${v.seconds ? `, ${Math.round(v.seconds / 60)}min` : ""}, ${age(v.published)} old${v.description ? `\n   ${v.description}` : ""}` }));

const sbRaw = fresh(load("substack.json").items || []);
const sbRows = sbRaw.map(p => ({ url: p.url,
  text: `[Newsletter · ${p.publication}${p.tier && p.tier !== "Standard" ? ` (${p.tier})` : ""}] "${p.title}" — ${age(p.publishedAt)} old${p.subtitle ? `\n   ${p.subtitle}` : ""}` }));

const xRaw = fresh(load("x.json").items || []);
const xRows = xRaw.map(t => ({ url: t.url,
  text: `[X · @${t.handle}] "${t.text}" — ${k(t.favouriteCount)} likes, ${k(t.repostCount)} reposts${t.viewCount ? `, ${k(t.viewCount)} views` : ""}, ${age(new Date(t.timestamp).toISOString())} old` }));

const phRaw = fresh(load("producthunt.json").items || []);
const phRows = phRaw.map(p => ({ url: p.url,
  text: `[Product Hunt${p.rank ? ` · #${p.rank} today` : ""}] "${p.name} — ${p.tagline}" — ${p.upvotes} upvotes, ${p.comments} comments${p.description ? `\n   ${p.description.slice(0, 200)}` : ""}` }));

// ── judge every source ───────────────────────────────────────────────────────
console.log(`Editing (model: ${MODEL})…`);
const menu = TOPICS.map(t => `  ${t.id} — ${t.label}`).join("\n");
const [hn, youtube, substack, x, producthunt] = [
  await judge("Hacker News", hnRows,
    `These are Hacker News front-page stories. Also assign each a topic bucket:\n${menu}\n  other — not relevant to an AI PM\nline: ONE sharp sentence on why it matters to an AI PM — lead with the stakes, no hedging, no "this article". Use "" when relevance < 4.`, true),
  await judge("YouTube", ytRows,
    `These are new videos from channels the reader subscribes to. Drop anything off-topic for an AI/tech/CS audience (sports, chess, music, cooking, vlogs, entertainment) by scoring it 0-2.\nline: a one-sentence gist of what the video covers and why it's worth the time — concrete, no "this video". Use "" when relevance < 4.`, false),
  await judge("Newsletters", sbRows,
    `These are new posts from newsletters the reader follows.\nline: ONE sentence on what the post argues/covers and why it matters. Use "" when relevance < 4.`, false),
  await judge("X", xRows,
    `These are recent posts from X accounts the reader follows. Score substance, not engagement bait.\nline: ONE short line of context — what this is about / why it matters. Use "" when relevance < 4.`, false),
  await judge("Product Hunt", phRows,
    `These are today's top Product Hunt launches.\nline: ONE sentence on what it is and who it's for. Use "" when relevance < 4.`, false),
];

// ── cluster the same story across sources ────────────────────────────────────
const verdicts = { hn, youtube, substack, x, producthunt };
const topItems = [];
const titleOf = { };
for (const [src, raw, urlKey, label] of [
  ["hn", hnRaw, s => s.hn_url, s => s.title],
  ["youtube", ytRaw, v => v.url, v => `${v.channel}: ${v.title}`],
  ["substack", sbRaw, p => p.url, p => `${p.publication}: ${p.title}`],
  ["x", xRaw, t => t.url, t => `@${t.handle}: ${t.text.slice(0, 120)}`],
  ["producthunt", phRaw, p => p.url, p => `${p.name} — ${p.tagline}`],
]){
  for (const it of raw){
    const url = urlKey(it), v = verdicts[src][url];
    if (v && v.relevance >= 5){ topItems.push({ src, url, label: label(it) }); titleOf[url] = label(it); }
  }
}
let clusters = [];
if (topItems.length >= 2){
  const clusterSchema = { type: "object", properties: { clusters: { type: "array", items: {
    type: "object", properties: { label: { type: "string" }, ns: { type: "array", items: { type: "integer" } } },
    required: ["label", "ns"], additionalProperties: false } } }, required: ["clusters"], additionalProperties: false };
  const res = await claude(`Below are today's top items across sources. Group ONLY items that cover the SAME story, launch, or event (e.g., one model release covered on HN, X, and YouTube). Do NOT group items merely because they share an author, channel, or publication — the underlying news must be the same. Ignore items with no duplicate — do not force groups. Return [] if nothing overlaps.

Items:
${topItems.map((t, i) => `${i + 1}. [${t.src}] ${t.label}`).join("\n")}

Each cluster: a 2-5 word label + the list numbers (ns) of its members (2+ members each).`, clusterSchema, 1200);
  clusters = (res?.clusters || [])
    .map(c => ({ label: c.label, items: (c.ns || []).map(n => topItems[n - 1]).filter(Boolean).map(t => ({ src: t.src, url: t.url, title: titleOf[t.url] })) }))
    .filter(c => c.items.length >= 2 && new Set(c.items.map(i => i.src)).size >= 2);
  console.log(`  ✓ Clusters: ${clusters.length}${clusters.length ? " — " + clusters.map(c => c.label).join(" · ") : ""}`);
}

writeFileSync(join(HERE, "data/editorial.json"), JSON.stringify({
  date: today, generated_at: new Date().toISOString(), model: MODEL,
  ...verdicts, clusters, seen,
}, null, 2) + "\n");
const n = Object.values(verdicts).reduce((a, v) => a + Object.keys(v).length, 0);
console.log(`→ brief/data/editorial.json (${n} verdicts, ${clusters.length} clusters)`);
