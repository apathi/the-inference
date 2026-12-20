// ─────────────────────────────────────────────────────────────────────────
//  The Inference — generator
//  Reads data/hn.json, classifies + scores every story against config.mjs,
//  filters to what clears the bar, and renders out/brief.html.
//
//  Usage:  node brief/generate.mjs
// ─────────────────────────────────────────────────────────────────────────
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { TOPICS, SCORING, SOURCES } from "./config.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const NOW = new Date();

const CSS = `
  :root{
    --paper:#ECEAE2;--field:#E4E1D7;--ink:#1A1813;--ink-soft:#5C564A;--ink-faint:#857E6F;
    --rule:#CAC5B6;--rule-strong:#A69E8C;--spot:#B23020;--spot-ink:#8A2718;
    --display:"Didot","Hoefler Text","Playfair Display",Georgia,"Times New Roman",serif;
    --head:"Hoefler Text","Iowan Old Style",Georgia,"Times New Roman",serif;
    --body:"Charter","Georgia","Times New Roman",serif;
    --ui:"Helvetica Neue","Helvetica","Arial",system-ui,sans-serif;
    --mono:"SF Mono",ui-monospace,"Menlo","Consolas",monospace;
  }
  @media (prefers-color-scheme: dark){
    :root{--paper:#17150F;--field:#201D16;--ink:#EBE6DA;--ink-soft:#A79F8E;--ink-faint:#7D7465;
      --rule:#3A352B;--rule-strong:#50493B;--spot:#E0624F;--spot-ink:#E0624F;}
  }
  :root[data-theme="light"]{--paper:#ECEAE2;--field:#E4E1D7;--ink:#1A1813;--ink-soft:#5C564A;--ink-faint:#857E6F;
    --rule:#CAC5B6;--rule-strong:#A69E8C;--spot:#B23020;--spot-ink:#8A2718;}
  :root[data-theme="dark"]{--paper:#17150F;--field:#201D16;--ink:#EBE6DA;--ink-soft:#A79F8E;--ink-faint:#7D7465;
    --rule:#3A352B;--rule-strong:#50493B;--spot:#E0624F;--spot-ink:#E0624F;}
  *{box-sizing:border-box;}
  body{margin:0;background:var(--paper);color:var(--ink);font-family:var(--body);
    -webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility;line-height:1.5;}
  .wrap{max-width:1120px;margin:0 auto;padding:0 clamp(16px,4vw,40px) 80px;}
  a{color:inherit;text-decoration:none;}
  .kicker{font-family:var(--ui);text-transform:uppercase;letter-spacing:.16em;font-size:11px;font-weight:700;color:var(--spot-ink);}
  .mono{font-family:var(--mono);font-variant-numeric:tabular-nums;}
  header.masthead{padding:34px 0 0;text-align:center;}
  .mast-top{display:flex;justify-content:space-between;align-items:center;font-family:var(--ui);font-size:11px;
    letter-spacing:.14em;text-transform:uppercase;color:var(--ink-faint);border-bottom:1px solid var(--rule);padding-bottom:10px;}
  .mast-top b{color:var(--ink-soft);font-weight:700;}
  .theme-btn{font-family:var(--ui);font-size:11px;letter-spacing:.12em;text-transform:uppercase;background:none;
    border:1px solid var(--rule-strong);color:var(--ink-soft);padding:5px 11px;cursor:pointer;transition:all .2s;}
  .theme-btn:hover{border-color:var(--ink);color:var(--ink);}
  .mast-title{font-family:var(--display);font-weight:400;font-size:clamp(52px,12vw,124px);line-height:.92;
    letter-spacing:-.01em;margin:18px 0 6px;text-wrap:balance;}
  .mast-title .the{display:block;font-size:.26em;letter-spacing:.42em;text-transform:uppercase;margin-bottom:.35em;color:var(--ink-soft);}
  .motto{font-family:var(--head);font-style:italic;color:var(--ink-soft);font-size:clamp(14px,2vw,17px);}
  .mast-rule{height:0;border-top:3px solid var(--spot);border-bottom:1px solid var(--spot);margin:18px 0 0;transform-origin:center;}
  .dateline{display:flex;flex-wrap:wrap;justify-content:center;gap:10px 22px;font-family:var(--ui);font-size:11px;
    letter-spacing:.14em;text-transform:uppercase;color:var(--ink-faint);padding:12px 0;border-bottom:1px solid var(--rule);}
  .dateline .sep{color:var(--spot);}
  #nav{display:flex;gap:10px;align-items:center;}
  #nav a{color:var(--spot-ink);font-weight:700;letter-spacing:.1em;}
  #nav a:hover{text-decoration:underline;}
  #nav select{font-family:var(--mono);font-size:11px;background:var(--paper);color:var(--ink-soft);
    border:1px solid var(--rule);padding:2px 4px;cursor:pointer;}
  .status{display:grid;grid-template-columns:repeat(3,1fr);border:1px solid var(--rule);border-top:none;margin-bottom:40px;}
  .status div{padding:16px 18px;text-align:center;border-right:1px solid var(--rule);}
  .status div:last-child{border-right:none;}
  .status .n{font-family:var(--display);font-size:38px;line-height:1;}
  .status .n.hot{color:var(--spot);}
  .status .l{font-family:var(--ui);font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;color:var(--ink-faint);margin-top:7px;}
  .lead{display:grid;grid-template-columns:2fr 1fr;gap:0 36px;padding-bottom:34px;margin-bottom:12px;border-bottom:2px solid var(--ink);}
  .lead-main{border-right:1px solid var(--rule);padding-right:36px;}
  .lead-head{font-family:var(--head);font-weight:600;font-size:clamp(34px,5.5vw,56px);line-height:1.02;
    letter-spacing:-.015em;margin:8px 0 14px;text-wrap:balance;}
  .lead-head a{background-image:linear-gradient(var(--ink),var(--ink));background-size:0% 1px;background-position:0 100%;
    background-repeat:no-repeat;transition:background-size .3s;}
  .lead-head a:hover{background-size:100% 1px;}
  .dek{font-size:18px;color:var(--ink-soft);max-width:60ch;}
  .dek .firstcap::first-letter{initial-letter:2;font-family:var(--display);font-weight:700;color:var(--spot);margin-right:.08em;}
  .lead-meta{font-family:var(--mono);font-size:12.5px;color:var(--ink-faint);margin-top:16px;display:flex;gap:16px;align-items:center;}
  .lead-side{display:flex;flex-direction:column;gap:20px;}
  .side-item{padding-bottom:18px;border-bottom:1px solid var(--rule);}
  .side-item:last-child{border-bottom:none;}
  .side-head{font-family:var(--head);font-weight:600;font-size:21px;line-height:1.1;margin:6px 0 8px;text-wrap:balance;}
  .side-head a:hover{color:var(--spot-ink);}
  .side-dek{font-family:var(--body);font-size:14px;line-height:1.45;color:var(--ink-soft);margin:0 0 9px;}
  .side-meta{font-family:var(--mono);font-size:11.5px;color:var(--ink-faint);}
  .section{border-bottom:1px solid var(--rule);}
  .sec-head{width:100%;background:none;border:none;cursor:pointer;text-align:left;display:flex;align-items:baseline;gap:16px;
    padding:26px 0 18px;color:inherit;font-family:inherit;border-top:1px solid var(--rule-strong);}
  .sec-head:focus-visible{outline:2px solid var(--spot);outline-offset:4px;}
  .sec-title{font-family:var(--display);font-size:clamp(26px,4vw,40px);font-weight:400;line-height:1;letter-spacing:-.01em;}
  .sec-count{font-family:var(--mono);font-size:12px;color:var(--ink-faint);border:1px solid var(--rule);padding:3px 8px;}
  .sec-cta{margin-left:auto;font-family:var(--ui);font-size:11px;letter-spacing:.14em;text-transform:uppercase;
    color:var(--spot-ink);font-weight:700;white-space:nowrap;display:flex;align-items:center;gap:7px;align-self:center;}
  .sec-cta .arw{transition:transform .35s cubic-bezier(.4,0,.2,1);display:inline-block;}
  .section.open .sec-cta .arw{transform:rotate(90deg);}
  .section.stub .sec-cta{color:var(--ink-faint);}
  .teasers{display:grid;grid-template-columns:repeat(3,1fr);padding-bottom:28px;}
  .teaser{padding:0 22px;border-right:1px solid var(--rule);}
  .teaser:first-child{padding-left:0;}
  .teaser:last-child{border-right:none;padding-right:0;}
  .teaser .tp{font-family:var(--head);font-weight:600;font-size:17.5px;line-height:1.14;margin:3px 0 9px;text-wrap:balance;}
  .teaser .tp a:hover{color:var(--spot-ink);}
  .teaser .tm{font-family:var(--mono);font-size:11px;color:var(--ink-faint);display:flex;gap:12px;}
  .desk{display:grid;grid-template-rows:0fr;transition:grid-template-rows .45s cubic-bezier(.4,0,.2,1);}
  .desk-inner{overflow:hidden;}
  .section.open .desk{grid-template-rows:1fr;}
  .section.open .teasers{display:none;}
  .desk-body{padding:4px 0 34px;}
  .topic-group{margin-top:22px;}
  .topic-group:first-child{margin-top:4px;}
  .topic-label{font-family:var(--ui);font-size:11px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;
    color:var(--spot-ink);display:flex;align-items:center;gap:12px;margin-bottom:4px;}
  .topic-label::after{content:"";flex:1;height:1px;background:var(--rule);}
  .story{display:grid;grid-template-columns:52px 1fr auto;gap:18px;align-items:baseline;padding:13px 0;border-bottom:1px solid var(--rule);}
  .story:hover .st{color:var(--spot-ink);}
  .story .rank{font-family:var(--display);font-size:24px;color:var(--ink-faint);font-variant-numeric:tabular-nums;line-height:1;}
  .story .st{font-family:var(--head);font-weight:500;font-size:19px;line-height:1.18;transition:color .2s;}
  .story .sd{font-family:var(--mono);font-size:11px;color:var(--ink-faint);margin-top:5px;display:flex;gap:14px;align-items:center;}
  .sig{width:120px;height:4px;background:var(--rule);position:relative;flex-shrink:0;}
  .sig i{position:absolute;inset:0 auto 0 0;background:var(--spot);}
  .story .nums{font-family:var(--mono);font-variant-numeric:tabular-nums;text-align:right;white-space:nowrap;}
  .story .nums b{font-size:17px;font-weight:600;}
  .story .nums .pts{color:var(--spot-ink);}
  .story .nums small{display:block;font-size:10.5px;color:var(--ink-faint);letter-spacing:.06em;}
  .stub-body{padding:0 0 30px;}
  .stub-card{border:1px dashed var(--rule-strong);padding:22px 24px;display:flex;align-items:center;gap:20px;flex-wrap:wrap;}
  .stub-card p{margin:0;color:var(--ink-soft);font-size:15px;max-width:52ch;}
  .stub-card .tag{font-family:var(--ui);font-size:10.5px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;
    color:var(--spot-ink);border:1px solid var(--spot);padding:5px 10px;}
  footer{margin-top:48px;padding-top:22px;border-top:3px double var(--rule-strong);text-align:center;font-family:var(--ui);
    font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--ink-faint);line-height:1.9;}
  @media (max-width:720px){
    .lead{grid-template-columns:1fr;}
    .lead-main{border-right:none;padding-right:0;border-bottom:1px solid var(--rule);padding-bottom:24px;margin-bottom:24px;}
    .teasers{grid-template-columns:1fr;}
    .teaser{padding:16px 0;border-right:none;border-bottom:1px solid var(--rule);}
    .teaser:last-child{border-bottom:none;}
    .status .n{font-size:30px;}
    .story{grid-template-columns:34px 1fr;}
    .story .nums{grid-column:2;text-align:left;margin-top:4px;}
    .sec-cta{display:none;}
  }
  @media (prefers-reduced-motion:reduce){*{transition:none!important;}}
`;

