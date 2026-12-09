// ─────────────────────────────────────────────────────────────────────────
//  The Inference — fetcher
//  Pulls all four sources from Apify (REST API) and writes data/*.json.
//  Needs an Apify API token in brief/.env (APIFY_TOKEN=...) or the environment.
//  Create one at: https://console.apify.com/settings/integrations
//
//  Usage:  node brief/fetch.mjs
// ─────────────────────────────────────────────────────────────────────────
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SOURCES } from "./config.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));

// ── token (from env or brief/.env) ──────────────────────────────────────────
function token(){
  if (process.env.APIFY_TOKEN) return process.env.APIFY_TOKEN.trim();
  try {
    const env = readFileSync(join(HERE, ".env"), "utf8");
    const m = env.match(/^\s*APIFY_TOKEN\s*=\s*(.+)\s*$/m);
    if (m) return m[1].trim().replace(/^["']|["']$/g, "");
  } catch {}
  console.error("✗ No Apify token. Put APIFY_TOKEN=... in brief/.env (create a token at");
  console.error("  https://console.apify.com/settings/integrations ) or export APIFY_TOKEN.");
  process.exit(1);
}
const TOKEN = token();

// ── Apify REST: run an actor and get its dataset items ──────────────────────
async function runActor(actorId, input){
  const url = `https://api.apify.com/v2/acts/${actorId}/run-sync-get-dataset-items?token=${TOKEN}`;
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) });
  if (!r.ok) throw new Error(`${actorId} → HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.json();
}
const write = (name, obj) => writeFileSync(join(HERE, "data", name), JSON.stringify(obj, null, 2) + "\n");
const nowISO = () => new Date().toISOString();

// ── HTML cleanup for HN comment postings ────────────────────────────────────
const clean = s => (s || "")
  .replace(/<a\b[^>]*>(.*?)<\/a>/gs, "$1").replace(/<[^>]+>/g, " ")
  .replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&#x2F;/g, "/").replace(/&#x2B;/g, "+")
  .replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&quot;/g, '"').replace(/&#\d+;/g, " ")
  .replace(/\s+/g, " ").trim();
const truncate = (s, n) => s.length > n ? s.slice(0, n).replace(/\s+\S*$/, "") + "…" : s;

// ── 1. Hacker News front page ───────────────────────────────────────────────
async function fetchHN(){
  const items = await runActor(SOURCES.hn.actor, { mode: "top", max_results: SOURCES.hn.topMax, include_comments: false });
  write("hn.json", { source: SOURCES.hn.actor, mode: "top", fetched_at: nowISO(),
    items: items.map(i => ({ title: i.title, score: i.score, comments: i.num_comments,
      url: i.url || "", created_at: i.created_at, hn_url: i.hn_url, type: i.type })) });
  return items.length;
}

// ── 2. Jobs: HN "Who is hiring?" latest thread → parse comments ──────────────
async function fetchJobs(){
  const subs = await runActor(SOURCES.hn.actor, { mode: "user", username: "whoishiring", max_results: 6, include_comments: false });
  const thread = subs.find(s => /who is hiring/i.test(s.title) && !/wants to be hired/i.test(s.title));
  if (!thread) { write("jobs.json", { fetched_at: nowISO(), items: [] }); return 0; }
  const res = await runActor(SOURCES.hn.actor, { mode: "story_comments", story_ids: [String(thread.id)], comment_limit: 50, comment_depth: 0, comment_sort: "rank" });
  const comments = (res[0] && res[0].comments) || [];
  const jobs = [];
  for (const c of comments){
    if (c.dead || c.deleted || !c.text) continue;
    const head = clean(c.text.split(/<p>/i)[0]);
    const parts = head.split("|").map(s => s.trim()).filter(Boolean);
    if (parts.length < 2) continue;
    const rest = parts.slice(2);
    const location = rest.find(p => /remote|onsite|hybrid|,|US|EU|UK|worldwide|SF|NY|london|berlin|remote/i.test(p)) || rest[0] || "";
    const salary = rest.find(p => /\$|€|£|\dk\b/i.test(p)) || "";
    const type = rest.find(p => /full.?time|part.?time|contract|intern/i.test(p)) || "";
    const relevant = /\b(ai|ml|llm|machine learning|product manager|\bpm\b|applied scien|data scien|research|founding)\b/i.test(head);
    jobs.push({ company: parts[0], role: parts[1], location, type, salary, url: c.hn_url, relevant });
  }
  const ordered = [...jobs.filter(j => j.relevant), ...jobs.filter(j => !j.relevant)].slice(0, SOURCES.jobs.max);
  write("jobs.json", { source: `${SOURCES.hn.actor} (story_comments)`, thread: thread.title, thread_url: thread.hn_url, fetched_at: nowISO(), items: ordered });
  return ordered.length;
}

// ── 3. Substack newsletters ─────────────────────────────────────────────────
async function fetchSubstack(){
  const items = await runActor(SOURCES.substack.actor, {
    urls: SOURCES.substack.urls, maxPostsPerNewsletter: SOURCES.substack.maxPostsPerNewsletter,
    includeContent: false, includeComments: false, includePublicationInfo: true });
  write("substack.json", { source: SOURCES.substack.actor, fetched_at: nowISO(),
    items: items.map(s => ({ title: s.title, subtitle: s.subtitle || "", url: s.url,
      publishedAt: s.publishedAt, reactionCount: s.reactionCount || 0,
      commentCount: s.commentCount || 0, publication: s.publicationName || "" })) });
  return items.length;
}

// ── 4. X / Twitter follows ──────────────────────────────────────────────────
async function fetchX(){
  const items = await runActor(SOURCES.x.actor, {
    profileUrls: SOURCES.x.handles.map(h => `https://x.com/${h}`),
    resultsLimit: SOURCES.x.perHandle, skipReposts: true, skipPinnedPosts: false });
  const cutoff = Date.now() - SOURCES.x.recentDays * 86400000;
  const kept = items
    .filter(t => t.postText && t.postUrl && !/\/undefined$/.test(t.postUrl) && t.timestamp >= cutoff)
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, SOURCES.x.keep)
    .map(t => ({ text: truncate(clean(t.postText), 300), url: t.postUrl, timestamp: t.timestamp,
      favouriteCount: t.favouriteCount || 0, repostCount: t.repostCount || 0,
      viewCount: t.viewCount || 0, handle: t["author.screenName"] || t.author?.screenName || "" }));
  write("x.json", { source: SOURCES.x.actor, fetched_at: nowISO(), items: kept });
  return kept.length;
}

