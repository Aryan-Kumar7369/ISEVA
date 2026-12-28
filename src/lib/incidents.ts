import type {
  IncidentClue,
  IncidentDifficulty,
  IncidentScenario,
} from "@/types/iseva";

export const BUILT_IN_INCIDENTS: IncidentScenario[] = [
  {
    id: "checkout-latency-spike",
    title: "Checkout Latency Spike After Deploy",
    role: "Payments On-Call",
    severity: "SEV-1",
    difficulty: "Core",
    durationMinutes: 5,
    alertTime: "02:14 AM",
    summary:
      "Checkout p95 jumped from 120ms to 4.2s eleven minutes after a routine release. Orders are starting to time out.",
    openingLine:
      "It's 2:14 AM and checkout latency spiked from 120ms to over 4 seconds right after deploy v2.18.4. What are your first checks?",
    initialSymptoms: [
      "p95 latency: 120ms → 4.2s",
      "DB CPU: 92% sustained",
      "App memory & CPU flat",
      "v2.18.4 live 11m ago",
    ],
    clues: [
      {
        id: "deploy-diff",
        source: "Deploy",
        label: "v2.18.4 Release Diff",
        detail:
          "Promo validation was refactored to run inside a loop over cart items, querying promo_rules per item instead of batching once per cart.",
        isRootCause: true,
        keywords: [
          "deploy",
          "release",
          "diff",
          "commit",
          "change",
          "rollback",
          "v2.18",
          "code",
          "pr",
          "flag",
        ],
      },
      {
        id: "db-pool",
        source: "Metrics",
        label: "Database Connection Pool",
        detail:
          "Pool usage hit 50/50 active connections. 142 checkout requests are queued waiting for a free connection (avg wait: 3.1s).",
        keywords: [
          "pool",
          "connection",
          "cpu",
          "metric",
          "saturation",
          "queue",
          "wait",
          "traffic",
          "rps",
          "throughput",
        ],
      },
      {
        id: "slow-query",
        source: "Database",
        label: "Slow Query Log",
        detail:
          "SELECT * FROM promo_rules WHERE item_id = $1 is executing ~28 times per checkout request (38–45ms each). No composite index drop was detected.",
        isRootCause: true,
        keywords: [
          "query",
          "sql",
          "slow",
          "n+1",
          "database",
          "db",
          "postgres",
          "index",
          "lock",
          "explain",
        ],
      },
      {
        id: "mitigation-path",
        source: "Infra",
        label: "Rollback & Flag Status",
        detail:
          "Previous build v2.18.3 is still cached across all nodes (rollback takes ~90s). Feature flag promo_v2 can also revert validation immediately.",
        keywords: [
          "rollback",
          "revert",
          "flag",
          "feature",
          "mitigat",
          "stop",
          "bleeding",
          "recover",
          "fix",
          "infra",
          "cluster",
        ],
      },
    ],
    rootCause:
      "Deploy v2.18.4 introduced an N+1 query inside the promo validator loop, multiplying database queries per cart and exhausting the connection pool.",
    expectedChecks: [
      "Check recent deploy diff / consider immediate rollback or feature flag",
      "Inspect database CPU, connection pool saturation, and queued requests",
      "Pull slow query logs to catch the per-item N+1 query pattern",
      "Verify p95 latency and pool wait time drop after mitigation",
    ],
    resolutionSummary:
      "Toggle off promo_v2 (or roll back to v2.18.3) to restore checkout immediately, then replace the loop with a single batched WHERE item_id = ANY($1) query with a load test before re-releasing.",
  },
  {
    id: "intermittent-502-lb",
    title: "Intermittent 502s Behind Load Balancer",
    role: "Platform Engineer",
    severity: "SEV-1",
    difficulty: "Senior",
    durationMinutes: 5,
    alertTime: "11:42 PM",
    summary:
      "3–6% of API calls return 502 Bad Gateway in sharp bursts every minute, yet application error logs are almost completely silent.",
    openingLine:
      "We're seeing random 502s on about 5% of API traffic, especially at the top of each minute, and the app servers look totally healthy. Where do you look first?",
    initialSymptoms: [
      "502 rate: 3%–6% bursts",
      "App error logs quiet",
      "Pod CPU: 22% / RAM: 41%",
      "Health checks: 100% OK",
    ],
    clues: [
      {
        id: "lb-logs",
        source: "Infra",
        label: "Load Balancer Error Logs",
        detail:
          "Hundreds of entries: 'upstream prematurely closed connection while reading response header from upstream' right when requests reuse an idle socket.",
        keywords: [
          "load balancer",
          "lb",
          "nginx",
          "alb",
          "proxy",
          "gateway",
          "upstream",
          "502",
          "infra",
          "socket",
          "network",
        ],
      },
      {
        id: "keep-alive",
        source: "Config",
        label: "Keep-Alive Timeout Settings",
        detail:
          "Load balancer idle keep-alive timeout is 65s. Application HTTP server keepAliveTimeout is left at its 5s default—closing sockets while the proxy still thinks they are open.",
        isRootCause: true,
        keywords: [
          "timeout",
          "keep-alive",
          "keepalive",
          "keep alive",
          "idle",
          "config",
          "header",
          "reset",
          "tcp",
          "close",
        ],
      },
      {
        id: "pod-metrics",
        source: "Metrics",
        label: "Pod & Restart Telemetry",
        detail:
          "Zero OOMKills, zero pod restarts, GC pauses stay under 12ms. Latency on successful 200 responses is a flat 45ms.",
        keywords: [
          "pod",
          "restart",
          "oom",
          "memory",
          "cpu",
          "gc",
          "crash",
          "health",
          "metric",
        ],
      },
      {
        id: "client-retries",
        source: "Logs",
        label: "Edge & Client Retry Pattern",
        detail:
          "Mobile clients automatically retry 502 responses twice with no jitter, causing brief synchronized traffic spikes after each idle timeout wave.",
        keywords: [
          "log",
          "retry",
          "client",
          "mobile",
          "burst",
          "spike",
          "minute",
          "jitter",
          "backoff",
        ],
      },
    ],
    rootCause:
      "The upstream server's keep-alive timeout (5s) is shorter than the load balancer's idle timeout (65s), creating a race condition where the proxy writes to a socket the server just closed.",
    expectedChecks: [
      "Separate app crashes from proxy/upstream failures by checking pod restarts and load balancer logs",
      "Compare keep-alive and idle timeouts between load balancer and app server",
      "Notice silent app logs point to transport/connection resets rather than thrown exceptions",
      "Add jittered retries and confirm 502 rate hits zero after timeout alignment",
    ],
    resolutionSummary:
      "Set app server keepAliveTimeout higher than the load balancer's idle timeout (e.g., 70s server vs 65s LB) and headersTimeout slightly above that (e.g., 72s), then add exponential backoff with jitter on client retries.",
  },
  {
    id: "flash-sale-cache-stampede",
    title: "Flash Sale Cache Stampede",
    role: "Backend On-Call",
    severity: "SEV-1",
    difficulty: "Senior",
    durationMinutes: 5,
    alertTime: "06:03 PM",
    summary:
      "Forty seconds into a flash sale, the catalog API started timing out and Redis hit rate plunged from 98% to 19%.",
    openingLine:
      "The flash sale just launched and product pages are timing out. Redis hit rate crashed from 98% to 19% in under a minute. How do you investigate?",
    initialSymptoms: [
      "Redis hit rate: 98% → 19%",
      "Catalog API timing out",
      "DB replicas pegged at 99%",
      "No recent code deploy",
    ],
    clues: [
      {
        id: "redis-telemetry",
        source: "Metrics",
        label: "Redis Eviction vs Expiration",
        detail:
          "evicted_keys is 0 and memory usage is only 64%. However, expired_keys spiked by 120 keys at the exact second 18:02:00.",
        keywords: [
          "redis",
          "cache",
          "evict",
          "memory",
          "expir",
          "hit rate",
          "miss",
          "metric",
          "key",
        ],
      },
      {
        id: "ttl-config",
        source: "Config",
        label: "Cache Warming & TTL Job",
        detail:
          "An hourly cron job pre-warmed the top 100 flash-sale SKUs together with a hard TTL of 3600s and zero randomness/jitter.",
        isRootCause: true,
        keywords: [
          "ttl",
          "cron",
          "warm",
          "jitter",
          "config",
          "same time",
          "sync",
          "schedule",
        ],
      },
      {
        id: "db-replicas",
        source: "Database",
        label: "Database Active Queries",
        detail:
          "4,800 identical SELECT queries for the same 12 hot product IDs hit the database simultaneously within 2 seconds, starving normal reads.",
        keywords: [
          "db",
          "database",
          "replica",
          "sql",
          "query",
          "load",
          "thundering",
          "stampede",
          "hot",
        ],
      },
      {
        id: "missing-lock",
        source: "Logs",
        label: "Cache Miss Handler Path",
        detail:
          "Logs show zero request coalescing (singleflight) or mutex locks on cache misses—every concurrent miss queries the DB directly.",
        keywords: [
          "log",
          "lock",
          "mutex",
          "singleflight",
          "coalesc",
          "stale",
          "revalidate",
          "fallback",
          "miss",
        ],
      },
    ],
    rootCause:
      "All hot catalog keys were warmed together with an identical TTL and no jitter. When they expired simultaneously, thousands of concurrent misses flooded the database without request coalescing.",
    expectedChecks: [
      "Distinguish memory eviction from synchronized TTL expiration in Redis",
      "Check database query volume for duplicate hot-key reads",
      "Check whether cache misses use request coalescing, locking, or stale-while-revalidate",
      "Stabilize immediately by serving cached/stale snapshots and adding TTL jitter",
    ],
    resolutionSummary:
      "Immediately re-warm hot SKUs with randomized TTL jitter (+10–30%), temporarily allow stale-while-revalidate or CDN caching, and add singleflight/distributed locking so only one request recomputes an expired key.",
  },
  {
    id: "duplicate-webhook-charges",
    title: "Duplicate Payment Webhook Debits",
    role: "Payments Staff Engineer",
    severity: "SEV-2",
    difficulty: "Staff",
    durationMinutes: 5,
    alertTime: "03:28 AM",
    summary:
      "Support flagged 18 customers who received duplicate fulfillment emails and ledger debits in the last hour. No outage alerts fired.",
    openingLine:
      "Support escalated 18 duplicate order debits and confirmation emails in the past hour, even though uptime is green. How do you narrow this down?",
    initialSymptoms: [
      "18 duplicate ledger debits",
      "Duplicate receipt emails",
      "HTTP uptime: 100% green",
      "Webhook p95: 11.8 seconds",
    ],
    clues: [
      {
        id: "webhook-logs",
        source: "Logs",
        label: "Webhook Handler Logs",
        detail:
          "The payment gateway delivered identical provider_event_id values 2–3 times because our endpoint took >10s to acknowledge with 200 OK.",
        keywords: [
          "webhook",
          "retry",
          "gateway",
          "stripe",
          "duplicate",
          "event",
          "log",
          "timeout",
          "200",
          "ack",
        ],
      },
      {
        id: "ledger-schema",
        source: "Database",
        label: "Database Schema & Constraints",
        detail:
          "webhook_events lacks a UNIQUE constraint on provider_event_id, and the handler performs a SELECT-then-INSERT outside a serializable/atomic guard.",
        isRootCause: true,
        keywords: [
          "db",
          "database",
          "unique",
          "constraint",
          "idempoten",
          "schema",
          "table",
          "race",
          "transaction",
          "ledger",
          "insert",
        ],
      },
      {
        id: "sync-email",
        source: "Metrics",
        label: "Handler Span Breakdown",
        detail:
          "Traces show 9.4s of the 11.8s handler time is spent synchronously generating a PDF invoice and waiting on the email provider.",
        keywords: [
          "metric",
          "trace",
          "latency",
          "slow",
          "email",
          "pdf",
          "sync",
          "span",
          "11",
          "duration",
        ],
      },
      {
        id: "queue-status",
        source: "Deploy",
        label: "Worker Queue & Recent Refactor",
        detail:
          "The background worker queue is healthy and idle. A cleanup PR 3 hours ago moved invoice/email dispatch inline before sending HTTP 200.",
        keywords: [
          "queue",
          "worker",
          "async",
          "job",
          "deploy",
          "pr",
          "refactor",
          "change",
          "background",
        ],
      },
    ],
    rootCause:
      "A refactor moved slow PDF/email work inline before returning 200 OK, pushing webhook latency past the provider's retry timeout. Without an atomic idempotency constraint on provider_event_id, retries created duplicate debits.",
    expectedChecks: [
      "Check webhook delivery logs for repeated event IDs and retry timeouts",
      "Inspect database idempotency constraints and check-then-act race windows",
      "Break down handler latency to spot slow synchronous side effects",
      "Plan immediate containment (pause/reconcile duplicates) plus durable idempotency fix",
    ],
    resolutionSummary:
      "Enforce a UNIQUE constraint on provider_event_id using INSERT ... ON CONFLICT DO NOTHING inside the debit transaction, move PDF/email work back to the async queue so webhooks return 200 in <200ms, and audit/refund the 18 duplicate debits.",
  },
];