const CLIENT = `
(function(){
  "use strict";
  var B = window.BRIEF;
  function esc(x){return String(x).replace(/[&<>"]/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];});}
  function pts(n){return "▲ "+n;}
  function dom(s){try{return new URL(s.url).hostname.replace(/^www\\./,"");}catch(e){return (s.type&&s.type!=="story")?s.type:"news.ycombinator.com";}}
  function href(s){return esc(s.url||s.hn_url);}
  function also(s){
    if(!s.also||!s.also.length) return "";
    return '<span>also on '+s.also.map(function(a){
      return '<a href="'+esc(a.url)+'" target="_blank" rel="noopener" style="text-decoration:underline">'+esc(a.src)+'</a>';
    }).join(" · ")+'</span>';
  }

  document.getElementById("dateline").textContent = B.date;

  var st=[["scanned","Stories scanned",""],["cleared","Cleared the bar",""],["flagged","Flagged for you","hot"]];
  document.getElementById("status").innerHTML = st.map(function(s){
    return '<div><div class="n mono '+s[2]+'">'+B.stats[s[0]]+'</div><div class="l">'+s[1]+'</div></div>';}).join("");

  var L=B.lead, lh="";
  if(L.main){
    lh+='<div class="lead-main"><div class="kicker">Lead &middot; '+esc(L.main.topicLabel)+'</div>'+
      '<h2 class="lead-head"><a href="'+href(L.main)+'" target="_blank" rel="noopener">'+esc(L.main.title)+'</a></h2>'+
      '<p class="dek"><span class="firstcap">'+esc(L.main.dek)+'</span></p>'+
      '<div class="lead-meta mono"><span class="pts">'+pts(L.main.score)+'</span><span>💬 '+L.main.comments+'</span><span>'+esc(dom(L.main))+'</span>'+also(L.main)+'</div></div>';
  }
  lh+='<div class="lead-side">'+(L.side||[]).map(function(s){
    return '<div class="side-item"><div class="kicker">'+esc(s.topicLabel)+'</div>'+
      '<h3 class="side-head"><a href="'+href(s)+'" target="_blank" rel="noopener">'+esc(s.title)+'</a></h3>'+
      (s.dek?'<p class="side-dek">'+esc(s.dek)+'</p>':'')+
      '<div class="side-meta mono">'+pts(s.score)+' &middot; 💬 '+s.comments+' &middot; '+esc(dom(s))+also(s)+'</div></div>';}).join("")+'</div>';
  document.getElementById("lead").innerHTML = lh;

  function teaser(s){
    return '<article class="teaser"><div class="kicker">'+esc(s.topicLabel)+'</div>'+
      '<h4 class="tp"><a href="'+href(s)+'" target="_blank" rel="noopener">'+esc(s.title)+'</a></h4>'+
      '<div class="tm mono"><span>'+pts(s.score)+'</span><span>💬 '+s.comments+'</span></div></article>';
  }
  function desk(){
    var html="",rank=0;
    B.topicsOrder.forEach(function(label){
      var group=B.kept.filter(function(k){return k.topicLabel===label;});
      if(!group.length) return;
      html+='<div class="topic-group"><div class="topic-label">'+esc(label)+'</div>';
      group.forEach(function(s){
        rank++;
        var w=Math.max(6,Math.round(s.score/B.maxPoints*100));
        html+='<a class="story" href="'+href(s)+'" target="_blank" rel="noopener">'+
          '<span class="rank">'+(rank<10?"0":"")+rank+'</span>'+
          '<span><span class="st">'+esc(s.title)+'</span>'+
          '<span class="sd mono"><span>'+esc(dom(s))+'</span><span class="sig"><i style="width:'+w+'%"></i></span></span></span>'+
          '<span class="nums"><b class="pts">'+pts(s.score)+'</b><small>'+s.comments+' comments</small></span></a>';
      });
      html+='</div>';
    });
    return html;
  }

  function feedTeaser(it){
    return '<article class="teaser"><div class="kicker">'+esc(it.kicker)+'</div>'+
      '<h4 class="tp"><a href="'+esc(it.href)+'" target="_blank" rel="noopener">'+esc(it.title)+'</a></h4>'+
      '<div class="tm mono"><span>'+esc(it.n1)+'</span><span>'+esc(it.n2)+'</span></div></article>';
  }
  function feedRow(it,rank){
    var bar = (it.sig==null) ? "" : '<span class="sig"><i style="width:'+it.sig+'%"></i></span>';
    return '<a class="story" href="'+esc(it.href)+'" target="_blank" rel="noopener">'+
      '<span class="rank">'+(rank<10?"0":"")+rank+'</span>'+
      '<span><span class="st">'+esc(it.title)+'</span>'+
      '<span class="sd mono"><span>'+esc(it.dom)+'</span>'+bar+'</span></span>'+
      '<span class="nums"><b class="pts">'+esc(it.n1)+'</b><small>'+esc(it.n2)+'</small></span></a>';
  }

  var SECTIONS=[
    {title:"Hacker News",count:B.stats.cleared+" of "+B.stats.scanned+" kept",kind:"hn"},
    {title:"Product Hunt",kind:"feed",items:B.producthunt,empty:"Today's top launches on Product Hunt — ranked by upvotes."},
    {title:"The Newsletters",kind:"feed",items:B.substack,empty:"Your Substack feeds plug in here — pulled each morning, trimmed to what is worth your coffee."}
  ];
  (B.extraSections||[]).forEach(function(s){
    SECTIONS.push({title:s.title,kind:"feed",items:s.items,empty:"New posts land here each morning."});
  });
  SECTIONS.push(
    {title:"The Feed",kind:"feed",items:B.x,empty:"The handful of X accounts you keep tabs on, scraped via a dedicated Actor — without opening the app."},
    {title:"The Screening Room",kind:"feed",items:B.youtube,empty:"Top recent videos from the channels you follow on YouTube."},
    {title:"The Job Wire",count:"Dec Who’s Hiring",kind:"feed",items:B.jobs,empty:"AI & product roles from HN’s monthly Who’s Hiring thread."}
  );
  var host=document.getElementById("sections");
  SECTIONS.forEach(function(sec){
    var items=sec.items||[];
    var hasDesk = sec.kind==="hn" || (sec.kind==="feed" && items.length);
    var el=document.createElement("section");
    el.className="section"+(hasDesk?"":" stub");
    var count = sec.count || (sec.kind==="feed" ? (items.length+" posts") : "");
    var cta = hasDesk ? '<span class="sec-cta">Read all <span class="arw">▸</span></span>' : '<span class="sec-cta">Not yet wired</span>';
    var inner="";
    if(sec.kind==="hn"){
      inner='<div class="teasers">'+B.kept.slice(0,3).map(teaser).join("")+'</div>'+
        '<div class="desk"><div class="desk-inner"><div class="desk-body">'+desk()+'</div></div></div>';
    } else if(sec.kind==="feed" && items.length){
      var rows=""; items.forEach(function(it,i){ rows+=feedRow(it,i+1); });
      inner='<div class="teasers">'+items.slice(0,3).map(feedTeaser).join("")+'</div>'+
        '<div class="desk"><div class="desk-inner"><div class="desk-body"><div class="topic-group">'+rows+'</div></div></div></div>';
    } else {
      inner='<div class="stub-body"><div class="stub-card"><span class="tag">Coming online</span><p>'+esc(sec.msg||sec.empty)+'</p></div></div>';
    }
    el.innerHTML='<button class="sec-head" aria-expanded="false"><span class="sec-title">'+esc(sec.title)+'</span>'+
      '<span class="sec-count mono">'+esc(count)+'</span>'+cta+'</button>'+inner;
    if(hasDesk){
      var btn=el.querySelector(".sec-head"), ctaEl=el.querySelector(".sec-cta");
      btn.addEventListener("click",function(){
        var open=el.classList.toggle("open");
        btn.setAttribute("aria-expanded",open?"true":"false");
        ctaEl.childNodes[0].nodeValue=open?"Back to front page ":"Read all ";
      });
    }
    host.appendChild(el);
  });

  // date navigator — the manifest is fetched live so frozen archive pages can
  // still see editions published after them
  (function(){
    var el=document.getElementById("nav"); if(!el||!B.iso) return;
    var base=location.pathname.replace(/archive\\/[^/]*$/,"").replace(/[^/]*$/,"");
    fetch(base+"archive/index.json").then(function(r){return r.json();}).then(function(dates){
      if(!dates||!dates.length) return;
      dates.sort();
      var cur=B.iso, i=dates.indexOf(cur), latest=dates[dates.length-1];
      var prev=i>0?dates[i-1]:null, next=(i>=0&&i<dates.length-1)?dates[i+1]:null;
      function nice(d){return new Date(d+"T12:00:00Z").toLocaleDateString("en-US",{month:"short",day:"numeric"});}
      if(dates.length<2){
        el.innerHTML='<span class="sep">&#9670;</span><span>Archive grows daily</span>';
        return;
      }
      var h="";
      if(prev) h+='<a href="'+base+'archive/'+prev+'.html">&lsaquo; '+nice(prev)+'</a>';
      h+='<select id="navSel">'+dates.slice().reverse().map(function(d){
        return '<option value="'+d+'"'+(d===cur?" selected":"")+'>'+nice(d)+(d===latest?" · latest":"")+'</option>';}).join("")+'</select>';
      if(next) h+='<a href="'+base+'archive/'+next+'.html">'+nice(next)+' &rsaquo;</a>';
      if(cur!==latest) h+='<a href="'+base+'">Latest</a>';
      el.innerHTML='<span class="sep">&#9670;</span>'+h;
      document.getElementById("navSel").addEventListener("change",function(){
        if(this.value===cur) return;
        location.href=this.value===latest?base:base+"archive/"+this.value+".html";
      });
    }).catch(function(){});
  })();

  var root=document.documentElement, tb=document.getElementById("themeBtn");
  function isDark(){var t=root.getAttribute("data-theme");return t?t==="dark":window.matchMedia("(prefers-color-scheme:dark)").matches;}
  function sync(){tb.textContent=isDark()?"Morning edition":"Night edition";}
  tb.addEventListener("click",function(){root.setAttribute("data-theme",isDark()?"light":"dark");sync();});
  sync();

  if(!window.matchMedia("(prefers-reduced-motion:reduce)").matches){
    var mr=document.getElementById("mastRule");
    mr.style.transform="scaleX(0)";mr.style.transition="transform .9s cubic-bezier(.2,.7,.2,1)";
    requestAnimationFrame(function(){requestAnimationFrame(function(){mr.style.transform="scaleX(1)";});});
  }
})();
`;