// ── 5. Product Hunt — top launches today ────────────────────────────────────
async function fetchPH(){
  const items = await runActor(SOURCES.producthunt.actor, {
    target: SOURCES.producthunt.target, sortBy: SOURCES.producthunt.sortBy,
    maxNbItemsToScrape: SOURCES.producthunt.max, shouldIncludePromotedListings: false });
  write("producthunt.json", { source: SOURCES.producthunt.actor, fetched_at: nowISO(),
    items: items.map(p => ({ name: p.name, tagline: p.tagline || "", url: p.url,
      upvotes: p.launchUpvoteCount ?? p.upvotesCount ?? 0, comments: p.commentsCount ?? 0,
      rank: p.dayRank ?? null, description: p.description || "" })) });
  return items.length;
}

// ── run all ─────────────────────────────────────────────────────────────────
console.log("Fetching sources via Apify…");
for (const [label, fn] of [["Hacker News", fetchHN], ["Job Wire", fetchJobs], ["Substack", fetchSubstack], ["X", fetchX], ["Product Hunt", fetchPH]]){
  try { const n = await fn(); console.log(`  ✓ ${label.padEnd(12)} ${n} items`); }
  catch (e) { console.error(`  ✗ ${label.padEnd(12)} ${e.message}`); }
}
console.log("→ wrote brief/data/*.json");