export function matchCluesByKeywords(
  message: string,
  clues: IncidentClue[],
  alreadyRevealed: string[]
): IncidentClue[] {
  const normalized = message.toLowerCase();
  const revealedSet = new Set(alreadyRevealed);

  const scored = clues
    .filter((c) => !revealedSet.has(c.id))
    .map((clue) => {
      const kws = clue.keywords ?? [clue.source.toLowerCase()];
      const hits = kws.reduce(
        (acc, kw) => (normalized.includes(kw.toLowerCase()) ? acc + 1 : acc),
        0
      );
      return { clue, hits };
    })
    .filter((item) => item.hits > 0)
    .sort((a, b) => b.hits - a.hits);

  return scored.slice(0, 1).map((item) => item.clue);
}

export function buildIncidentTurnPrompt(
  scenario: IncidentScenario,
  revealedClueIds: string[]
): string {
  const clueListing = scenario.clues
    .map((c) => {
      const status = revealedClueIds.includes(c.id)
        ? "ALREADY_REVEALED"
        : "LOCKED";
      return `- id="${c.id}" [${c.source}] (${status}) ${c.label}: ${c.detail}`;
    })
    .join("\n");

  return [
    "You are running a realistic, calm, high-signal production on-call incident simulation for a software engineer.",
    `Incident: ${scenario.title} (${scenario.severity}, ${scenario.alertTime})`,
    `Context: ${scenario.summary}`,
    `True Root Cause (DO NOT reveal directly until the engineer deduces it or explicitly asks to end): ${scenario.rootCause}`,
    "Evidence available:",
    clueListing,
    "Simulation rules:",
    "- Respond with ONLY a valid raw JSON object (no markdown fences, no commentary outside JSON).",
    "- Keep 'reply' to 2 to 3 crisp, natural spoken sentences in the SAME language as the engineer's latest message (English, Hindi, Hinglish, Tamil, etc.). No markdown, bullets, emojis, or reading long log dumps verbatim.",
    "- Only include a clue ID inside 'revealClueIds' if the engineer actually asked about or investigated that signal (max 2 new clues per turn). Only return LOCKED clue IDs.",
    "- If the engineer proposes a broad guess without checking evidence, give realistic pushback and ask which concrete signal they want to inspect next.",
    "- Set 'rootCauseIdentified' to true ONLY if the engineer accurately explained the underlying root cause (not just symptoms).",
    "Exact JSON schema:",
    JSON.stringify({
      reply: "Short spoken on-call response referencing any newly uncovered clue naturally.",
      revealClueIds: ["optional-locked-clue-id"],
      rootCauseIdentified: false,
    }),
  ].join("\n");
}