// ── load ──────────────────────────────────────────────────────────────────
const raw = JSON.parse(readFileSync(join(HERE, "data/hn.json"), "utf8"));
const items = raw.items;

// optional feed sources — normalized to a common display shape
function loadItems(p){ try { return JSON.parse(readFileSync(join(HERE, p), "utf8")).items || []; } catch { return []; } }
const shortDate = d => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric" });

// The editor's verdicts (editor.mjs): per-item relevance + one-liner, per source.
let ed = {};
try { ed = JSON.parse(readFileSync(join(HERE, "data/editorial.json"), "utf8")); } catch {}

// Order a feed by the editor's relevance (drop < min); fall back to the given
// order when the editor didn't run. Returns [{ it, line }].
function curate(items, src, urlOf, { min = 4, cap = 10 } = {}){
  const v = ed[src] || {};
  const judged = items.filter(it => v[urlOf(it)]);
  if (!judged.length) return items.slice(0, cap).map(it => ({ it, line: "" }));
  return judged
    .map(it => ({ it, line: v[urlOf(it)].line || "", relevance: v[urlOf(it)].relevance || 0 }))
    .filter(r => r.relevance >= min)
    .sort((a, b) => b.relevance - a.relevance)
    .slice(0, cap);
}

const subRaw = loadItems("data/substack.json").sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt));
const pubDisplay = ({ it: s, line }) => ({
  title: s.title, href: s.url, kicker: s.publication,
  dom: line || s.publication + " · " + shortDate(s.publishedAt),
  n1: s.publication, n2: shortDate(s.publishedAt),
  sig: null,
});
// publications routed to their own pane via the Notion "Section" property
const substack = curate(subRaw.filter(s => (s.section || "Newsletters") === "Newsletters"),
  "substack", s => s.url, { min: 4, cap: SOURCES.substack.show || 12 }).map(pubDisplay);
