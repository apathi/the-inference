// ─────────────────────────────────────────────────────────────────────────
//  The Inference — brief configuration
//  This is where YOUR taste lives. Tune priorities, keywords, caps, weights.
// ─────────────────────────────────────────────────────────────────────────

// The 12 topic clusters an AI PM tracks on Hacker News.
//   priority — how much you care (0–1). Multiplies the raw signal.
//   cap      — max stories from this topic in a single brief.
//   keywords — lowercase substrings used to classify a story (title + domain).
export const TOPICS = [
  { id: "models",   label: "Frontier Models & Capabilities", priority: 0.90, cap: 3,
    keywords: ["model", "llm", "gpt", "gemini", "claude", "llama", "mistral", "multimodal",
      "image model", "nano banana", "frontier", "sota", "vega", "vision-language",
      "diffusion", "release", "benchmark", "context window", "foundation model", "reasoning model"] },
  { id: "agents",   label: "Agents & Agent Infrastructure", priority: 1.00, cap: 3,
    keywords: ["agent", "agentic", "agent memory", "sandbox", "orchestrat",
      "autonomous", "tool use", "multi-agent", "memory for"] },
  { id: "evals",    label: "Evals, Observability & Reliability", priority: 0.95, cap: 2,
    keywords: ["eval", "evaluation", "tracing", "observability", "reliability",
      "hallucinat", "guardrail", "unit test", "testing ai", "test your ai"] },
  { id: "mcp",      label: "MCP & Integration Standards", priority: 0.85, cap: 2,
    keywords: ["mcp", "model context protocol", "agents.md", "connector",
      "tool spec", "integration layer"] },
  { id: "coding",   label: "Coding Agents & Dev Tools", priority: 0.90, cap: 2,
    keywords: ["copilot", "coding agent", "cursor", "code assistant",
      "developer tool", "devtool", "pair programm"] },
  { id: "local",    label: "Local & Open Weights", priority: 0.70, cap: 2,
    keywords: ["local llm", "on-device", "open weight", "open-source model",
      "quantiz", "ollama", "gguf", "run locally", "self-host"] },
  { id: "cost",     label: "Cost & Inference Economics", priority: 0.85, cap: 1,
    keywords: ["cost", "cheaper", "inference", "gpu", "pricing", "throughput",
      "latency", "per token", "one-third the cost", "r2 pricing"] },
  { id: "safety",   label: "Safety, Security & Dual-use", priority: 0.80, cap: 2,
    keywords: ["safety", "security", "cyber", "cryptanalys", "prompt injection",
      "jailbreak", "nsa", "vulnerab", "breach", "hacked", "malware", "zero-day",
      "rce", "encryption", "post-quantum"] },
  { id: "policy",   label: "Regulation & Policy", priority: 0.70, cap: 2,
    keywords: ["regulation", "policy", "chat control", "surveillance", "gdpr",
      "ai act", "eu regulation", "ban on", "compliance", "usage policy", "cryptography",
      "restrict", "legislation", "export control"] },
  { id: "strategy", label: "Strategy & Disruption", priority: 0.90, cap: 2,
    keywords: ["state of ai", "acquisition", "funding", "raises", "disrupt",
      "incumbent", "moat", "product manager", "we're cooked", "system of record",
      "saas", "startup"] },
  { id: "adoption", label: "Adoption Reality vs Hype", priority: 0.80, cap: 1,
    keywords: ["real value", "adoption", "roi", "in production", "actually deliver",
      "hype", "enterprise ai", "delivering value"] },
  { id: "culture",  label: "Developer Sentiment & Culture", priority: 0.50, cap: 1,
    keywords: ["burned out", "burnout", "layoff", "hiring", "career", "autodidact",
      "ten years ago", "community"] },
];

// ── Sources: what fetch.mjs pulls each morning (edit these freely) ──────────
export const SOURCES = {
  hn:       { actor: "gentle_cloud~hacker-news-scraper", topMax: 50 },
  substack: { maxPostsPerNewsletter: 3, show: 12,
              // fallback feeds — the live list is the Notion "Publications" DB
              urls: [
                "https://www.news.aakashg.com",      // Product Growth — Aakash Gupta
                "https://www.lennysnewsletter.com",  // Lenny's Newsletter
                "https://www.oneusefulthing.org",    // One Useful Thing — Ethan Mollick
                "https://www.interconnects.ai",      // Interconnects — Nathan Lambert
              ] },
  x:        { actor: "altimis~scweet", perHandle: 5, keep: 30, show: 10, recentDays: 12,
              handles: [
                "karpathy",         // LLMs / frontier
                "emollick",         // AI adoption & science
                "swyx",             // AI engineering trends
                "AndrewYNg",        // AI engineering
                "vasuman",          // AI agents
                "mardehaym",        // enterprise AI
                "Hesamation",       // AI/ML
                "claudeskills101",  // Claude
                "gregisenberg",     // startup ideas / product
                "steipete",         // dev tooling
              ] },
  jobs:     { max: 12 },  // from HN's monthly "Who is hiring?" thread (via the hn actor)
  producthunt: { actor: "maximedupre~product-hunt-scraper", target: "daily", sortBy: "ranking", max: 6 },
  youtube:  { recentDays: 7, keep: 10, candidates: 40, maxChannels: 80 },  // auto-detected from your subscriptions; LLM ranks + gists
};

export const SCORING = {
  // signal = points + comments + recency, normalized then weighted
  weights:      { points: 0.55, comments: 0.30, recency: 0.15 },
  pointsCap:    900,   // a story at/above this maxes the points component
  commentsCap:  500,
  recencyHours: 72,    // linear decay to zero over this window
  // gates
  threshold:    0.12,  // keyword fallback: a story must clear this (after priority) to run
  minRelevance: 5,     // LLM classifier: keep stories rated >= this (0-10)
  maxTotal:     14,    // hard cap on stories in the brief
  flagTop:      3,     // how many to "flag for you" up top
};

// Stories that match no topic are treated as off-desk and dropped — this is
// what keeps "Frank Miller has died" and crypto-price news out of an AI brief.