export function buildIncidentReviewPrompt(params: {
  scenario: IncidentScenario;
  outcome: "resolved" | "partial" | "incomplete";
  revealedCount: number;
  totalClues: number;
}): string {
  return [
    "You are a Staff Engineer running a calm, blameless post-incident debrief on a software engineer's debugging walkthrough.",
    `Incident: ${params.scenario.title}`,
    `Actual Root Cause: ${params.scenario.rootCause}`,
    `Expected strong checks: ${params.scenario.expectedChecks.join(" | ")}`,
    `Evidence uncovered: ${params.revealedCount}/${params.totalClues} clues.`,
    `Calibrated outcome: ${params.outcome.toUpperCase()}.`,
    "Rules:",
    "- Respond with ONLY a valid raw JSON object (no markdown fences, no text outside JSON).",
    "- Stay faithful to the calibrated outcome above.",
    "- Base strengths and missedChecks strictly on what the engineer actually asked and proposed in the transcript.",
    "- Keep every item concise (1 short sentence, max 22 words).",
    "- Write in the same language the engineer primarily used in the session (keep technical terms in English where natural).",
    "Exact JSON schema:",
    JSON.stringify({
      summary: "One crisp overall assessment sentence.",
      strengths: ["Specific good check or instinct", "Second strength"],
      missedChecks: ["Specific missing check or earlier step", "Second gap"],
    }),
  ].join("\n");
}