const extraSections = [...new Set(subRaw.map(s => s.section).filter(s => s && s !== "Newsletters"))]
  .map(name => ({
    title: name,
    items: curate(subRaw.filter(s => s.section === name), "substack", s => s.url, { min: 0, cap: 8 }).map(pubDisplay),
  }))
  .filter(sec => sec.items.length);

const xRaw = loadItems("data/x.json").sort((a, b) => b.timestamp - a.timestamp);
const maxLikes = Math.max(1, ...xRaw.map(t => t.favouriteCount || 0));
const xfeed = curate(xRaw, "x", t => t.url, { min: 4, cap: SOURCES.x.show || 10 })
  .map(({ it: t, line }) => ({
    title: t.text, href: t.url, kicker: "@" + t.handle,
    dom: line || "@" + t.handle + " · " + shortDate(t.timestamp),
    n1: "♥ " + (t.favouriteCount || 0), n2: (t.viewCount || 0).toLocaleString() + " views",
    sig: Math.max(6, Math.round((t.favouriteCount || 0) / maxLikes * 100)),
  }));

const jobsRaw = loadItems("data/jobs.json");
const jobs = jobsRaw.map(j => ({
  title: j.role || j.company, href: j.url, kicker: j.company,
  dom: j.location || "", n1: j.salary || "", n2: j.type || "",
  sig: null,   // no signal bar for jobs
}));

