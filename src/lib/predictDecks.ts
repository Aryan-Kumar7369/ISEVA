import type { PredictDeck, PredictDifficulty } from "@/types/iseva";

export const BUILT_IN_PREDICT_DECKS: PredictDeck[] = [
  {
    id: "token-bucket-rate-limiter",
    title: "Token Bucket Under Traffic Bursts",
    category: "System Design",
    difficulty: "Core",
    summary:
      "Trace how a token bucket handles sudden spikes, protects downstream APIs, and refills smoothly without dropping valid users.",
    visualMode: "diagram",
    nodes: [
      { id: "client", label: "Client", sublabel: "Burst of 12 reqs", x: 74, y: 92 },
      { id: "gateway", label: "API Gateway", sublabel: "Limiter check", x: 236, y: 92 },
      { id: "redis", label: "Token Bucket", sublabel: "Cap 10 · 2/sec", x: 398, y: 92 },
      { id: "app", label: "App Service", sublabel: "Order API", x: 560, y: 92 },
      { id: "reject", label: "429 Rejected", sublabel: "Retry-After: 1s", x: 236, y: 190 },
    ],
    edges: [
      { from: "client", to: "gateway", label: "HTTPS" },
      { from: "gateway", to: "redis", label: "DEC 1" },
      { from: "redis", to: "app", label: "allow" },
      { from: "gateway", to: "reject", label: "empty", dashed: true },
    ],
    steps: [
      {
        id: "tb-step-1",
        title: "Full Bucket Meets a Burst",
        prompt:
          "The bucket holds 10 tokens and refills at 2 tokens/sec. A user suddenly fires 10 requests at once—what happens to those first 10?",
        hint: "Think about the difference between bucket capacity and refill rate.",
        revealAnswer:
          "All 10 requests pass immediately because capacity absorbs the burst.",
        revealDetail:
          "Token buckets allow short bursts up to the current token count while capping the sustained average rate to the refill speed.",
        keyTakeaway:
          "Capacity controls burst tolerance; refill rate controls steady throughput.",
        diagramState: {
          activeNodeIds: ["client", "gateway", "redis"],
          successNodeIds: ["app"],
          hiddenNodeIds: ["reject"],
          activeEdgeKeys: ["client->gateway", "gateway->redis", "redis->app"],
          badgeText: "Tokens: 10 → 0",
        },
      },
      {
        id: "tb-step-2",
        title: "Requests 11 and 12 Arrive Instantly",
        prompt:
          "Before a single millisecond passes, requests 11 and 12 hit the gateway. What does the gateway return and does the App Service see them?",
        hint: "The bucket is now at zero tokens.",
        revealAnswer:
          "The gateway immediately rejects them with HTTP 429 and shields the App Service.",
        revealDetail:
          "Rejecting at the edge avoids wasting database connections, CPU, or thread pool slots on excess traffic.",
        keyTakeaway:
          "Edge rejection keeps downstream latency flat during floods.",
        diagramState: {
          activeNodeIds: ["client", "gateway"],
          dangerNodeIds: ["reject"],
          activeEdgeKeys: ["client->gateway"],
          dangerEdgeKeys: ["gateway->reject"],
          badgeText: "Tokens: 0 · Shedding burst",
        },
      },
      {
        id: "tb-step-3",
        title: "One Second Later",
        prompt:
          "Traffic pauses for 1 full second, then 3 requests arrive together. How many succeed right away?",
        hint: "Refill rate is 2 tokens per second—not a full reset to 10.",
        revealAnswer:
          "Exactly 2 succeed right away, and the 3rd gets HTTP 429.",
        revealDetail:
          "Tokens drip back continuously at 2/sec (often computed lazily from elapsed time rather than a background timer).",
        keyTakeaway:
          "Lazy timestamp math avoids running a cron loop for every user bucket.",
        diagramState: {
          activeNodeIds: ["client", "gateway", "redis"],
          successNodeIds: ["app"],
          dangerNodeIds: ["reject"],
          activeEdgeKeys: ["client->gateway", "gateway->redis", "redis->app"],
          dangerEdgeKeys: ["gateway->reject"],
          badgeText: "Tokens: +2 refilled → 2 allow, 1 drop",
        },
      },
      {
        id: "tb-step-4",
        title: "Two API Gateways Sharing Traffic",
        prompt:
          "You scale to two gateway instances, each keeping its own in-memory bucket. What breaks for a single user behind a round-robin load balancer?",
        hint: "Each instance only sees half of the user's requests.",
        revealAnswer:
          "The user effectively gets double the quota (20 burst, 4/sec).",
        revealDetail:
          "Move the counter into shared atomic storage (like a Lua script in Redis) so read-check-decrement runs as one indivisible step.",
        keyTakeaway:
          "Distributed rate limits require shared atomic state, not local memory.",
        codeLanguage: "lua",
        codeSnippet:
          "-- Atomic Redis check & decrement\nlocal tokens = math.min(cap, stored + elapsed * rate)\nif tokens >= 1 then\n  redis.call('HSET', key, 'tokens', tokens - 1)\n  return 1 -- allow\nend\nreturn 0 -- 429",
        codeHighlightLines: [3, 4],
        diagramState: {
          activeNodeIds: ["gateway", "redis"],
          successNodeIds: ["app"],
          hiddenNodeIds: ["reject"],
          activeEdgeKeys: ["gateway->redis", "redis->app"],
          badgeText: "Shared atomic counter",
        },
      },
    ],
  },
  {
    id: "cache-aside-stale-race",
    title: "Cache-Aside Stale Write Race",
    category: "Caching",
    difficulty: "Senior",
    summary:
      "See how an innocent concurrent read and write can poison your cache with old data for hours—and how to prevent it cleanly.",
    visualMode: "diagram",
    nodes: [
      { id: "reader", label: "Reader A", sublabel: "GET /product/42", x: 74, y: 92 },
      { id: "api", label: "API Server", sublabel: "Cache-aside", x: 236, y: 92 },
      { id: "cache", label: "Redis Cache", sublabel: "TTL: 1 hour", x: 398, y: 92 },
      { id: "db", label: "PostgreSQL", sublabel: "Price: ₹999", x: 560, y: 92 },
      { id: "writer", label: "Writer B", sublabel: "Price → ₹799", x: 398, y: 190 },
    ],
    edges: [
      { from: "reader", to: "api", label: "read" },
      { from: "api", to: "cache", label: "GET / SET" },
      { from: "api", to: "db", label: "fallback" },
      { from: "writer", to: "db", label: "UPDATE" },
      { from: "writer", to: "cache", label: "DEL", dashed: true },
    ],
    steps: [
      {
        id: "ca-step-1",
        title: "Reader A Hits a Cache Miss",
        prompt:
          "Product 42 is not in Redis. Reader A queries PostgreSQL and reads the old price ₹999, then stalls briefly before writing to Redis. What is safe so far?",
        hint: "Nothing has been updated yet, only read.",
        revealAnswer:
          "Everything is consistent so far—Redis is empty and DB holds ₹999.",
        revealDetail:
          "The vulnerability opens only because Reader A is paused with a stale snapshot in memory waiting to populate Redis.",
        keyTakeaway:
          "A slow read holding an uncommitted snapshot can overwrite newer updates.",
        diagramState: {
          activeNodeIds: ["reader", "api", "db"],
          hiddenNodeIds: ["writer"],
          activeEdgeKeys: ["reader->api", "api->cache", "api->db"],
          badgeText: "Reader A holds ₹999",
        },
      },
      {
        id: "ca-step-2",
        title: "Writer B Updates Price & Deletes Cache",
        prompt:
          "While Reader A is stalled, Writer B updates PostgreSQL to ₹799 and deletes the Redis key. What is inside Redis right now?",
        hint: "The key was already missing when DEL ran.",
        revealAnswer:
          "Redis is still empty (DEL was a no-op), while PostgreSQL now holds ₹799.",
        revealDetail:
          "Deleting on write is usually safer than updating Redis directly—unless a delayed reader wakes up next.",
        keyTakeaway:
          "Cache invalidation only clears what exists at that exact instant.",
        diagramState: {
          activeNodeIds: ["writer", "db"],
          successNodeIds: ["db"],
          activeEdgeKeys: ["writer->db"],
          dangerEdgeKeys: ["writer->cache"],
          badgeText: "DB: ₹799 · Redis: empty",
        },
      },
      {
        id: "ca-step-3",
        title: "Reader A Wakes Up",
        prompt:
          "Now Reader A resumes and executes SET product:42 = ₹999 with a 1-hour TTL. What happens to every buyer for the next hour?",
        hint: "Compare what sits in Redis vs. PostgreSQL.",
        revealAnswer:
          "Every buyer sees the stale ₹999 price for a full hour even though the DB has ₹799.",
        revealDetail:
          "Even though Writer B correctly invalidated the cache, Reader A's delayed write repopulated the old value after the delete.",
        keyTakeaway:
          "Reads populating a cache can race with writes deleting it.",
        diagramState: {
          activeNodeIds: ["reader", "api"],
          dangerNodeIds: ["cache"],
          successNodeIds: ["db"],
          dangerEdgeKeys: ["api->cache"],
          badgeText: "CONFLICT: DB ₹799 · Redis ₹999",
        },
      },
      {
        id: "ca-step-4",
        title: "Fix Without Slowing Down Reads",
        prompt:
          "What two lightweight guardrails prevent a stale value from sticking around for an hour?",
        hint: "Think about expiration bounds and version checks.",
        revealAnswer:
          "Keep a short TTL safety net plus compare a monotonic version (or write-through/lease) before filling Redis.",
        revealDetail:
          "A short TTL bounds blast radius, while a versioned Lua SET or lease token ensures an older read never overwrites a newer invalidation.",
        keyTakeaway:
          "Short TTLs limit damage; versions or leases eliminate the race.",
        diagramState: {
          successNodeIds: ["cache", "db"],
          activeNodeIds: ["api"],
          activeEdgeKeys: ["api->cache", "writer->db"],
          badgeText: "Versioned cache guard active",
        },
      },
    ],
  },
  {
    id: "postgres-composite-index",
    title: "Composite Index Column Order",
    category: "Databases",
    difficulty: "Core",
    summary:
      "Predict when PostgreSQL uses your B-Tree index, when it silently falls back to a full table scan, and why column order decides everything.",
    visualMode: "code",
    steps: [
      {
        id: "idx-step-1",
        title: "Filtering on the Leading Column",
        prompt:
          "Given the index below on 10M rows, will PostgreSQL use an Index Scan for this query?",
        hint: "Think of a phone book sorted first by last name, then first name.",
        revealAnswer:
          "Yes — it jumps straight to user_id = 42 and scans the pre-sorted dates.",
        revealDetail:
          "B-Tree composite indexes store keys sorted left-to-right. Filtering by the leftmost column narrows the search tree in O(log n).",
        keyTakeaway:
          "Always place your equality filter column ahead of range columns.",
        codeLanguage: "sql",
        codeSnippet:
          "CREATE INDEX idx_orders_user_date\n  ON orders (user_id, created_at);\n\nSELECT id, total\nFROM orders\nWHERE user_id = 42\n  AND created_at >= '2026-12-01';",
        codeHighlightLines: [2, 6, 7],
      },
      {
        id: "idx-step-2",
        title: "Skipping the First Column",
        prompt:
          "Now a dashboard runs this query without user_id. What scan plan does PostgreSQL likely pick on 10M rows?",
        hint: "Entries for December 1 are scattered under every single user_id.",
        revealAnswer:
          "A Sequential Scan (full table read) instead of using idx_orders_user_date efficiently.",
        revealDetail:
          "Because created_at is only sorted inside each user_id group, the planner cannot jump directly to all December 1 rows across users.",
        keyTakeaway:
          "Indexes don't help much when you skip the leftmost prefix column.",
        codeLanguage: "sql",
        codeSnippet:
          "-- Index is (user_id, created_at)\n\nSELECT COUNT(*)\nFROM orders\nWHERE created_at >= '2026-12-01';",
        codeHighlightLines: [5],
      },
      {
        id: "idx-step-3",
        title: "Reversing the Column Order",
        prompt:
          "Suppose you flip the index to (created_at, user_id) and run the user_id = 42 + date range query again. What changes?",
        hint: "A range scan stops exact lookups on subsequent columns.",
        revealAnswer:
          "It scans every order since December 1 across all users, then filters out other user_ids.",
        revealDetail:
          "The range predicate (>=) breaks direct jumping on the second column, so PostgreSQL wastes I/O reading unrelated users' rows.",
        keyTakeaway:
          "Rule of thumb: Equality columns first, range columns last.",
        codeLanguage: "sql",
        codeSnippet:
          "CREATE INDEX idx_bad_order\n  ON orders (created_at, user_id);\n\nSELECT id, total\nFROM orders\nWHERE created_at >= '2026-12-01'\n  AND user_id = 42;",
        codeHighlightLines: [2, 6],
      },
      {
        id: "idx-step-4",
        title: "Avoiding Extra Heap Lookups",
        prompt:
          "If this query runs 500 times/sec and only reads id and total, how do you turn it into an Index-Only Scan?",
        hint: "Store the extra read columns without making them part of the sort key.",
        revealAnswer:
          "Use INCLUDE (id, total) on the index so PostgreSQL reads everything straight from the index leaf pages.",
        revealDetail:
          "Covering indexes avoid hopping back to the main table heap when visibility map pages are clean, slashing disk reads.",
        keyTakeaway:
          "INCLUDE adds payload columns without bloating B-Tree sort order.",
        codeLanguage: "sql",
        codeSnippet:
          "CREATE INDEX idx_orders_covering\n  ON orders (user_id, created_at)\n  INCLUDE (id, total);\n\n-- Now serves SELECT id, total without heap trips",
        codeHighlightLines: [3],
      },
    ],
  },
  {
    id: "webhook-idempotency-race",
    title: "Spot the Double-Charge Race",
    category: "Backend Reliability",
    difficulty: "Staff",
    summary:
      "Walk through a real payment webhook handler line by line to spot why two retries debit the customer twice—and lock it down atomically.",
    visualMode: "code",
    steps: [
      {
        id: "wh-step-1",
        title: "Two Identical Webhooks Arrive Together",
        prompt:
          "The payment gateway retries event evt_901 and both HTTP requests hit two servers at the exact same millisecond. What do both SELECT queries return?",
        hint: "Neither request has reached INSERT yet.",
        revealAnswer:
          "Both SELECT queries return null ('not processed yet').",
        revealDetail:
          "Checking existence in application code before inserting creates a classic check-then-act race condition across concurrent workers.",
        keyTakeaway:
          "Application-level SELECT-before-INSERT is never safe under concurrency.",
        codeLanguage: "ts",
        codeSnippet:
          "async function handleWebhook(event: PaymentEvent) {\n  const seen = await db.query(\n    'SELECT 1 FROM webhook_events WHERE id = $1', [event.id]\n  );\n  if (seen.rowCount) return 200;\n\n  await debitLedger(event.userId, event.amount);\n  await db.query(\n    'INSERT INTO webhook_events (id) VALUES ($1)', [event.id]\n  );\n}",
        codeHighlightLines: [2, 3, 5],
      },
      {
        id: "wh-step-2",
        title: "Debiting Before Recording the Event",
        prompt:
          "Suppose the server crashes right after debitLedger() completes, before the INSERT runs. What happens when the gateway retries?",
        hint: "Did webhook_events ever record evt_901?",
        revealAnswer:
          "The customer is charged a second time on retry because no record exists yet.",
        revealDetail:
          "Without wrapping the event claim and ledger update in the same database transaction, partial failures leave money moved without a trace.",
        keyTakeaway:
          "External retries must see one all-or-nothing transaction boundary.",
        codeLanguage: "ts",
        codeSnippet:
          "  await debitLedger(event.userId, event.amount); // succeeds\n  // 💥 process crashes or network drops here\n  await db.query(\n    'INSERT INTO webhook_events (id) VALUES ($1)', [event.id]\n  ); // never runs",
        codeHighlightLines: [1, 2],
      },
      {
        id: "wh-step-3",
        title: "Atomic Claim Inside One Transaction",
        prompt:
          "Two workers execute this transaction simultaneously with a UNIQUE constraint on id. What happens to the second worker?",
        hint: "ON CONFLICT DO NOTHING returns zero rows for the loser.",
        revealAnswer:
          "Only one worker inserts the row and debits; the loser gets 0 rows and returns 200 cleanly.",
        revealDetail:
          "PostgreSQL serializes conflicting UNIQUE inserts atomically, turning the database constraint into your single source of truth.",
        keyTakeaway:
          "Let a UNIQUE constraint claim the event atomically inside the transaction.",
        codeLanguage: "sql",
        codeSnippet:
          "BEGIN;\nINSERT INTO webhook_events (id)\nVALUES ($1)\nON CONFLICT (id) DO NOTHING\nRETURNING id;\n-- Only run UPDATE ledger if 1 row was returned\nCOMMIT;",
        codeHighlightLines: [2, 4, 5],
      },
      {
        id: "wh-step-4",
        title: "Keep Response Time Fast",
        prompt:
          "Your handler also generates a PDF invoice and sends email before returning 200 OK. What happens if the email API hangs for 12 seconds?",
        hint: "Payment gateways treat slow responses as failures and retry.",
        revealAnswer:
          "The gateway times out and retries repeatedly—even though the ledger already succeeded.",
        revealDetail:
          "Persist an outbox row inside the same transaction, return 200 OK immediately, and let a background worker generate the PDF and email.",
        keyTakeaway:
          "Acknowledge fast; push slow side effects onto a background worker.",
        codeLanguage: "sql",
        codeSnippet:
          "BEGIN;\n  -- 1. Claim webhook_events(id)\n  -- 2. Debit ledger\n  -- 3. INSERT INTO outbox (event_id, kind) VALUES ($1, 'email');\nCOMMIT;\n-- Return HTTP 200 immediately (< 50ms)",
        codeHighlightLines: [4, 6],
      },
    ],
  },
];

