// ─────────────────────────────────────────────────────────────────────────
//  The Inference — fetcher
//  Free official feeds for HN / Jobs / Substack / YouTube; Apify only for
//  X and Product Hunt. Writes data/*.json. Each source is independent — a
//  failure logs and is skipped; the brief still builds.
//
//  Env (GitHub secrets): APIFY_TOKEN, NOTION_API_KEY,
//    GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_REFRESH_TOKEN
//
//  Usage:  node brief/fetch.mjs
// ─────────────────────────────────────────────────────────────────────────
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SOURCES } from "./config.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const nowISO = () => new Date().toISOString();
const write = (name, obj) => writeFileSync(join(HERE, "data", name), JSON.stringify(obj, null, 2) + "\n");

function envVal(key){
  if (process.env[key]) return process.env[key].trim();
  try { const m = readFileSync(join(HERE, ".env"), "utf8").match(new RegExp(`^\\s*${key}\\s*=\\s*(.+)\\s*$`, "m")); if (m) return m[1].trim().replace(/^["']|["']$/g, ""); } catch {}
  return null;
}
const APIFY_TOKEN = envVal("APIFY_TOKEN");
const NOTION_KEY = envVal("NOTION_API_KEY");

async function getJSON(url, opts){ const r = await fetch(url, opts); if (!r.ok) throw new Error(`HTTP ${r.status} ${url.slice(0, 55)} — ${(await r.text()).replace(/\s+/g, " ").slice(0, 200)}`); return r.json(); }
const FEED_UA = { "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36" };
async function getText(url){ const r = await fetch(url, { headers: FEED_UA }); if (!r.ok) throw new Error(`HTTP ${r.status} ${url.slice(0, 70)}`); return r.text(); }

async function runActor(actorId, input){
  if (!APIFY_TOKEN) throw new Error("no APIFY_TOKEN");
  const r = await fetch(`https://api.apify.com/v2/acts/${actorId}/run-sync-get-dataset-items?token=${APIFY_TOKEN}`,
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input) });
  if (!r.ok) throw new Error(`${actorId} HTTP ${r.status}: ${(await r.text()).slice(0, 140)}`);
  return r.json();
}

// ── Notion (read lists, sync YouTube channels) ──────────────────────────────
let notionCfg = {}; try { notionCfg = JSON.parse(readFileSync(join(HERE, "notion.config.json"), "utf8")); } catch {}
async function notion(path, body){
  const r = await fetch("https://api.notion.com/v1/" + path, { method: "POST",
    headers: { Authorization: "Bearer " + NOTION_KEY, "Notion-Version": "2022-06-28", "content-type": "application/json" },
    body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`notion ${path} ${r.status}`); return r.json();
}
const rt = p => p?.rich_text?.[0]?.plain_text || "";
const tt = p => p?.title?.[0]?.plain_text || "";

// ── text helpers ────────────────────────────────────────────────────────────
const clean = s => (s || "").replace(/<a\b[^>]*>(.*?)<\/a>/gs, "$1").replace(/<[^>]+>/g, " ")
  .replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&#x2F;/g, "/").replace(/&#x2B;/g, "+")
  .replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&quot;/g, '"').replace(/&#\d+;/g, " ").replace(/\s+/g, " ").trim();
const truncate = (s, n) => s.length > n ? s.slice(0, n).replace(/\s+\S*$/, "") + "…" : s;
const dec = s => (s || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&amp;/g, "&").replace(/&lt;/g, "<")
  .replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;|&#x27;/g, "'").trim();

// ── 1. Hacker News — Algolia (free, no key) ─────────────────────────────────
async function fetchHN(){
  const d = await getJSON("https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=50");
  const items = (d.hits || []).filter(h => h.title).map(h => ({
    title: h.title, score: h.points || 0, comments: h.num_comments || 0, url: h.url || "",
    created_at: h.created_at, hn_url: `https://news.ycombinator.com/item?id=${h.objectID}`, type: "story",
  }));
  write("hn.json", { source: "hn.algolia.com", mode: "front_page", fetched_at: nowISO(), items });
  return items.length;
}

// ── 2. Jobs — HN "Who is hiring?" via Algolia (free) ────────────────────────
async function fetchJobs(){
  const s = await getJSON("https://hn.algolia.com/api/v1/search_by_date?query=who%20is%20hiring&tags=story,author_whoishiring&hitsPerPage=8");
  const thread = (s.hits || []).find(h => /who is hiring/i.test(h.title || "") && !/wants to be hired/i.test(h.title || ""));
  if (!thread){ write("jobs.json", { fetched_at: nowISO(), items: [] }); return 0; }
  const item = await getJSON(`https://hn.algolia.com/api/v1/items/${thread.objectID}`);
  const jobs = [];
  for (const c of (item.children || [])){
    if (!c.text) continue;
    const head = clean(c.text.split(/<p>/i)[0]);
    const parts = head.split("|").map(x => x.trim()).filter(Boolean);
    if (parts.length < 2) continue;
    const rest = parts.slice(2);
    const location = rest.find(p => /remote|onsite|hybrid|,|US|EU|UK|worldwide|SF|NY|london|berlin/i.test(p)) || rest[0] || "";
    const salary = rest.find(p => /\$|€|£|\dk\b/i.test(p)) || "";
    const type = rest.find(p => /full.?time|part.?time|contract|intern/i.test(p)) || "";
    const relevant = /\b(ai|ml|llm|machine learning|product manager|\bpm\b|applied scien|data scien|research|founding)\b/i.test(head);
    jobs.push({ company: parts[0], role: parts[1], location, type, salary, url: `https://news.ycombinator.com/item?id=${c.id}`, relevant });
  }
  const ordered = [...jobs.filter(j => j.relevant), ...jobs.filter(j => !j.relevant)].slice(0, SOURCES.jobs.max);
  write("jobs.json", { source: "hn.algolia.com", thread: thread.title, thread_url: `https://news.ycombinator.com/item?id=${thread.objectID}`, fetched_at: nowISO(), items: ordered });
  return ordered.length;
}

// ── 3. Substack / RSS — feeds from the Notion "Publications" DB ─────────────
function rssItems(xml){
  const channel = dec(xml.match(/<channel>[\s\S]*?<title>([\s\S]*?)<\/title>/)?.[1] || "");
  const out = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)){
    const b = m[1], get = re => b.match(re)?.[1] || "";
    out.push({
      title: dec(get(/<title>([\s\S]*?)<\/title>/)),
      link: dec(get(/<link>([\s\S]*?)<\/link>/)),
      pubDate: get(/<pubDate>([\s\S]*?)<\/pubDate>/).trim(),
      description: truncate(clean(dec(get(/<description>([\s\S]*?)<\/description>/))), 300),
      channel,
    });
  }
  return out;
}
async function pubFeeds(){
  if (NOTION_KEY && notionCfg.publications){
    try {
      const q = await notion(`databases/${notionCfg.publications}/query`, { page_size: 100 });
      const feeds = q.results
        .filter(p => p.properties.Active?.checkbox !== false)
        .map(p => ({ feed: p.properties["Feed URL"]?.url || "", name: tt(p.properties.Name),
          tier: p.properties.Tier?.select?.name || "Standard",
          section: p.properties.Section?.select?.name || "Newsletters" }))
        .filter(f => f.feed);
      if (feeds.length) return feeds;
    } catch {}
  }
  return SOURCES.substack.urls.map(u => ({ feed: u.replace(/\/$/, "") + "/feed", name: "", tier: "Standard", section: "Newsletters" }));
}
async function fetchSubstack(){
  const feeds = await pubFeeds();
  const all = [];
  for (const f of feeds){
    let xml = null, err = null;
    for (let attempt = 0; attempt < 2 && !xml; attempt++){   // one retry — a dead feed must be LOGGED, never silent
      try { xml = await getText(f.feed); }
      catch (e){ err = e; await new Promise(r => setTimeout(r, 2000)); }
    }
    if (!xml){ console.error(`    ✗ feed ${f.name || f.feed}: ${err?.message?.slice(0, 60)}`); continue; }
    // dedicated-section feeds show more of their backlog than the shared Newsletters pane
    const per = f.section !== "Newsletters" ? 8 : SOURCES.substack.maxPostsPerNewsletter;
    for (const it of rssItems(xml).slice(0, per)){
      all.push({ title: it.title, subtitle: it.description, url: it.link,
        publishedAt: it.pubDate ? new Date(it.pubDate).toISOString() : nowISO(),
        reactionCount: 0, commentCount: 0, publication: f.name || it.channel, tier: f.tier, section: f.section });
    }
  }
  write("substack.json", { source: "publications RSS", feeds: feeds.length, fetched_at: nowISO(), items: all });
  return all.length;
}