const phRaw = loadItems("data/producthunt.json");
const maxUp = Math.max(1, ...phRaw.map(p => p.upvotes || 0));
const producthunt = curate(phRaw, "producthunt", p => p.url, { min: 0, cap: SOURCES.producthunt.max })
  .map(({ it: p, line }) => ({
    title: p.name, href: p.url, kicker: p.rank ? `#${p.rank} today` : "Product Hunt",
    dom: line || p.tagline || "", n1: "▲ " + (p.upvotes || 0), n2: (p.comments || 0) + " comments",
    sig: Math.max(6, Math.round((p.upvotes || 0) / maxUp * 100)),
  }));

const ytRaw = loadItems("data/youtube.json");
const maxV = Math.max(1, ...ytRaw.map(v => v.views || 0));
const youtube = curate(ytRaw, "youtube", v => v.url, { min: 5, cap: SOURCES.youtube.keep })
  .map(({ it: v, line }) => ({
    title: v.title, href: v.url, kicker: v.channel || "YouTube",
    dom: line || (v.published ? shortDate(v.published) : ""),
    n1: v.views ? "▶ " + v.views.toLocaleString() : "▶ new", n2: v.views ? "views" : "",
    sig: Math.max(6, Math.round((v.views || 0) / maxV * 100)),
  }));