export function buildPredictDeckPrompt(
  topic: string,
  difficulty: PredictDifficulty
): string {
  return [
    "You are designing a concise, high-signal Predict-Before-Reveal engineering walkthrough.",
    `Topic: ${topic}`,
    `Difficulty: ${difficulty}`,
    "Rules:",
    "- Respond with ONLY a valid raw JSON object (no markdown fences, no commentary).",
    "- Produce EXACTLY 4 progressive steps that move from core mechanism to subtle failure mode or fix.",
    "- Each step asks a crisp 'What happens next?' question BEFORE revealing the answer.",
    "- Keep codeSnippet short (3 to 8 lines max) and accurate, with 1-indexed codeHighlightLines.",
    "- Keep prompt, revealAnswer, revealDetail, and keyTakeaway plain and spoken-friendly (no markdown inside values).",
    "- Write in the same language as the requested topic while keeping engineering terms in English.",
    "Exact JSON schema:",
    JSON.stringify({
      title: "Concise walkthrough title (3-6 words)",
      category: "Domain label (e.g., Auth, Concurrency, Databases)",
      summary: "1 short sentence explaining what this walkthrough tests.",
      steps: [
        {
          title: "Step title",
          prompt: "Short 'What happens next?' question ending with ?",
          hint: "Optional short 1-sentence nudge.",
          revealAnswer: "Direct crisp answer (1 sentence).",
          revealDetail: "Concise explanation of why (1-2 sentences).",
          keyTakeaway: "One memorable rule-of-thumb sentence.",
          codeLanguage: "ts",
          codeSnippet: "3 to 8 lines of realistic code or SQL",
          codeHighlightLines: [1, 2],
        },
      ],
    }),
  ].join("\n");
}