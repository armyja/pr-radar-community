const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm");
const src = fs.readFileSync("plugin/main.js", "utf8");
const head = "a".repeat(40),
  base = "b".repeat(40);
const time = Date.now();
function fixture(step = 1, held = true, changes = {}) {
  const date = new Date(time + step * 1000).toISOString();
  const pageInfo = { hasNextPage: false };
  const list = (...nodes) => ({ nodes, pageInfo });
  return {
    state: "OPEN",
    title: "test fixture",
    number: 7,
    author: { login: "x" },
    headRefOid: head,
    baseRefOid: base,
    mergeable: "MERGEABLE",
    updatedAt: date,
    labels: list(...(held ? [{ name: "awaiting-discussion" }] : [])),
    timelineItems: list({
      createdAt: date,
      id: "edge" + step,
      __typename: held ? "LabeledEvent" : "UnlabeledEvent",
      label: { name: "awaiting-discussion" },
    }),
    reviewThreads: list(),
    latestOpinionatedReviews: list(),
    commits: list({
      commit: {
        oid: head,
        checkSuites: list(),
        statusCheckRollup: { state: "SUCCESS", contexts: list() },
      },
    }),
    ...changes,
  };
}
function rig() {
  const r = {
    clock: time,
    pr: fixture(),
    kv: {},
    sent: [],
    decisions: [],
    badges: [],
    events: [],
    working: 0,
    remaining: 65,
    files: [],
    dupes: [],
    viewer: "u1",
    mode: "native",
    calls: [],
  };
  const route = {
    source_kind: "local",
    provider_device_id: "local",
    provider_id: "sub",
    model: "model",
    harness: "codex",
  };
  const host = async (service, name, args) => {
    r.calls.push(name);
    const w = {
      usedPercent: 100 - r.remaining,
      updatedAt: r.clock - (r.age || 0),
      resetsAt: r.clock + 3600000,
    };
    const table = {
      manage_session_prs: {
        session_id: "original",
        has_more: false,
        associations: Array(r.multi ? 2 : 1).fill({
          removedAt: null,
          owner: "makecindy",
          repo: "cindy",
          prNumber: 7,
        }),
      },
      get_subscription_usage: {
        scope: "local",
        accounts: [
          {
            providerId: "sub",
            status: "connected",
            usageStatus: "available",
            updatedAt: r.clock,
            windows: [{ ...w, resetsAt: w.resetsAt / 1000 }],
          },
        ],
      },
      get_session_quota: {
        source: "local",
        status: "available",
        updatedAt: r.clock,
        windows: [w],
      },
      list_tasks: {
        tasks: [
          {
            id: "original",
            section: r.section || "inbox",
            kind: "task",
            following: r.following,
            lastActivityAt: new Date(r.activity || time).toISOString(),
          },
        ],
        counts: { working: r.working },
        totalMatching: r.working,
        hasMore: false,
      },
      find_pr_sessions: {
        sessions: r.detach
          ? []
          : [{ session_id: "original", title: "Fixture", status: "active" }],
      },
      get_task_digest: {
        session_id: "original",
        phase: "finished",
        queued_count: 0,
        current_route: route,
        runtime_generation: r.gen || 2,
      },
      inspect: {
        connected: true,
        topology: "local",
        accessKind: "subscription",
        billingMode: r.billing || "subscription",
        providerId: "sub",
      },
    };
    if (name === "send_to_session") {
      assert.equal(args.target_session_id, "original");
      assert.ok(r.kv.radar.items[7].consumed);
      r.sent.push(args);
      if (r.lost) throw Error("LOST");
    } else assert.ok(table[name], name);
    return {
      content: [{ text: JSON.stringify({ ok: true, ...table[name] }) }],
    };
  };
  function boot() {
    const cindy = {
      request: async () => ({ context: { locale: "en" } }),
      host: { call: host },
      confirm: async () => ({ ok: true, confirmed: true }),
      onHostMessage: (f) => (r.listener = f),
      send: async (m) => {
        if (m.kind === "list_models")
          return {
            ok: true,
            models: [
              {
                source: "own",
                subscription: true,
                model: "native",
                providerId: "sub",
                execution_mode: r.mode,
              },
            ],
          };
        if (m.kind === "decisions") {
          r.decisions.push(m);
          return { ok: true, answers: { triage: "repro" } };
        }
        if (m.type === "badge") r.badges.push(m);
        else r.events.push(m);
        return { ok: true };
      },
      fetch: async ({ url, body }) => {
        assert.ok(url.startsWith("https://api.github.com/"));
        const query = body && JSON.parse(body).query;
        if (query) assert.ok(query.startsWith("query {"));
        if (!body && url.includes("/commits/")) {
          r.downloads = (r.downloads || 0) + 1;
          return {
            ok: true,
            status: 200,
            body: JSON.stringify({
              sha: head,
              parents: [{ sha: base }],
              files: r.files,
            }),
          };
        }
        const data = {
          viewer: { id: r.viewer, login: "x" },
          repository: {
            defaultBranchRef: {
              name: "main",
              target: { history: { nodes: r.history || [] } },
            },
            p7: query?.includes("latestOpinionatedReviews")
              ? r.pr
              : { ...r.pr, commits: null },
          },
          search: { nodes: r.dupes.map((number) => ({ number })) },
        };
        return {
          ok: true,
          status: 200,
          body: JSON.stringify(body ? { data } : r.files),
        };
      },
    };
    const ctx = vm.createContext({
      cindy,
      setTimeout,
      clearTimeout,
      BroadcastChannel: class {},
      TextEncoder,
      Date: class extends Date {
        static now() {
          return r.clock;
        }
      },
      fetch: async (url, opt) => {
        assert.equal(url, "/kv");
        if (opt) {
          if (r.noWrite) return { ok: false };
          r.kv = JSON.parse(opt.body);
        }
        return { ok: true, json: async () => structuredClone(r.kv) };
      },
    });
    vm.runInContext(src, ctx, { timeout: 1500 });
    r.ctx = ctx;
  }
  boot();
  r.boot = boot;
  r.run = (op, params = {}) =>
    r.ctx.handle({ op, n: 7, revision: r.kv.radar?.revision || 0, ...params });
  r.poll = () => r.ctx.poll();
  r.item = () => r.kv.radar.items[7];
  r.advance = () => (r.clock += 16 * 60000);
  r.start = async () => {
    await r.run("watch");
    await r.run("bind", { id: "original" });
    await r.run("prefs", {
      limit: 3,
      reserve: 40,
      model: (await r.ctx.models())[0],
    });
  };
  return r;
}
test("cold start, hold, duplicate, out of order, release, restart and re-add", async () => {
  const r = rig();
  await r.start();
  await r.poll();
  assert.equal(r.sent.length, 0);
  await r.listener({
    type: "event",
    name: "will-model-request",
    hookId: "1",
    data: { sessionId: "original" },
  });
  assert.equal(r.events.at(-1).action, "block");
  r.boot();
  r.pr = fixture(2, false);
  await r.poll();
  assert.equal(r.sent.length, 1);
  assert.match(r.sent[0].message, /not approval/);
  r.boot();
  r.advance();
  await r.poll();
  r.pr = fixture();
  await r.poll();
  r.pr = fixture(2, false);
  await r.poll();
  assert.equal(r.sent.length, 1);
  r.pr = fixture(3);
  await r.poll();
  r.pr = fixture(4, false);
  await r.poll();
  assert.equal(r.sent.length, 2);
});
for (const reason of [
  "pause",
  "off",
  "MERGED",
  "CLOSED",
  "stale",
  "reserve",
  "busy",
  "detached",
  "account",
  "generation",
  "metered",
  "unknown",
  "failWrite",
  "partial",
  "rehold",
  "newHead",
]) {
  test("fail closed " + reason, async () => {
    const r = rig();
    await r.start();
    r.pr = fixture(2, false);
    switch (reason) {
      case "pause":
      case "off":
        await r.run(reason);
        break;
      case "CLOSED":
      case "MERGED":
        r.pr.state = reason;
        break;
      case "stale":
        r.age = 180000;
        break;
      case "reserve":
        r.remaining = 40;
        break;
      case "busy":
        r.working = 1;
        break;
      case "detached":
        r.detach = true;
        break;
      case "account":
        r.viewer = "other";
        break;
      case "generation":
        r.gen = 3;
        break;
      case "metered":
        r.billing = "metered";
        break;
      case "unknown":
        r.remaining = NaN;
        break;
      case "partial":
        r.pr.labels.pageInfo.hasNextPage = true;
        break;
      case "failWrite":
        r.noWrite = true;
        await assert.rejects(r.poll());
        assert.equal(r.sent.length, 0);
        return;
      case "rehold":
      case "newHead":
        r.working = 1;
        await r.poll();
        r.working = 0;
        r.pr =
          reason === "rehold"
            ? fixture(3)
            : fixture(3, false, { headRefOid: "ccc" });
        break;
    }
    await r.poll();
    assert.equal(r.sent.length + r.decisions.length, 0);
    if (["pause", "off", "MERGED", "CLOSED"].includes(reason)) {
      if (reason === "pause") await r.run("resume");
      r.pr = fixture(4, false);
      await r.poll();
      assert.equal(r.sent.length, 0);
    }
  });
}
test("lost wake receipt never retransmits", async () => {
  const r = rig();
  await r.start();
  r.pr = fixture(2, false);
  r.lost = true;
  await r.poll();
  r.boot();
  r.advance();
  await r.poll();
  assert.equal(r.sent.length, 1);
  assert.equal(r.item().delivery, "UNKNOWN");
});
test("current human opinions, threads, action required, conflict", () => {
  const r = rig(),
    p = r.pr;
  for (const [login, type, oid] of [
    ["x", "User", head],
    ["bot", "Bot", head],
    ["peer", "User", head],
    ["old", "User", base],
  ])
    p.latestOpinionatedReviews.nodes.push({
      author: { login, __typename: type },
      state: "APPROVED",
      commit: { oid },
    });
  p.reviewThreads.nodes.push(
    { id: "1", isResolved: true },
    { id: "2", isResolved: false },
    { id: "3", isOutdated: true },
  );
  p.commits.nodes[0].commit.checkSuites.nodes.push({
    databaseId: 2,
    conclusion: "ACTION_REQUIRED",
    workflowRun: { databaseId: 3, workflow: { name: "client-ci" } },
  });
  p.mergeable = "CONFLICTING";
  const x = r.ctx.readPR(p);
  assert.deepEqual(
    [x.approves, x.old, x.threads, x.outdated, x.ci.state, x.merge],
    [1, 1, 1, 1, "ACTION_REQUIRED", "CONFLICTING"],
  );
});
test("subscription and rolling limit boundaries", () => {
  const r = rig(),
    c = r.ctx,
    w = { usedPercent: 20, updatedAt: time, resetsAt: time + 90000 };
  assert.equal(c.remaining([w, { ...w, usedPercent: 91 }], 1), 9);
  for (const extra of [
    { usedPercent: null },
    { usedPercent: -1 },
    { updatedAt: time + 1 },
    { updatedAt: time - 180000 },
    { resetsAt: null },
    { resetsAt: time + 29000 },
  ])
    assert.throws(() => c.remaining([w, { ...w, ...extra }], 1));
  const cfg = {
    prefs: { auto: true, reserve: 40, limit: 1 },
    ledger: [{ key: "x", time: time - 86400000 + 1 }],
  };
  assert.throws(() => c.budget(cfg, "y"));
  r.clock++;
  c.budget(cfg, "y");
});
for (const scenario of [
  "native",
  "duplicate",
  "simulated",
  "paused",
  "exhausted",
  "manual",
]) {
  test("triage " + scenario, async () => {
    const r = rig();
    r.pr = fixture(1, false);
    r.files = [
      {
        filename: "apps/mobile/view.ts",
        patch: "+ readFileSync(file)",
        deletions: 0,
        additions: 1,
      },
    ];
    await r.start();
    if (scenario === "duplicate") r.dupes = [83];
    if (scenario === "simulated") r.mode = "llm_simulated";
    if (scenario === "paused") await r.run("pause");
    if (scenario === "exhausted") r.remaining = 0;
    if (scenario === "manual") await r.run("off");
    await r.poll();
    if (scenario === "manual") {
      assert.equal(r.decisions.length, 0);
      await r.run("manual", {
        key: r.item().finding.key,
        model: (await r.ctx.models())[0],
      });
    }
    r.boot();
    r.advance();
    await r.poll();
    assert.equal(
      r.decisions.length,
      ["native", "manual"].includes(scenario) ? 1 : 0,
    );
    assert.equal(r.sent.length, 0);
    if (scenario === "native") {
      const key = r.item().finding.key;
      assert.equal(r.item().finding.kind, "BLOCKING");
      await assert.rejects(r.run("brief"));
      await r.run("proof", {
        key,
        fields: ["open file", "long wait", "fast on base", "all devices"],
      });
      assert.match(await r.run("brief"), /regression test/);
      r.pr = fixture(2);
      await assert.rejects(r.run("brief"));
    }
  });
}
test("manifest and package boundary", () => {
  const m = JSON.parse(fs.readFileSync("plugin/ghost.json"));
  assert.equal(m.launch, "resident");
  assert.deepEqual(m.network.hosts, ["api.github.com"]);
  assert.ok(!m.node && !m.subscribe.defaultOn);
  assert.deepEqual(m.agent.hostTools, [
    "usage",
    "github",
    "history",
    "handoff",
  ]);
  assert.doesNotMatch(
    src,
    /mutation\s*\{|create_session|schedule_create|exec_command|set_session_runtime/,
  );
});

async function mainRig(watch = false) {
  const r = rig();
  if (watch) await r.start();
  r.history = [
    {
      oid: head,
      committedDate: new Date(time - 1000).toISOString(),
      parents: { nodes: [{ oid: base }] },
      associatedPullRequests: { pageInfo: { hasNextPage: false }, nodes: [] },
    },
  ];
  r.files = [
    {
      filename: "apps/desktop/src/preview.ts",
      status: "modified",
      patch:
        "@@ -18,2 +18,2 @@\n context\n-const bytes = await readFile(p)\n+const bytes = readFileSync(p)",
    },
  ];
  await r.run("prefs", {
    limit: 3,
    reserve: 40,
    model: (await r.ctx.models())[0],
    trunk: true,
  });
  return r;
}
for (const held of [false, true])
  test("independent mainline, held PR=" + held, async () => {
    const r = await mainRig(held);
    await r.poll();
    assert.equal(r.downloads, 1);
    assert.equal(r.decisions.length, 1);
    const lead = r.kv.radar.trunk.leads[0];
    assert.equal(lead.line, 19);
    assert.match(lead.before, /await readFile/);
    assert.match(lead.after, /readFileSync/);
    assert.equal(lead.proof, undefined);
    assert.equal(r.sent.length, 0);
    if (held) {
      assert.ok(r.item().held);
      assert.equal(r.item().finding, undefined);
    }
    await assert.rejects(r.run("trunkBrief", { key: lead.key }));
    const b = await r.run("proveTrunk", {
      key: lead.key,
      fields: [
        "five loads",
        "250ms latency",
        "40ms latency",
        "UI stall, no existing match",
      ],
    });
    assert.match(b, /regression case/);
    assert.match(b, /250ms/);
    assert.match(b, /40ms/);
    r.boot();
    r.advance();
    r.advance();
    await r.poll();
    assert.equal(r.decisions.length, 1);
    await r.run("stopTrunk");
    r.advance();
    r.advance();
    await r.poll();
    assert.equal(r.decisions.length, 1);
  });
for (const kind of [
  "empty",
  "held-source",
  "other-open-pr",
  "low",
  "expired",
  "busy",
  "manual-stop",
  "unknown",
  "disconnected",
  "duplicate",
  "disabled",
  "daily-cap",
  "pause-race",
])
  test("mainline boundary " + kind, async () => {
    const r = await mainRig(true);
    const refs = r.history[0].associatedPullRequests;
    if (kind === "held-source" || kind === "other-open-pr")
      refs.nodes.push({
        state: kind === "held-source" ? "MERGED" : "OPEN",
        number: 8,
        labels: {
          pageInfo: { hasNextPage: false },
          nodes:
            kind === "held-source" ? [{ name: "awaiting-discussion" }] : [],
        },
      });
    if (kind === "low") r.remaining = 39;
    if (kind === "expired") r.age = 180001;
    if (kind === "unknown") ((r.remaining = null), (r.remaining = NaN));
    if (kind === "busy") r.working = 1;
    if (kind === "manual-stop") await r.run("stopTrunk");
    if (kind === "disconnected") r.mode = "llm_simulated";
    if (kind === "disabled") await r.run("off");
    if (kind === "duplicate") r.dupes = [81];
    if (kind === "empty") r.history = [];
    if (kind === "daily-cap") {
      r.kv.radar.trunk = {
        seen: [],
        leads: [],
        runs: Array(6).fill(time - 2 * 3600000),
      };
    }
    if (kind === "pause-race")
      r.ctx.scoutGate = async () => {
        throw Error("STALE");
      };
    await r.poll();
    assert.equal(r.decisions.length + r.sent.length, 0);
    assert.equal(r.downloads || 0, kind === "duplicate" ? 1 : 0);
    if (kind === "duplicate")
      assert.equal(r.kv.radar.trunk.leads[0].dupes[0], 81);
  });
test("ordinary conversations not selected and no default interception", async () => {
  const r = rig();
  await r.start();
  await r.listener({
    type: "event",
    name: "will-model-request",
    hookId: "2",
    data: { sessionId: "unrelated", request: { input: "ordinary chat" } },
  });
  assert.equal(r.events.at(-1).action, "allow");
  assert.ok(!JSON.stringify(r.kv).includes("ordinary chat"));
});
for (const field of ["following", "multi", "section", "activity"])
  test("no competing wake " + field, async () => {
    const r = rig();
    await r.start();
    r.pr = fixture(2, false);
    r[field] =
      field === "activity"
        ? time + 5000
        : field === "section"
          ? "working"
          : true;
    await r.poll();
    assert.equal(r.sent.length, 0);
  });
test("concrete functional off-by-one lead at threshold", () => {
  const r = rig();
  const x = r.ctx.example([
    {
      filename: "packages/shared/limit.ts",
      status: "modified",
      patch:
        "@@ -1,1 +1,1 @@\n-if (size <= 10) return false\n+if (size < 10) return false",
    },
  ]);
  assert.equal(x.kind, "BOUNDARY");
  assert.equal(x.line, 1);
});