// HN verdicts from the editor, keyed by hn_url
const llm = ed.hn || {};
// optional hand-written dek overrides, keyed by story url
let deks = {};
try { deks = JSON.parse(readFileSync(join(HERE, "data/deks.json"), "utf8")); } catch {}

// ── classify ──────────────────────────────────────────────────────────────
function domainOf(u){ try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } }

// keyword hit on a word boundary (start of word) — prevents "ide" matching "oaklandside",
// while still allowing stems/plurals ("agent" → "agents", "coding agent" → "coding agents").
const kwHit = (hay, k) => new RegExp("(?<![a-z0-9])" + k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).test(hay);

function classify(item){
  const hay = (item.title + " " + domainOf(item.url)).toLowerCase();
  let best = null, bestHits = 0;
  for (const t of TOPICS){
    let hits = 0;
    for (const k of t.keywords) if (kwHit(hay, k)) hits++;
    if (hits > bestHits || (hits === bestHits && hits > 0 && best && t.priority > best.priority)){
      best = t; bestHits = hits;
    }
  }
  return bestHits > 0 ? best : null;   // no match → off-desk, dropped
}

// ── score ─────────────────────────────────────────────────────────────────
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function score(item, topic){
  const w = SCORING.weights;
  const pts = clamp(item.score, 0, SCORING.pointsCap) / SCORING.pointsCap;
  const cmt = clamp(item.comments, 0, SCORING.commentsCap) / SCORING.commentsCap;
  const ageH = (NOW - new Date(item.created_at)) / 3.6e6;
  const rec = clamp(1 - ageH / SCORING.recencyHours, 0, 1);
  const base = w.points * pts + w.comments * cmt + w.recency * rec;
  return base * topic.priority;
}