// ── 4. X — Apify; handles from the Notion "X Accounts" DB (Active) ──────────
async function xHandles(){
  if (NOTION_KEY && notionCfg.x){
    try {
      const q = await notion(`databases/${notionCfg.x}/query`, { page_size: 100 });
      const hs = q.results
        .filter(p => p.properties.Active?.checkbox !== false)
        .map(p => rt(p.properties.Handle).replace(/^@/, "")).filter(Boolean);
      if (hs.length) return hs;
    } catch {}
  }
  return SOURCES.x.handles;
}
async function fetchX(){
  const handles = await xHandles();
  const items = await runActor(SOURCES.x.actor, {
    scrape: "tweets", urls: handles,
    max_items: Math.max(100, handles.length * SOURCES.x.perHandle),
  });
  const cutoff = Date.now() - SOURCES.x.recentDays * 86400000;
  const kept = items
    .filter(t => t.text && t.tweet_url && t.is_reply !== true)
    .map(t => ({ ...t, _ts: Date.parse(t.created_at) || 0 }))
    .filter(t => !t._ts || t._ts >= cutoff)
    .sort((a, b) => b._ts - a._ts).slice(0, SOURCES.x.keep)
    .map(t => ({ text: truncate(clean(t.text), 300), url: t.tweet_url, timestamp: t._ts || Date.now(),
      favouriteCount: Number(t.favorite_count) || 0, repostCount: Number(t.retweet_count) || 0,
      viewCount: Number(t.view_count) || 0, handle: (t.handle || "").replace(/^@/, "") }));
  write("x.json", { source: SOURCES.x.actor, handles, fetched_at: nowISO(), items: kept });
  return kept.length;
}