export function buildScenarioGeneratorPrompt(
  topic: string,
  difficulty: IncidentDifficulty
): string {
  return [
    "You are designing a realistic 5-minute production on-call incident simulation for a software engineer.",
    `Topic / Stack requested: ${topic}`,
    `Difficulty: ${difficulty}`,
    "Rules:",
    "- Respond with ONLY a valid raw JSON object (no markdown fences, no commentary).",
    "- Invent ONE concrete, realistic, technically accurate root cause with 4 distinct clues across sources from: Logs, Metrics, Deploy, Database, Infra, Config.",
    "- Keep clue details crisp (1 to 2 short sentences each, with realistic numbers).",
    "- Keep initialSymptoms to 4 short scannable metric chips (2–5 words each).",
    "- Keep openingLine spoken and urgent-but-calm (max 2 sentences, ending with a question).",
    "- Write in the same language as the requested topic (keeping technical terms in English).",
    "Exact JSON schema:",
    JSON.stringify({
      title: "Short realistic incident title (4-6 words)",
      role: "On-Call role (e.g., Backend On-Call)",
      severity: "SEV-1",
      alertTime: "02:37 AM",
      summary: "1-2 sentence alert summary with concrete numbers.",
      openingLine: "Opening incident prompt ending with a question.",
      initialSymptoms: ["symptom 1", "symptom 2", "symptom 3", "symptom 4"],
      clues: [
        {
          id: "clue-1",
          source: "Deploy",
          label: "Short label",
          detail: "Realistic technical finding.",
          isRootCause: false,
        },
        {
          id: "clue-2",
          source: "Metrics",
          label: "Short label",
          detail: "Realistic technical finding.",
          isRootCause: false,
        },
        {
          id: "clue-3",
          source: "Logs",
          label: "Short label",
          detail: "Realistic technical finding.",
          isRootCause: true,
        },
        {
          id: "clue-4",
          source: "Database",
          label: "Short label",
          detail: "Realistic technical finding.",
          isRootCause: false,
        },
      ],
      rootCause: "1 concise sentence explaining the real root cause.",
      expectedChecks: [
        "Expected check 1",
        "Expected check 2",
        "Expected check 3",
        "Expected check 4",
      ],
      resolutionSummary: "Immediate mitigation plus long-term fix in 1-2 sentences.",
    }),
  ].join("\n");
}