// ── pipeline: prefer the editor's verdicts; fall back to keywords if absent ──
const topicById = Object.fromEntries(TOPICS.map(t => [t.id, t]));
const editorRan = Object.keys(llm).length > 0;
let usedLLM = 0;
let scored = items.map(it => {
  const ai = llm[it.hn_url];
  if (ai && ai.topic && ai.topic !== "other" && topicById[ai.topic]){
    const rel = Number(ai.relevance) || 0;
    if (rel < SCORING.minRelevance) return null;
    usedLLM++;
    const t = topicById[ai.topic];
    return { ...it, topic: t.id, topicLabel: t.label, score_: rel / 10, dek_: (ai.line || ai.dek || "").trim() };
  }
  // when the editor ran, an unjudged story was either shown on a previous day
  // or rated "other" — drop it rather than keyword-resurrect it
  if (editorRan) return null;
  // fallback: keyword classify + score
  const topic = classify(it);
  if (!topic) return null;
  const s = score(it, topic);
  if (s < SCORING.threshold) return null;
  return { ...it, topic: topic.id, topicLabel: topic.label, score_: s, dek_: "" };
}).filter(Boolean);

// per-topic cap
const byTopic = {};
for (const s of scored.sort((a, b) => b.score_ - a.score_)){
  (byTopic[s.topic] ||= []).push(s);
}
let kept = [];
for (const t of TOPICS){
  if (byTopic[t.id]) kept.push(...byTopic[t.id].slice(0, t.cap));
}
kept.sort((a, b) => b.score_ - a.score_);
kept = kept.slice(0, SCORING.maxTotal);

const flagged = kept.slice(0, SCORING.flagTop);
const maxPoints = Math.max(...kept.map(k => k.score), 1);

// topic display order limited to topics actually present, in config order
const topicsOrder = TOPICS.filter(t => kept.some(k => k.topic === t.id)).map(t => t.label);

// ── deks: LLM-written (from classify.json) → manual override → template ──────
function dek(s){
  return s.dek_ || deks[s.url] || deks[s.hn_url] ||
    `Topped the desk at ${s.score} points and ${s.comments} comments — the day's loudest signal in ${s.topicLabel.split(" & ")[0].toLowerCase()}.`;
}