// ── 5. Product Hunt — Apify ─────────────────────────────────────────────────
async function fetchPH(){
  const items = await runActor(SOURCES.producthunt.actor, {
    resultType: "products",   // required since the actor's Dec 2026 schema update
    target: SOURCES.producthunt.target, sortBy: SOURCES.producthunt.sortBy,
    maxNbItemsToScrape: SOURCES.producthunt.max, shouldIncludePromotedListings: false });
  write("producthunt.json", { source: SOURCES.producthunt.actor, fetched_at: nowISO(),
    items: items.map(p => ({ name: p.name, tagline: p.tagline || "", url: p.url,
      upvotes: p.launchUpvoteCount ?? p.upvotesCount ?? 0, comments: p.commentsCount ?? 0,
      rank: p.dayRank ?? null, description: p.description || "" })) });
  return items.length;
}

// ── 6. YouTube — your subscriptions (OAuth) → Notion sync → channel RSS ──────
async function ytAccessToken(){
  const id = envVal("GOOGLE_CLIENT_ID"), secret = envVal("GOOGLE_CLIENT_SECRET"), refresh = envVal("GOOGLE_REFRESH_TOKEN");
  if (!id || !secret || !refresh) return null;
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: id, client_secret: secret, refresh_token: refresh, grant_type: "refresh_token" }) });
  if (!r.ok) throw new Error(`google token ${r.status}: ${(await r.text()).slice(0, 120)}`);
  return (await r.json()).access_token;
}
async function ytSubscriptions(token){
  const subs = []; let pageToken = "";
  do {
    const d = await getJSON(`https://www.googleapis.com/youtube/v3/subscriptions?part=snippet&mine=true&maxResults=50&order=alphabetical${pageToken ? `&pageToken=${pageToken}` : ""}`, { headers: { Authorization: "Bearer " + token } });
    for (const it of d.items || []) subs.push({ channelId: it.snippet?.resourceId?.channelId, title: it.snippet?.title || "" });
    pageToken = d.nextPageToken || "";
  } while (pageToken);
  return subs.filter(s => s.channelId);
}
async function ytActiveChannels(subs){
  // Upsert new subs into the Notion "YouTube Channels" DB; return only Active
  // ones, each carrying its source-authority Tier (Must-watch / Trusted / Standard).
  // If Notion isn't reachable/shared, fall back to all subscriptions.
  if (!(NOTION_KEY && notionCfg.youtube)) return subs;
  try {
    const existing = {}; let cur = "";
    do {
      const q = await notion(`databases/${notionCfg.youtube}/query`, cur ? { page_size: 100, start_cursor: cur } : { page_size: 100 });
      for (const p of q.results){
        const cid = rt(p.properties["Channel ID"]); if (!cid) continue;
        existing[cid] = { active: p.properties.Active?.checkbox !== false,
          tier: p.properties.Tier?.select?.name || "Standard" };
      }
      cur = q.has_more ? q.next_cursor : "";
    } while (cur);
    for (const s of subs){
      if (!(s.channelId in existing)){
        try { await notion("pages", { parent: { database_id: notionCfg.youtube },
          properties: { Name: { title: [{ text: { content: s.title || s.channelId } }] },
            "Channel ID": { rich_text: [{ text: { content: s.channelId } }] }, Active: { checkbox: true } } });
          existing[s.channelId] = { active: true, tier: "Standard" };
        } catch {}
      }
    }
    return subs.filter(s => existing[s.channelId]?.active !== false)
      .map(s => ({ ...s, tier: existing[s.channelId]?.tier || "Standard" }));
  } catch (e){ console.error(`    (Notion YouTube sync skipped — ${e.message.slice(0, 50)})`); return subs; }
}
function ytVideos(xml, channel){
  const out = [];
  for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)){
    const b = m[1];
    out.push({
      title: dec(b.match(/<title>([\s\S]*?)<\/title>/)?.[1] || ""),
      url: b.match(/<link[^>]*rel="alternate"[^>]*href="([^"]+)"/)?.[1] || b.match(/<link[^>]*href="([^"]+)"/)?.[1] || "",
      published: b.match(/<published>([\s\S]*?)<\/published>/)?.[1] || "",
      views: Number(b.match(/<media:statistics\s+views="(\d+)"/)?.[1] || 0),
      description: truncate(dec(b.match(/<media:description>([\s\S]*?)<\/media:description>/)?.[1] || ""), 300),
      channel,
    });
  }
  return out;
}
const isoDur = d => { // ISO8601 PT#H#M#S → seconds
  const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(d || "");
  return m ? (Number(m[1]) || 0) * 3600 + (Number(m[2]) || 0) * 60 + (Number(m[3]) || 0) : 0;
};
async function ytEnrich(token, vids){
  // One cheap Data API pass: exact view/like/comment counts + duration (to drop
  // Shorts) per video, and subscriber counts per channel (relative popularity).
  const vidId = u => u.match(/[?&]v=([\w-]{6,})/)?.[1] || "";
  const ids = vids.map(v => vidId(v.url)).filter(Boolean);
  const stats = {};
  for (let i = 0; i < ids.length; i += 50){
    const d = await getJSON(`https://www.googleapis.com/youtube/v3/videos?part=statistics,contentDetails&id=${ids.slice(i, i + 50).join(",")}`,
      { headers: { Authorization: "Bearer " + token } });
    for (const it of d.items || []) stats[it.id] = {
      views: Number(it.statistics?.viewCount) || 0, likes: Number(it.statistics?.likeCount) || 0,
      comments: Number(it.statistics?.commentCount) || 0, seconds: isoDur(it.contentDetails?.duration) };
  }
  const chIds = [...new Set(vids.map(v => v.channelId).filter(Boolean))];
  const subsOf = {};
  for (let i = 0; i < chIds.length; i += 50){
    const d = await getJSON(`https://www.googleapis.com/youtube/v3/channels?part=statistics&id=${chIds.slice(i, i + 50).join(",")}`,
      { headers: { Authorization: "Bearer " + token } });
    for (const it of d.items || []) subsOf[it.id] = Number(it.statistics?.subscriberCount) || 0;
  }
  return vids
    .map(v => { const s = stats[vidId(v.url)] || {}; return { ...v,
      views: s.views ?? v.views, likes: s.likes || 0, comments: s.comments || 0,
      seconds: s.seconds || 0, channelSubs: subsOf[v.channelId] || 0 }; })
    .filter(v => !v.seconds || v.seconds > 65);   // drop Shorts
}
async function fetchYouTube(){
  const token = await ytAccessToken();
  if (!token){ write("youtube.json", { fetched_at: nowISO(), items: [] }); console.log("    (no Google OAuth — YouTube skipped)"); return 0; }
  let subs = await ytSubscriptions(token);
  subs = await ytActiveChannels(subs);
  const cutoff = Date.now() - SOURCES.youtube.recentDays * 86400000;

  // Channel RSS in small batches (a 68-wide burst gets rate-limited by
  // youtube.com), with one retry pass for failures. Failures are COUNTED, not
  // swallowed — zero items with many failures must never look like success.
  const wanted = subs.slice(0, SOURCES.youtube.maxChannels);
  const vids = []; let failed = [];
  async function pull(list){
    const stillFailed = [];
    for (let i = 0; i < list.length; i += 8){
      const batch = list.slice(i, i + 8);
      const res = await Promise.allSettled(batch.map(async s => {
        const xml = await getText(`https://www.youtube.com/feeds/videos.xml?channel_id=${s.channelId}`);
        return ytVideos(xml, s.title).map(v => ({ ...v, channelId: s.channelId, tier: s.tier || "Standard" }));
      }));
      res.forEach((r, j) => {
        if (r.status === "fulfilled"){ for (const v of r.value) if (new Date(v.published).getTime() >= cutoff) vids.push(v); }
        else stillFailed.push(batch[j]);
      });
    }
    return stillFailed;
  }
  failed = await pull(wanted);
  if (failed.length){ await new Promise(r => setTimeout(r, 3000)); failed = await pull(failed); }
  if (failed.length) console.error(`    (${failed.length}/${wanted.length} channel feeds failed after retry)`);

  // top candidates by RSS views → enrich with exact stats → drop Shorts
  let candidates = vids.sort((a, b) => (b.views - a.views) || (new Date(b.published) - new Date(a.published)))
    .slice(0, SOURCES.youtube.candidates + 20);
  try { candidates = await ytEnrich(token, candidates); }
  catch (e){ console.error(`    (stats enrich skipped — ${e.message.slice(0, 60)})`); }
  candidates = candidates.sort((a, b) => b.views - a.views).slice(0, SOURCES.youtube.candidates);

  // Never overwrite good candidates with an empty set because fetching failed.
  if (!candidates.length && failed.length > wanted.length / 2){
    let prior = []; try { prior = JSON.parse(readFileSync(join(HERE, "data/youtube.json"), "utf8")).items || []; } catch {}
    if (prior.length){ console.error(`    (feeds down — keeping ${prior.length} previous candidates)`); return prior.length; }
  }
  write("youtube.json", { source: "youtube subscriptions + RSS + Data API", channels: subs.length, fetched_at: nowISO(), items: candidates });
  return candidates.length;
}

// ── run all ─────────────────────────────────────────────────────────────────
console.log("Fetching sources…");
for (const [label, fn] of [["Hacker News", fetchHN], ["Job Wire", fetchJobs], ["Substack", fetchSubstack], ["X", fetchX], ["Product Hunt", fetchPH], ["YouTube", fetchYouTube]]){
  try { const n = await fn(); console.log(`  ✓ ${label.padEnd(12)} ${n} items`); }
  catch (e){ console.error(`  ✗ ${label.padEnd(12)} ${e.message}`); }
}
console.log("→ wrote brief/data/*.json");