// ── cross-source cluster links: "also covered on …" for the lead stories ─────
const srcName = { hn: "HN", youtube: "YouTube", substack: "Newsletters", x: "X", producthunt: "Product Hunt" };
function alsoFor(s){
  const mine = [s.hn_url, s.url].filter(Boolean);
  for (const c of ed.clusters || []){
    if (!c.items.some(i => mine.includes(i.url))) continue;
    const seen = new Set(), out = [];   // one link per source
    for (const i of c.items){
      if (mine.includes(i.url) || seen.has(i.src)) continue;
      seen.add(i.src); out.push({ src: srcName[i.src] || i.src, url: i.url });
    }
    return out;
  }
  return [];
}

const BRIEF = {
  iso: NOW.toISOString().slice(0, 10),
  date: NOW.toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" }),
  stats: { scanned: items.length, cleared: kept.length, flagged: flagged.length },
  lead: {
    main: flagged[0] ? { ...flagged[0], dek: dek(flagged[0]), also: alsoFor(flagged[0]) } : null,
    side: flagged.slice(1, 3).map(s => ({ ...s, dek: dek(s), also: alsoFor(s) })),
  },
  kept, topicsOrder, maxPoints,
  substack, extraSections, x: xfeed, jobs, producthunt, youtube,
};

// ── render ────────────────────────────────────────────────────────────────
const html = renderPage(BRIEF);
mkdirSync(join(HERE, "out"), { recursive: true });
writeFileSync(join(HERE, "out/brief.html"), html, "utf8");

// ── archive: keep every edition (committed back by CI) + a live manifest the
//    date navigator fetches at runtime (frozen pages can't know future dates) ─
mkdirSync(join(HERE, "archive"), { recursive: true });
writeFileSync(join(HERE, `archive/${BRIEF.iso}.html`), html, "utf8");
const editions = readdirSync(join(HERE, "archive")).filter(f => /^\d{4}-\d{2}-\d{2}\.html$/.test(f))
  .map(f => f.slice(0, 10)).sort();
writeFileSync(join(HERE, "archive/index.json"), JSON.stringify(editions) + "\n");

// ── seen ledger: record what was actually shown (editor.mjs skips these on
//    later days; same-day reruns are unaffected) ─────────────────────────────
if (ed.date){
  const today = new Date().toISOString().slice(0, 10);
  const shown = [
    ...kept.map(s => s.hn_url),
    ...youtube.map(i => i.href), ...substack.map(i => i.href),
    ...xfeed.map(i => i.href), ...producthunt.map(i => i.href),
  ].filter(Boolean);
  ed.seen = ed.seen || {};
  for (const u of shown) if (!ed.seen[u]) ed.seen[u] = today;
  writeFileSync(join(HERE, "data/editorial.json"), JSON.stringify(ed, null, 2) + "\n");
}

console.log(`✓ ${BRIEF.date}`);
console.log(`  engine: ${usedLLM ? `editor (${usedLLM} HN stories judged)` : "keyword fallback"}`);
console.log(`  scanned ${BRIEF.stats.scanned} · kept ${BRIEF.stats.cleared} · flagged ${BRIEF.stats.flagged}`);
console.log(`  desk: ${topicsOrder.length} topics`);
for (const t of TOPICS){
  const n = kept.filter(k => k.topic === t.id).length;
  if (n) console.log(`    ${String(n).padStart(2)}  ${t.label}`);
}
console.log(`→ brief/out/brief.html`);

// ─────────────────────────────────────────────────────────────────────────
function renderPage(b){
  const DATA = JSON.stringify(b).replace(/</g, "\\u003c");
  return `<title>The Inference — ${b.date}</title>
<style>${CSS}</style>
<div class="wrap">
  <header class="masthead">
    <div class="mast-top">
      <span>No. <b>001</b> · AI Product Desk</span>
      <button class="theme-btn" id="themeBtn" aria-label="Toggle theme">Night edition</button>
    </div>
    <h1 class="mast-title"><span class="the">The</span>Inference</h1>
    <p class="motto">&ldquo;All the signal that&rsquo;s fit to ship.&rdquo;</p>
    <div class="mast-rule" id="mastRule"></div>
    <div class="dateline">
      <span id="dateline"></span><span class="sep">&#9670;</span>
      <span>Morning Edition</span><span class="sep">&#9670;</span>
      <span>Curated for Ari</span>
      <span id="nav"></span>
    </div>
  </header>
  <div class="status" id="status"></div>
  <section class="lead" id="lead"></section>
  <main id="sections"></main>
  <footer>
    The Inference &middot; Assembled from live web data via Apify Actors + Claude<br>
    Generated by the pipeline &middot; scroll the full brief, open the Hacker News desk
  </footer>
</div>
<script>var BRIEF=${DATA};</script>
<script>${CLIENT}</script>`;
}
