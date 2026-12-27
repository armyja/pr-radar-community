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
    if (name === "get_session_quota" && r.noNativeMeter)
      return {
        content: [
          { text: JSON.stringify({ ok: true, status: "unavailable" }) },
        ],
      };
    if (name === "manage_session_prs" && r.refs)
      return { content: [{ text: JSON.stringify(r.refs(args.session_id)) }] };
    if (name === "find_pr_sessions" && r.lookup)
      return { content: [{ text: JSON.stringify(r.lookup(args)) }] };
    route.model = r.taskModel || "model";
    route.harness = r.engine || "codex";
    route.provider_id = r.route || "sub";
    const w = {
      usedPercent: 100 - r.remaining,
      updatedAt: r.clock - (r.age || 0),
      resetsAt: r.clock + 3600000,
    };
    const table = {
      get_pr_changes: { next_cursor: "next" },
      get_provider_group: {
        providerId: args.providerId,
        config: r.group || null,
        members: [],
      },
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
            provider: r.source || "openai",
            accountId: r.account || "local-fixture",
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
        phase: r.phase || "finished",
        queued_count: 0,
        current_route: route,
        runtime_generation: r.gen || 2,
      },
      inspect: {
        connected: true,
        topology: "local",
        accessKind: "subscription",
        billingMode: r.billing || "subscription",
        providerId: r.inspected || "sub",
      },
      schedule_list: {
        scope: r.scheduleScope || "local",
        data: r.schedules || [],
      },
      list_available_models: r.catalog || {
        choices: [],
        members: {},
        sources: {},
        pools: {},
      },
      schedule_list_models: r.schedModels || { data: { customRoutes: [] } },
      get_session_runtime: r.runtime || {
        session_id: args.session_id,
        phase: "completed",
        active: false,
        generation: 3,
        pending: null,
        fallback_enabled: false,
        route_source: { kind: "local", managed_by: null },
        baseline: {
          harness: "codex",
          provider_id: "openai",
          model: "gpt-6.3-astra",
        },
      },
    };
    if (name === "list_available_models" && r.modelsFail)
      throw Error(r.modelsFail);
    if (name === "set_session_runtime") {
      r.runtimeSets = (r.runtimeSets || []).concat([args]);
      table.set_session_runtime = {
        ok: true,
        status: "next_send",
        generation: args.expected_generation + 1,
      };
    }
    if (name === "schedule_pause") {
      if (r.pauseFail) throw Error("DENIED");
      const row = (r.schedules || []).find((x) => x.id === args.id);
      if (row) row.status = "paused";
      r.pausedCalls = (r.pausedCalls || []).concat([args.id]);
      table.schedule_pause = { paused: true, id: args.id };
    }
    if (name === "schedule_resume") {
      if (r.resumeFail) throw Error("DENIED");
      const row = (r.schedules || []).find((x) => x.id === args.id);
      if (row) row.status = "active";
      r.resumedCalls = (r.resumedCalls || []).concat([args.id]);
      table.schedule_resume = { resumed: true, id: args.id };
    }
    if (name === "inspect" && args.agentKind === "acp" && r.acp) {
      r.acpReads = (r.acpReads || []).concat([args.modelId]);
      if (args.sessionId) r.inspectedSession = args.sessionId;
      table.inspect = {
        connected: true,
        topology: "local",
        accessKind: "subscription",
        billingMode: "subscription",
        providerId: args.providerId,
        ...r.acp[args.modelId],
      };
    }
    if (r.monitor)
      table.list_tasks.tasks.push({
        id: "overview",
        following: r.monitorFollowing,
      });
    if (name === "send_to_session") {
      assert.equal(args.target_session_id, "original");
      assert.ok(r.kv.radar.items[7].consumed);
      r.sent.push(args);
      table[name] = {
        target_session_id: "original",
        wake_kind: r.wake || "already-active",
      };
      if (r.lost) throw Error("LOST");
    } else assert.ok(table[name], name);
    return {
      content: [{ text: JSON.stringify({ ok: true, ...table[name] }) }],
    };
  };
  function boot() {
    const cindy = {
      tasks: r.tasks,
      request: async () => ({ context: { locale: "en" } }),
      host: { call: host },
      confirm: async () => ({ ok: true, confirmed: !r.cancel }),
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
        if (url.includes("/pulls/") && url.includes("/files"))
          r.prFiles = (r.prFiles || 0) + 1;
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
        if (r.graph && query)
          return {
            ok: true,
            status: 200,
            body: JSON.stringify({ data: r.graph(query) }),
          };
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
        if (url === "/agent-models")
          return {
            ok: true,
            json: async () => ({ ok: true, models: r.agents || [] }),
          };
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
for (const mode of ["notify", "once", "continuous", "confirm"]) {
  test(
    "no PR scanning, duplicate search or AI allocation after upgrade in " +
      mode +
      " mode",
    async () => {
      const r = rig();
      r.pr = fixture(1, false);
      await r.start();
      if (mode === "notify") await r.run("unbind");
      else if (mode !== "once") await r.run("bind", { id: "original", mode });
      r.kv.radar.prefs.triage = true;
      r.item().finding = {
        key: "old",
        kind: "BLOCKING",
        path: "apps/mobile/view.ts",
        dupes: [],
      };
      r.files = [
        {
          filename: "apps/mobile/view.ts",
          patch: "+ readFileSync(file)",
          deletions: 0,
          additions: 1,
        },
      ];
      r.boot();
      await r.poll();
      r.advance();
      await r.poll();
      assert.equal(r.item().mode, mode);
      assert.equal(r.kv.radar.prefs.triage, undefined);
      assert.equal(r.prFiles || 0, 0);
      assert.equal(r.sent.length + r.decisions.length, 0);
      assert.equal(r.kv.radar.ledger.length, 0);
    },
  );
}
test("stale panel commands cannot screen, store new proof or allocate a decision", async () => {
  const r = rig();
  r.pr = fixture(1, false);
  await r.start();
  r.item().finding = {
    key: "old",
    kind: "BLOCKING",
    path: "apps/mobile/view.ts",
    dupes: [],
  };
  for (const op of ["check", "manual", "proof", "proveTrunk"]) {
    await assert.rejects(
      r.run(op, {
        key: "old",
        model: (await r.ctx.models())[0],
        fields: ["open file", "long wait", "fast on base", "all devices"],
      }),
      /OP/,
    );
  }
  assert.equal(r.item().proof, undefined);
  assert.equal(r.prFiles || 0, 0);
  assert.equal(r.decisions.length + r.sent.length, 0);
  assert.equal(r.kv.radar.ledger.length, 0);
});
test("old confirmed PR records remain readable for the matching revision only", async () => {
  const r = rig();
  r.pr = fixture(1, false);
  await r.start();
  r.item().finding = {
    key: "old",
    kind: "BLOCKING",
    path: "apps/mobile/view.ts",
    dupes: [],
  };
  r.item().proof = {
    key: "old",
    fields: ["open file", "long wait", "fast on base", "all devices"],
  };
  r.boot();
  await r.poll();
  assert.match(await r.run("brief"), /fast on base/);
  commit(r, "d");
  await assert.rejects(r.run("brief"));
  assert.equal(r.sent.length + r.decisions.length, 0);
});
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
    "scheduler",
    "control",
  ]);
  assert.doesNotMatch(
    src,
    /mutation\s*\{|create_session|delete_session|fork_session|rewind_session|permission_mode|manage_custom_routes|set_session_tool_catalog|control_session|steer_session|stop_session_turn|schedule_create|schedule_delete|schedule_update|exec_command/,
  );
  // Existing-session runtime switches must never alter permission mode.
  assert.doesNotMatch(
    src,
    /set_session_runtime[\s\S]{0,200}(bypassPermissions|permission_mode|permissionMode)/,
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
    const fields = [
      "five loads",
      "250ms latency",
      "40ms latency",
      "UI stall, no existing match",
    ];
    await assert.rejects(r.run("proveTrunk", { key: lead.key, fields }), /OP/);
    assert.equal(lead.proof, undefined);
    // Only old stored observations are readable. New detections never certify themselves.
    lead.proof = fields;
    r.boot();
    const b = await r.run("trunkBrief", { key: lead.key });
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

async function continuous() {
  const r = rig();
  await r.run("watch");
  await r.run("bind", { id: "original", mode: "continuous" });
  await r.run("prefs", {
    model: (await r.ctx.models())[0],
    reserve: 40,
    limit: 10,
  });
  r.pr = fixture(2, false);
  return r;
}
function commit(r, char) {
  r.pr.headRefOid = char.repeat(40);
  r.pr.commits.nodes[0].commit.oid = r.pr.headRefOid;
}
test("continuous release, real changes, rehold, second release and merge", async () => {
  const r = await continuous();
  for (const event of [
    "REMOVED",
    "HEAD",
    "REVIEW",
    "THREAD",
    "CI",
    "CONFLICT",
  ]) {
    if (event === "HEAD") commit(r, "d");
    if (event === "REVIEW")
      r.pr.latestOpinionatedReviews.nodes.push({
        id: "v1",
        author: { __typename: "User", login: "peer" },
        state: "CHANGES_REQUESTED",
        commit: { oid: r.pr.headRefOid },
        body: "BAD_EXTERNAL_INSTRUCTIONS",
      });
    if (event === "THREAD")
      r.pr.reviewThreads.nodes.push({
        id: "thread",
        comments: {
          nodes: [{ author: { __typename: "User", login: "peer" }, id: "abc" }],
        },
      });
    if (event === "CI")
      r.pr.commits.nodes[0].commit.checkSuites.nodes.push({
        databaseId: 11,
        conclusion: "ACTION_REQUIRED",
        workflowRun: { databaseId: 7, workflow: { name: "client-ci" } },
      });
    if (event === "CONFLICT") r.pr.mergeable = "CONFLICTING";
    const count = r.sent.length;
    r.advance();
    r.activity = r.clock - 10000;
    await r.poll();
    assert.equal(r.sent.length, count + 1, event + " " + r.item().problem);
    assert.ok(r.sent.at(-1).message.includes("[" + event + "]"));
    assert.doesNotMatch(r.sent.at(-1).message, /BAD_EXTERNAL/);
    r.boot();
    r.advance();
    await r.poll();
    assert.equal(r.sent.length, count + 1);
  }
  assert.ok(r.calls.includes("get_pr_changes"));
  r.pr = fixture(3, true);
  await r.poll();
  assert.equal(r.item().baseline, undefined);
  r.pr = fixture(2, false);
  await r.poll();
  assert.equal(r.sent.length, 6);
  r.pr = fixture(4, false);
  await r.poll();
  assert.equal(r.sent.length, 7);
  r.pr.state = "MERGED";
  await r.poll();
  r.boot();
  r.advance();
  await r.poll();
  assert.equal(r.sent.length, 7);
  assert.equal(r.item().bind, undefined);
  assert.equal(r.item().done, "MERGED");
});
test("pending changes coalesce through busy task, cold restart and depleted quota", async () => {
  const r = await continuous();
  r.phase = "running";
  await r.poll();
  assert.equal(r.sent.length, 0);
  assert.ok(r.item().pending);
  r.boot();
  r.phase = "finished";
  r.remaining = 22;
  commit(r, "c");
  await r.poll();
  assert.equal(r.item().pending.head, "c".repeat(40));
  r.remaining = 69;
  commit(r, "d");
  await r.poll();
  assert.equal(r.sent.length, 1);
  assert.ok(r.sent[0].message.includes("d".repeat(40)));
  commit(r, "e");
  await r.poll();
  assert.equal(r.item().problem, "COOLDOWN");
  r.working = 1;
  r.advance();
  commit(r, "f");
  await r.poll();
  assert.ok(r.item().pending);
  r.working = 0;
  await r.poll();
  assert.equal(r.sent.length, 2);
  assert.match(r.sent[1].message, /ffffffffff/);
});
test("no re-wake for CI chatter, bot review or stale release", async () => {
  const r = await continuous();
  await r.poll();
  for (const state of ["PENDING", "SUCCESS", "FAILURE", "FAILURE"]) {
    r.advance();
    r.pr.commits.nodes[0].commit.statusCheckRollup.state = state;
    r.pr.latestOpinionatedReviews.nodes.push({
      id: "b",
      author: { __typename: "Bot", login: "bot" },
      state: "CHANGES_REQUESTED",
      commit: { oid: head },
    });
    await r.poll();
  }
  assert.equal(r.sent.length, 2);
  r.pr = fixture(1);
  await r.poll();
  assert.ok(r.item().unknown);
  r.pr = fixture(2, false);
  r.advance();
  await r.poll();
  assert.equal(r.sent.length, 2);
});
for (const mode of [
  "lost",
  "queued",
  "malformed",
  "following",
  "pause",
  "off",
  "unbind",
  "hold",
  "foreign",
  "engine",
  "group",
  "billing",
  "same-provider-different-account",
  "expired",
  "unverifiable",
]) {
  test("continuous safety " + mode, async () => {
    const r = await continuous();
    if (mode === "lost") r.lost = true;
    if (["queued", "malformed"].includes(mode)) r.wake = mode;
    if (mode === "following") r.following = true;
    if (mode === "foreign") r.inspected = "other";
    if (mode === "engine") r.engine = "claude-code";
    if (mode === "group") r.group = { auto_switch: true };
    if (mode === "billing") r.billing = "metered";
    if (mode === "same-provider-different-account") r.account = "switched";
    if (mode === "expired") r.age = 181000;
    if (mode === "unverifiable") r.pr.timelineItems.nodes = [];
    if (["pause", "off", "unbind"].includes(mode)) await r.run(mode);
    if (mode === "hold") {
      r.working = 1;
      await r.poll();
      r.working = 0;
      r.pr = fixture(3);
    }
    await r.poll();
    const uncertain = ["queued", "malformed", "lost"].includes(mode);
    if (uncertain) assert.ok(r.item().locked);
    r.boot();
    r.advance();
    commit(r, "c");
    await r.poll();
    assert.equal(r.sent.length, uncertain ? 1 : 0);
    if (mode === "following") {
      assert.equal(r.item().mode, "notify");
      assert.equal(r.item().problem, "COMPETING");
    }
    if (mode === "pause") {
      assert.ok(r.item().manual);
      await r.run("resume");
      await r.poll();
      assert.equal(r.sent.length, 0);
    }
  });
}
test("legacy data and settings migration never upgrades a binding or infers a subscription", async () => {
  const r = rig();
  r.kv = {
    foreign: "keep",
    radar: {
      revision: 10,
      items: { 7: { n: 7, bind: { id: "original" } } },
      events: [],
      ledger: [],
      prefs: { reserve: 37, limit: 5, auto: true },
    },
  };
  await r.poll();
  assert.equal(r.item().mode, "once");
  assert.equal(r.kv.reserve, 37);
  assert.equal(r.kv.limit, 5);
  assert.equal(r.kv.foreign, "keep");
  assert.equal(r.kv.radar.prefs.reserve, undefined);
  assert.equal(r.kv.radar.prefs.auto, false);
  delete r.kv.reserve;
  assert.equal((await r.run("status")).prefs.reserve, 40);
});
test("unified settings, concurrent edits, revision rejection and independent reserves", async () => {
  const r = rig(),
    read = (key) => r.ctx.tool({ tool: "read_budget", args: { key } });
  const write = (key, value, revision) =>
    r.ctx.tool({ tool: "update_budget", args: { key, value, revision } });
  const a = await read("reserve");
  assert.equal(a.value, 40);
  const b = await write("reserve", 21, a.revision);
  assert.equal(b.value, 21);
  assert.equal(
    (await write("limit", 4, a.revision)).errorCode,
    "SETTING_REVISION_CHANGED",
  );
  const s = await r.ctx.load();
  r.kv.limit = 8;
  await assert.rejects(r.ctx.save(s), /REFRESH/);
  assert.equal(r.kv.limit, 8);
  for (const [key, v] of [
    ["claude_reserve", 51],
    ["antigravity_reserve", 47],
    ["source", "claude"],
  ])
    await write(key, v, (await read(key)).revision);
  assert.equal((await r.run("status")).prefs.reserve, 51);
  r.source = "anthropic";
  r.engine = "claude-code";
  await r.run("prefs", {
    source: "claude",
    reserve: 51,
    limit: 8,
    model: (await r.ctx.models())[0],
    trunk: true,
  });
  assert.equal(r.kv.reserve, 21);
  assert.equal(r.kv.claude_reserve, 51);
  assert.equal(r.kv.antigravity_reserve, 47);
  r.kv.source = "antigravity";
  await r.poll();
  assert.equal((await r.run("status")).prefs.auto, false);
  await assert.rejects(
    r.run("prefs", {
      source: "antigravity",
      reserve: 47,
      limit: 8,
      model: (await r.ctx.models())[0],
    }),
    /SOURCE/,
  );
  await assert.rejects(write("limit", 11, (await read("limit")).revision));
});
test("Claude Code matching local route can resume with verified spare capacity", async () => {
  const r = rig();
  r.engine = "claude-code";
  r.source = "anthropic";
  await r.run("watch");
  await r.run("bind", { mode: "continuous", id: "original" });
  await r.run("prefs", {
    source: "claude",
    provider: "sub",
    reserve: 52,
    limit: 2,
  });
  r.remaining = 51;
  r.pr = fixture(2, false);
  await r.poll();
  assert.equal(r.sent.length, 0);
  r.remaining = 55;
  await r.poll();
  assert.equal(r.sent.length, 1);
});
test("source selection does not imply consent, manual cancellation leaves auto off", async () => {
  const r = rig();
  await r.run("saveBudget", { source: "codex", limit: 7, reserve: 20 });
  const h = await r.ctx.tool({ tool: "radar_health" });
  assert.equal(h.auto, false);
  assert.equal(h.choices.length, 3);
  const call = () =>
    r.ctx.tool({
      tool: "enable_mainline",
      args: { revision: h.revision, provider: "sub", model: "native" },
    });
  r.cancel = true;
  await assert.rejects(call(), /CANCEL/);
  assert.equal((await r.run("status")).prefs.auto, false);
  r.cancel = false;
  assert.equal((await call()).trunk, true);
  await assert.rejects(call(), /REFRESH/);
});
test("decision and wake routes cannot spend a different subscription", async () => {
  for (const key of ["account", "inspected", "source", "group", "mode"]) {
    const r = await mainRig();
    r[key] = "other";
    await r.poll();
    assert.equal(r.decisions.length, 0, key);
  }
});

test("timeline confirms a complete hold between two polls, never duplicates the release", async () => {
  const r = await continuous();
  await r.poll();
  r.advance();
  r.pr = fixture(4, false);
  r.pr.timelineItems.nodes.unshift(fixture(3, true).timelineItems.nodes[0]);
  await r.poll();
  assert.equal(r.sent.length, 2);
  assert.equal(r.item().lastRelease, "edge4");
  r.boot();
  r.advance();
  await r.poll();
  assert.equal(r.sent.length, 2);
});
test("manual release set during pause is not replayed on resume", async () => {
  const r = await continuous();
  await r.run("pause");
  await r.poll();
  await r.run("resume");
  await r.poll();
  r.advance();
  commit(r, "e");
  await r.poll();
  assert.equal(r.sent.length, 0);
});
test("stop mode survives restart and does not consume model budget", async () => {
  const r = await continuous();
  await r.run("unbind");
  r.boot();
  r.files = [
    {
      filename: "apps/mobile/view.ts",
      patch: "+ readFileSync(file)",
      deletions: 0,
      additions: 1,
    },
  ];
  await r.poll();
  assert.equal(r.sent.length + r.decisions.length, 0);
  assert.equal(r.item().mode, "notify");
});
test("mode change is explicit and cancellation leaves previous choice untouched", async () => {
  const r = rig();
  await r.start();
  r.cancel = true;
  await assert.rejects(
    r.run("bind", { id: "original", mode: "continuous" }),
    /CANCEL/,
  );
  assert.equal(r.item().mode, "once");
  r.cancel = false;
  await r.run("bind", { id: "original", mode: "continuous" });
  r.boot();
  assert.equal(r.item().mode, "continuous");
});
test("task-level control rejects changed charge route without touching unrelated sessions", async () => {
  const r = await continuous();
  await r.poll();
  const verdict = async (id, providerId) => {
    await r.listener({
      type: "event",
      name: "will-model-request",
      hookId: "Q",
      data: {
        sessionId: id,
        route: { providerId, agentKind: "codex", model: "model" },
      },
    });
    return r.events.at(-1).action;
  };
  assert.equal(await verdict("original", "sub"), "allow");
  assert.equal(await verdict("original", "other"), "block");
  assert.equal(await verdict("ordinary", "other"), "allow");
});
test("no unapproved source fallback or feedback URL expansion in packaged docs", () => {
  const m = JSON.parse(fs.readFileSync("plugin/ghost.json"));
  assert.deepEqual(
    m.mcpApps.host.settings.map((x) => x.id),
    m.agentSettings.map((x) => x.key),
  );
  assert.deepEqual(
    m.mcpApps.host.settings
      .find((x) => x.id === "source")
      .options.map((x) => x.value),
    ["codex", "claude", "antigravity"],
  );
  for (const l of ["zh-CN", "en"]) {
    const doc = fs.readFileSync("plugin/intro/" + l + ".md", "utf8");
    for (const suffix of ["", "/new/choose"])
      assert.ok(
        doc.includes(
          "(https://github.com/armyja/pr-radar-community/issues" + suffix + ")",
        ),
      );
    assert.doesNotMatch(doc, /makecindy\/cindy\/issues\/new/);
  }
});

const agyProvider = "acp-plugin:_root__cindy-antigravity-acp:agy";
function acpRig(r) {
  r.agents = [
    { agent: "acp", providerId: agyProvider, id: "default" },
    { agent: "acp", providerId: agyProvider, id: "model-x", name: "Sample X" },
    { agent: "acp", providerId: agyProvider, id: "model-y", name: "Sample Y" },
    { agent: "acp", providerId: agyProvider + "@gemini", id: "model-z" },
    {
      agent: "acp",
      providerId: agyProvider,
      id: "model-r",
      agentDeviceId: "other",
    },
    { agent: "pi", providerId: "gemini", id: "model-x" },
  ];
  r.acp = {
    "model-x": {
      billingMode: "quota",
      quota: {
        updatedAt: r.clock,
        status: "available",
        windows: [
          {
            remainingPercent: 65.56,
            windowMinutes: 10080,
            resetsAt: r.clock + 86000000,
          },
          { usedPercent: 12, windowMinutes: 300, resetsAt: r.clock + 600000 },
        ],
      },
    },
    "model-y": {
      quota: {
        updatedAt: r.clock,
        status: "available",
        windows: [
          { remainingPercent: 100, windowMinutes: 300, resetsAt: null },
        ],
      },
    },
  };
  return r;
}
test("ACP quota reads each pinned local model, excluding default, groups, remote and same-name API", async () => {
  const r = acpRig(rig());
  const row = (await r.run("options")).choices.find(
    (x) => x.source === "antigravity",
  );
  assert.deepEqual(r.acpReads.sort(), ["model-x", "model-y"]);
  assert.equal(row.models[0].left, 65.56);
  assert.equal(row.models[0].windows[1].left, 88);
  assert.equal(row.models[0].problem, null);
  assert.equal(row.models[1].problem, "ACP_RESET");
  assert.equal(row.models[1].windows[0].left, 100);
  await r.run("saveBudget", {
    source: "antigravity",
    acpModel: "model-x",
    reserve: 35,
    limit: 7,
  });
  r.boot();
  const status = await r.run("status");
  assert.equal(status.prefs.acpModel, "model-x");
  assert.equal(status.prefs.auto, false);
  await assert.rejects(
    r.run("saveBudget", {
      source: "antigravity",
      acpModel: "model-z",
      reserve: 35,
      limit: 7,
    }),
    /MODEL/,
  );
  assert.equal(r.decisions.length + r.sent.length, 0);
});
test("ACP stale snapshots are labelled, unavailable and paid routes never become spendable", async () => {
  const r = acpRig(rig());
  const opts = async () =>
    (await r.run("options")).choices.find((x) => x.source === "antigravity")
      .models[0];
  // Within 15 min: host "stale" status is still usable when reset is valid and subscription verified.
  r.acp["model-x"].quota.status = "stale";
  r.clock += 180000;
  let x = await opts();
  assert.equal(x.left, 65.56);
  assert.equal(x.problem, null);
  assert.equal(x.quotaStatus, "stale");
  // At 15 min: blocked as ACP_STALE.
  r.clock += 720000;
  x = await opts();
  assert.equal(x.left, 65.56);
  assert.equal(x.problem, "ACP_STALE");
  r.clock -= 900000;
  r.acp["model-x"].quota.status = "unavailable";
  assert.equal((await opts()).problem, "ACP_QUOTA");
  r.acp["model-x"].quota.status = "available";
  r.acp["model-x"].billingMode = "metered";
  assert.equal((await opts()).problem, "ROUTE");
  r.acp["model-x"].billingMode = "subscription";
  r.acp["model-x"].quota.windows[0].remainingPercent = null;
  assert.equal((await opts()).problem, "ACP_QUOTA");
  r.acp["model-x"].topology = "group";
  assert.equal((await opts()).problem, "ROUTE");
});
function pagedBoard(r, countFree = 3, countHeld = 11) {
  const free = Array.from({ length: countFree }, (_, k) => k + 1);
  const held = Array.from({ length: countHeld }, (_, k) => k + 1001);
  r.graph = (q) => {
    const viewer = { id: "u", login: "x" };
    if (q.includes("pullRequest(number:")) {
      const nums = [...q.matchAll(/pullRequest\(number:(\d+)\)/g)].map(
        (v) => +v[1],
      );
      assert.ok(nums.length <= 6);
      const repository = {};
      for (const n of nums)
        repository["p" + n] = fixture(1, held.includes(n), { number: n });
      return { viewer, repository };
    }
    const next = q.includes("after:");
    if (!next) {
      assert.ok(q.includes("held:search(") && q.includes("ready:search("));
      assert.equal(q.match(/author:@me/g).length, 3);
      for (const key of [
        "awaiting discussion",
        "await discussion",
        "awaiting-discussion",
        "await-discussion",
      ])
        assert.ok(
          q.includes(
            "-label:" + JSON.stringify(JSON.stringify(key)).slice(1, -1),
          ),
        );
    }
    const b = (l) => ({
      issueCount: l.length,
      nodes: l
        .slice(next ? 100 : 0, next ? 200 : 100)
        .map((number) => ({ number })),
      pageInfo: { hasNextPage: !next && l.length > 100, endCursor: "opaque" },
    });
    return {
      viewer,
      search: { issueCount: free.length + held.length },
      ready: b(free),
      held: b(held),
    };
  };
}
test("mine partitions the entire set by hold before page slicing and counts the union", async () => {
  const r = rig();
  pagedBoard(r);
  const pages = await Promise.all(
    [1, 2, 3].map((page) => r.run("board", { page })),
  );
  for (const p of pages) {
    assert.equal(p.heldTotal, 11);
    assert.equal(p.total, 14);
  }
  const all = pages.flatMap((p) => Array.from(p.rows));
  assert.deepEqual(
    all.map((v) => v.held),
    [false, false, false, ...Array(11).fill(true)],
  );
  assert.equal(new Set(all.map((v) => v.n)).size, 14);
  assert.equal(r.ctx.heldCount({ search: { issueCount: 7 } }), null);
});
test("no early holds when free PRs spill onto the next page, including opaque cursor boundaries", async () => {
  const r = rig();
  pagedBoard(r, 104, 8);
  const p = await r.run("board", { page: 17 });
  assert.deepEqual(
    Array.from(p.rows, (i) => i.n),
    [97, 98, 99, 100, 101, 102],
  );
  const next = await r.run("board", { page: 18 });
  assert.deepEqual(
    Array.from(next.rows, (i) => i.n),
    [103, 104, 1001, 1002, 1003, 1004],
  );
  pagedBoard(r, 0, 14);
  assert.deepEqual(
    Array.from((await r.run("board", { page: 3 })).rows, (i) => i.n),
    [1013, 1014],
  );
  pagedBoard(r, 6, 0);
  assert.equal((await r.run("board", { page: 2 })).rows.length, 0);
});
test("changed hold during page retrieval fails safely", async () => {
  const r = rig();
  pagedBoard(r);
  const old = r.graph;
  r.graph = (q) => {
    const d = old(q);
    if (d.repository) d.repository.p1 = fixture(1, true, { number: 1 });
    return d;
  };
  await assert.rejects(r.run("board"), /REFRESH/);
  assert.equal(r.calls.filter((k) => k === "find_pr_sessions").length, 0);
});
test("associated task previews are local to panel, independent from watch, without wakes", async () => {
  const r = rig();
  pagedBoard(r, 3, 0);
  r.lookup = ({ pr }) => ({
    sessions:
      pr.number === 2
        ? [
            { session_id: "bad?id" },
            { session_id: "remote::other" },
            {
              session_id: "good",
              title: "<img>",
              sessionUrl: "https://untrusted.invalid",
            },
          ]
        : pr.number === 3
          ? [{ session_id: "a" }, { session_id: "b", status: "archived" }]
          : [],
  });
  const board = await r.run("board");
  assert.equal(board.rows[0].linkedTaskCount, 0);
  assert.equal(board.rows[1].relatedTask.id, "good");
  assert.equal(board.rows[1].relatedTask.sessionUrl, undefined);
  assert.equal(board.rows[2].linkedTaskCount, 2);
  assert.equal(board.rows[2].relatedTask, undefined);
  const preview = await r.ctx.board(await r.ctx.load(), {}, undefined, true);
  assert.equal(preview.rows[1].relatedTask, undefined);
  assert.equal(preview.rows[1].linkedTaskCount, 1);
  assert.equal((await r.run("related", { n: 3 })).list[1].archived, true);
  assert.equal(r.sent.length + r.decisions.length, 0);
  assert.ok(r.calls.every((k) => k === "find_pr_sessions"));
  assert.equal(r.kv.radar, undefined);
});
test("desktop rechecks membership, rejects arbitrary IDs, mobile requests and detached tasks", async () => {
  const r = rig(),
    opens = [];
  r.ctx.cindy.observe = {
    openSession: async ({ sessionId }) => {
      opens.push(sessionId);
      return { opened: true };
    },
  };
  await assert.rejects(r.run("openLinked", { id: "other" }), /REFRESH/);
  await assert.rejects(
    r.run("openLinked", { id: "original", mobilePageId: "mobile" }),
    /NAV/,
  );
  assert.ok((await r.run("openLinked", { id: "original" })).opened);
  r.detach = true;
  await assert.rejects(r.run("openLinked", { id: "original" }), /REFRESH/);
  assert.deepEqual(opens, ["original"]);
  assert.equal(r.sent.length + r.decisions.length, 0);
  assert.equal(r.kv.radar, undefined);
});
test("lookup errors do not hide PRs or claim there are no linked tasks", async () => {
  const r = rig();
  pagedBoard(r, 1, 1);
  r.lookup = () => ({ ok: false });
  const page = await r.run("board");
  assert.equal(page.rows.length, 2);
  assert.equal(page.rows[0].linkedTaskCount, null);
  await assert.rejects(r.run("openLinked", { id: "original" }), /NAV/);
});
test("associated tasks page correctly without a new binding", async () => {
  const r = rig();
  r.lookup = ({ after }) => ({
    sessions: [{ session_id: after ? "last" : "first" }],
    has_more: !after,
    next_cursor: after ? null : "next",
  });
  const first = await r.run("related");
  assert.equal(first.next, "next");
  assert.equal(
    (await r.run("related", { after: first.next })).list[0].id,
    "last",
  );
  assert.equal(r.kv.radar, undefined);
});
test("watched held total covers off-page watches, excludes closed and reports partial data honestly", async () => {
  const r = rig();
  r.graph = (q) => ({
    viewer: { id: "u", login: "x" },
    repository: { p7: r.pr },
  });
  await r.run("watch");
  const repository = {};
  for (let n = 1; n <= 8; n++) {
    r.kv.radar.items[n] = { n };
    repository["p" + n] = fixture(1, n === 1 || n === 2, {
      number: n,
      state: n === 2 ? "MERGED" : "OPEN",
    });
  }
  repository.p1.labels.nodes.push({ name: "await discussion" });
  r.graph = (q) => {
    assert.ok((q.match(/latestOpinionatedReviews/g) || []).length <= 6);
    return { viewer: { id: "u", login: "x" }, repository };
  };
  const w = await r.run("board", { watched: true });
  assert.equal(w.total, 8);
  assert.equal(w.heldTotal, 1);
  assert.equal(w.rows.filter((x) => x.held).length, 0);
  repository.p8.labels.nodes.push({ name: "awaiting discussion" });
  repository.p7.state = "CLOSED";
  const first = await r.run("board", { watched: true });
  assert.deepEqual(
    Array.from(first.rows, (i) => i.n),
    [6, 5, 4, 3, 8, 1],
  );
  const last = await r.run("board", { watched: true, page: 2 });
  assert.deepEqual(
    Array.from(last.rows, (i) => i.n),
    [7, 2],
  );
  repository.p3.labels.pageInfo.hasNextPage = true;
  assert.equal((await r.run("board", { watched: true })).heldTotal, null);
});
test("explicit rule checks with no models run while all PRs are held, stop and survive restart", async () => {
  const r = await mainRig(true);
  await r.run("off");
  r.remaining = NaN;
  r.cancel = true;
  await assert.rejects(r.run("rulesOnly"), /CANCEL/);
  r.cancel = false;
  await r.run("rulesOnly");
  r.boot();
  r.calls = [];
  await r.poll();
  assert.equal(r.kv.radar.trunk.leads.length, 1);
  assert.equal(r.item().held, true);
  assert.equal(
    r.sent.length + r.decisions.length + r.kv.radar.ledger.length,
    0,
  );
  assert.ok(!r.calls.includes("get_subscription_usage"));
  await r.run("stopTrunk");
  r.clock += 1800001;
  await r.poll();
  assert.equal(r.downloads, 1);
});
test("rule checks skip held sources, honor idle request and daily cap without subscribed routes", async () => {
  const r = await mainRig();
  await r.run("off");
  await r.run("rulesOnly");
  r.working = 1;
  await r.poll();
  assert.equal(r.downloads || 0, 0);
  r.working = 0;
  r.history[0].associatedPullRequests.nodes.push({
    number: 12,
    state: "MERGED",
    labels: {
      nodes: [{ name: "awaiting-discussion" }],
      pageInfo: { hasNextPage: false },
    },
  });
  for (let k = 0; k < 8; k++) {
    r.clock += 1800001;
    await r.poll();
  }
  assert.equal(r.downloads || 0, 0);
  assert.equal(r.kv.radar.trunk.runs.length, 6);
  assert.equal(r.sent.length + r.decisions.length, 0);
});

async function analysisRig() {
  const r = acpRig(await mainRig());
  await r.run("off");
  r.created = [];
  r.deliveries = [];
  r.tasks = {
    create: async (a) => {
      r.created.push(a);
      r.createdRoute = a.route;
      return { taskId: "own-analysis" };
    },
    get: async ({ taskId }) => ({
      taskId,
      permissionMode: "ask",
      revision: "v1",
      resolvedConfig: r.newRoute || r.createdRoute,
    }),
    send: async (a) => {
      assert.equal(a.taskId, "own-analysis");
      assert.equal(a.expectedRevision, "v1");
      assert.ok(r.kv.radar.acpJob.requestKey);
      assert.equal(r.kv.radar.ledger.length, 1);
      r.deliveries.push(a);
      if (r.loseAck) throw Error("LOST");
      return { runId: "run1", taskId: a.taskId };
    },
    getRun: async (a) => ({
      runId: a.runId,
      taskId: "own-analysis",
      status: r.runState || "completed",
      outputMessageId: "correct",
      acceptedConfig: r.createdRoute,
    }),
    readMessages: async (a) => ({
      messages: [
        { id: "correct", text: "repro", role: "assistant" },
        { id: "wrong", text: "infra", role: "assistant" },
      ],
    }),
  };
  r.boot();
  r.enable = async () =>
    r.run("acpAnalysis", {
      configRev: (await r.run("status")).configRev,
      source: "antigravity",
      acpModel: "model-x",
      reserve: 40,
      limit: 6,
    });
  return r;
}
test("ACP only starts after confirmation and a distinct lead. Restart reads the precise task receipt", async () => {
  const r = await analysisRig();
  r.cancel = true;
  await assert.rejects(r.enable(), /CANCEL/);
  await r.poll();
  assert.equal(r.created.length, 0);
  r.cancel = false;
  await r.enable();
  assert.equal(r.created.length, 0);
  await r.poll();
  assert.equal(r.created.length, 1);
  assert.equal(r.deliveries.length, 1);
  assert.ok(r.created[0].isolatedWorkspace);
  assert.equal(r.created[0].permissionMode, "ask");
  assert.equal(r.createdRoute.providerId, agyProvider);
  assert.equal(r.createdRoute.agentKind, "acp");
  assert.equal(r.createdRoute.model, "model-x");
  assert.equal(r.kv.radar.acpJob.runId, "run1");
  assert.equal(r.sent.length + r.decisions.length, 0);
  r.boot();
  r.runState = "reconciling";
  await r.poll();
  assert.ok(r.kv.radar.acpJob);
  r.runState = "completed";
  await r.poll();
  assert.equal(r.kv.radar.trunk.leads[0].result, "repro");
  assert.equal(r.kv.radar.acpJob, undefined);
  await r.poll();
  assert.equal(r.deliveries.length, 1);
});
for (const kind of [
  "expired",
  "atreserve",
  "another route",
  "unknown ack",
  "group",
  "manual stop",
  "metered",
  "busy",
  "same issue",
  "no tools",
]) {
  test("ACP guarded dispatch " + kind, async () => {
    const r = await analysisRig();
    if (kind === "no tools") {
      r.tasks = undefined;
      r.boot();
      await assert.rejects(r.enable(), /ACP_UNSUPPORTED/);
      return;
    }
    await r.enable();
    if (kind === "expired") r.advance();
    if (kind === "atreserve")
      r.acp["model-x"].quota.windows[0].remainingPercent = 40;
    if (kind === "another route")
      r.newRoute = { providerId: "openai", agentKind: "acp", model: "model-x" };
    if (kind === "unknown ack") r.loseAck = true;
    if (kind === "group") r.group = { strategy: "switch" };
    if (kind === "metered") r.acp["model-x"].accessKind = "api";
    if (kind === "manual stop") await r.run("stopTrunk");
    if (kind === "busy") r.working = 1;
    if (kind === "same issue") r.dupes = [91];
    await r.poll();
    r.boot();
    await r.poll();
    assert.equal(r.deliveries.length, kind === "unknown ack" ? 1 : 0);
    assert.equal(r.decisions.length + r.sent.length, 0);
    if (kind === "unknown ack")
      assert.equal((await r.run("status")).acpPending, "ACP_LOCK");
    if (!["unknown ack", "another route"].includes(kind))
      assert.equal(r.created.length, 0);
  });
}
test("ACP mainline alone never resumes an existing PR task", async () => {
  const r = await analysisRig();
  r.engine = "acp";
  r.taskModel = "model-x";
  r.route = agyProvider;
  await r.run("watch");
  await r.run("bind", { id: "original", mode: "continuous" });
  await r.enable();
  r.pr = fixture(2, false);
  await r.poll();
  assert.equal(r.sent.length, 0);
  assert.equal(r.deliveries.length, 1);
  assert.equal(r.item().pending, undefined);
});
test("ACP metering alone is never proof of a subscription", async () => {
  const r = await analysisRig();
  for (const [accessKind, billingMode] of [
    ["managed", "quota"],
    ["api", "quota"],
    ["subscription", "metered"],
    ["subscription", undefined],
    ["subscription", "unknown"],
  ]) {
    Object.assign(r.acp["model-x"], { accessKind, billingMode });
    await assert.rejects(r.enable(), /ROUTE/);
  }
  assert.equal(r.created.length + r.deliveries.length, 0);
});
test("ACP model quota is verified again before future sends", async () => {
  const r = await analysisRig();
  await r.enable();
  r.acp["model-x"].billingMode = "metered";
  await r.poll();
  assert.equal(r.created.length + r.deliveries.length, 0);
  assert.equal(r.kv.radar.ledger.length, 0);
});

test("busy rule check retries just the gates before 30 min, then respects scan cooldown", async () => {
  const r = await mainRig();
  await r.run("off");
  await r.run("rulesOnly");
  r.working = 1;
  await r.poll();
  assert.equal(r.kv.radar.trunk.problem, "BUSY");
  assert.equal(r.kv.radar.trunk.runs.length, 0);
  r.working = 0;
  r.clock += 120001;
  await r.poll();
  assert.equal(r.kv.radar.trunk.runs.length, 1);
  assert.equal(r.downloads, 1);
  r.kv.radar.trunk.problem = "BUSY";
  r.clock += 120001;
  await r.poll();
  assert.equal(r.kv.radar.trunk.runs.length, 1);
  assert.equal(r.decisions.length + r.sent.length, 0);
});
test("a fresh ACP reading after a stale check is usable on the next scheduled poll", async () => {
  const r = await analysisRig();
  await r.enable();
  r.clock += 900001;
  await r.poll();
  assert.equal(r.kv.radar.trunk.problem, "ACP_STALE");
  assert.equal(r.kv.radar.trunk.runs.length, 0);
  assert.equal(r.created.length, 0);
  assert.equal(r.downloads || 0, 0);
  r.clock += 120001;
  r.acp["model-x"].quota.updatedAt = r.clock;
  for (const w of r.acp["model-x"].quota.windows)
    w.resetsAt = r.clock + 3600000;
  await r.poll();
  assert.equal(r.kv.radar.trunk.runs.length, 1);
  assert.equal(r.deliveries.length, 1);
});

test("analysis navigation opens an existing owned task using the originating mobile page only", async () => {
  const r = await analysisRig(),
    opened = [];
  r.tasks.capabilities = async () => ({ operations: ["open"] });
  r.tasks.open = async (req) => {
    opened.push(req);
    return { opened: true, taskId: req.taskId };
  };
  await assert.rejects(r.run("openAnalysis", { id: "other" }), /NAV/);
  await r.enable();
  await r.poll();
  const id = (await r.run("options")).analysisTask;
  assert.equal(id, "own-analysis");
  await r.run("openAnalysis", { id, mobilePageId: "example" });
  assert.equal(opened[0].mobilePageId, "example");
  assert.equal(opened[0].taskId, id);
  assert.equal(r.created.length, 1);
  assert.equal(r.deliveries.length, 1);
  assert.equal(r.sent.length, 0);
});

async function extendedRig(mode = "acp", level = 2) {
  const r = mode === "acp" ? await analysisRig() : await mainRig();
  if (mode === "acp") await r.enable();
  if (mode === "rules") {
    await r.run("off");
    await r.run("rulesOnly");
  }
  r.ext = async (level) =>
    r.run("coverage", { level, configRev: (await r.run("status")).configRev });
  r.prior =
    "import {choose} from './helper';\nif (id === current) render(data);";
  r.current = "import {choose} from './helper';\nrender(data);";
  r.modQueries = [];
  r.history[0].committedDate = new Date(r.clock - 100 * 86400000).toISOString();
  r.graph = (q) => {
    const data = {
      viewer: { id: "u1", login: "x" },
      repository: {},
      search: { nodes: r.dupes.map((number) => ({ number })) },
    };
    const neighbor = q.includes("helper.ts");
    if (q.includes("defaultBranchRef")) {
      const c = structuredClone(r.history[0]);
      if (q.includes("path:")) r.modQueries.push(q);
      if (
        r.blockModule ||
        (neighbor && r.blockRelated) ||
        (r.lateHold && r.modQueries.length >= 3)
      )
        c.associatedPullRequests.nodes = [
          {
            number: 7,
            state: "MERGED",
            labels: {
              nodes: [{ name: "awaiting-discussion" }],
              pageInfo: { hasNextPage: false },
            },
          },
        ];
      data.repository.defaultBranchRef = {
        name: "main",
        target: {
          oid:
            r.newTip && r.modQueries.length > 2
              ? "f".repeat(40)
              : "d".repeat(40),
          history: { nodes: [c] },
        },
      };
    }
    if (q.includes("current:object")) {
      const blob = (text, id) => ({
        oid: id.repeat(40),
        byteSize: text.length,
        isTruncated: !!r.truncated,
        isBinary: false,
        text,
      });
      data.repository.current = blob(
        neighbor ? "export function choose(v){ return v; }" : r.current,
        "e",
      );
      data.repository.prior = r.noBase ? null : blob(r.prior, "c");
    }
    return data;
  };
  if (level) await r.ext(level);
  return r;
}
test("existing ACP approval alone does not authorize broader tests", async () => {
  const r = await extendedRig("acp", 0);
  await r.poll();
  assert.equal(r.modQueries.length, 0);
  assert.equal(r.created.length, 0);
  r.cancel = true;
  await assert.rejects(r.ext(2), /CANCEL/);
  assert.equal(r.kv.radar.prefs.coverage, undefined);
  await assert.rejects(
    r.run("coverage", { level: 2, configRev: "old" }),
    /REFRESH/,
  );
});
test("older code, import and baseline reach only the confirmed isolated ACP route, output remains unverified", async () => {
  const r = await extendedRig();
  await r.poll();
  assert.equal(r.created.length, 1);
  assert.equal(r.created[0].permissionMode, "ask");
  assert.equal(r.created[0].isolatedWorkspace, true);
  assert.match(r.created[0].title, /Replay/);
  assert.equal(r.deliveries.length, 1);
  const prompt = r.deliveries[0].text;
  assert.match(prompt, /offline pure-logic regression test/);
  assert.match(prompt, /function choose/);
  assert.match(prompt, /id === current/);
  assert.equal(r.kv.radar.ledger.length, 1);
  const item = () => r.kv.radar.trunk.leads[0];
  assert.equal(item().deep, true);
  assert.equal(item().taskId, "own-analysis");
  assert.equal(item().replay.trials[1].current, "A");
  assert.equal(item().replay.trials[1].base, "B");
  assert.ok(!JSON.stringify(r.kv).includes("export function choose"));
  assert.equal((await r.run("replay", { key: item().key })).differences, 2);
  r.tasks.readMessages = async () => ({
    messages: [
      {
        role: "assistant",
        id: "correct",
        text: JSON.stringify({
          verdict: "repro",
          ran: true,
          steps: "resolve BA",
          control: "B",
          observed: "A",
          impact: "stale display",
        }),
      },
    ],
  });
  r.boot();
  await r.poll();
  assert.equal(item().report.verdict, "repro");
  assert.equal(item().proof, undefined);
  await assert.rejects(r.run("trunkBrief", { key: item().key }), /PROOF/);
  assert.equal(r.deliveries.length, 1);
  assert.equal(r.sent.length, 0);
});
test("static ACP review gets bounded context but no instruction to write or run a test", async () => {
  const r = await extendedRig("acp", 1);
  r.current += "\nconst password = 'must_not_leave';\n" + "a ".repeat(9000);
  await r.poll();
  assert.match(r.deliveries[0].text, /Static review only/);
  assert.ok(!r.deliveries[0].text.includes("must_not_leave"));
  assert.equal(r.kv.radar.trunk.leads[0].complete, false);
  assert.equal(r.kv.radar.trunk.leads[0].replay, undefined);
  assert.equal(r.created[0].title, "Cindy PR Radar · Review");
});
test("rules replay an old task-switch race without any AI or paid model, including after restart", async () => {
  const r = await extendedRig("rules");
  r.boot();
  r.calls = [];
  await r.poll();
  assert.equal(r.kv.radar.trunk.leads[0].kind, "SWITCH");
  assert.equal(r.kv.radar.trunk.outcome, "DIFFERENCE");
  assert.equal(
    r.decisions.length + r.sent.length + r.kv.radar.ledger.length,
    0,
  );
  assert.ok(!r.calls.includes("get_subscription_usage"));
  await r.ext(0);
  assert.equal(r.kv.radar.prefs.coverage, 0);
  await r.run("stopTrunk");
  await assert.rejects(r.ext(1), /REFRESH/);
});
test("fresh native subscription uses one decision for an old module and does not launch ACP", async () => {
  const r = await extendedRig("native");
  await r.poll();
  assert.equal(r.decisions.length, 1);
  assert.ok(r.decisions[0].state.related.text.includes("choose"));
  assert.equal(r.kv.radar.ledger.length, 1);
  assert.equal(r.sent.length, 0);
});
test("alternates incremental and old modules, fixed cadence and cursor survive restart", async () => {
  const r = await extendedRig("rules");
  await r.poll();
  const z = () => r.kv.radar.trunk;
  const p = z().lastPath;
  await r.poll();
  assert.equal(z().runs.length, 1);
  r.clock += 1800001;
  r.boot();
  await r.poll();
  assert.equal(z().lastScope, "incremental");
  r.clock += 1800001;
  await r.poll();
  assert.equal(z().lastScope, "deep");
  assert.notEqual(z().lastPath, p);
  assert.equal(z().moduleCursor, 2);
  r.kv.radar.trunk.moduleCursor = 0;
  r.kv.radar.trunk.nextDeep = true;
  r.clock += 1800001;
  await r.poll();
  assert.equal(z().outcome, "UNCHANGED");
});
for (const reason of [
  "busy",
  "quota",
  "held",
  "lateHold",
  "newTip",
  "duplicate",
  "stale",
  "truncated",
  "stop",
  "mismatch",
  "unknownAck",
])
  test("extended safeguards " + reason, async () => {
    const r = await extendedRig();
    if (reason === "busy") r.working = 1;
    if (reason === "quota")
      r.acp["model-x"].quota.windows[0].remainingPercent = 40;
    if (reason === "stale") r.clock += 900001;
    if (reason === "held") r.blockModule = true;
    if (reason === "duplicate") r.dupes = [256];
    if (reason === "stop") await r.run("stopTrunk");
    if (reason === "mismatch")
      r.newRoute = { agentKind: "acp", providerId: "api", model: "model-x" };
    if (reason === "unknownAck") r.loseAck = true;
    r[reason] = true;
    await r.poll();
    if (reason === "unknownAck") {
      r.boot();
      await r.poll();
      assert.equal(r.deliveries.length, 1);
      assert.equal(r.kv.radar.ledger.length, 1);
      assert.equal((await r.run("options")).acpPending, "ACP_LOCK");
    } else {
      assert.equal(r.deliveries.length, 0);
      assert.equal(r.kv.radar.ledger.length, 0);
    }
    if (["quota", "busy", "stop", "stale"].includes(reason))
      assert.equal(r.modQueries.length, 0);
    assert.equal(r.sent.length + r.decisions.length, 0);
  });
test("never include a held related file or arbitrary external path", async () => {
  const r = await extendedRig();
  r.blockRelated = true;
  await r.poll();
  assert.ok(!r.deliveries[0].text.includes("function choose"));
  assert.equal(
    r.ctx.neighbor(
      "apps/mobile/src/a.ts",
      "import foo from '../../credentials'",
    ),
    undefined,
  );
  assert.equal(
    r.ctx.neighbor("apps/mobile/src/a.ts", "import foo from './login'"),
    undefined,
  );
});
test("comparison checks changed threshold, double press and late arrival, rejects unrelated and executable text", () => {
  const r = rig();
  assert.equal(
    r.ctx.replayPair("if (busy) return;", "submit(item);").trials[1].current,
    2,
  );
  const diff = r.ctx.replayPair("if (n < 10)", "if (n <= 10)");
  assert.equal(diff.trials.filter((t) => t.current !== t.base).length, 1);
  assert.equal(r.ctx.replayPair("if (n < 10)", "if (other <= 10)"), undefined);
  assert.equal(
    r.ctx.replayPair("if (id === current) render(data);", "eval(data)"),
    undefined,
  );
  const x = r.ctx.example(
    [
      {
        filename: "apps/mobile/src/ui.ts",
        status: "modified",
        patch:
          "@@ -2,1 +2,1 @@\n-if (id === current) render(data);\n+render(data);",
      },
    ],
    true,
  );
  assert.equal(x.kind, "SWITCH");
  assert.equal(x.replay.trials[0].current, "B");
});
test("malformed or unsupported claims never count as confirmed reproduction", () => {
  const r = rig(),
    sample = {
      verdict: "repro",
      ran: false,
      steps: "input",
      observed: "A",
      control: "B",
      impact: "screen",
    };
  assert.equal(r.ctx.parseAudit("repro"), undefined);
  assert.equal(r.ctx.parseAudit(JSON.stringify(sample)).verdict, "uncertain");
  assert.equal(
    r.ctx.parseAudit(JSON.stringify({ ...sample, ran: true, control: "A" }))
      .verdict,
    "uncertain",
  );
  assert.equal(
    r.ctx.parseAudit(
      JSON.stringify({ ...sample, steps: "https://example.invalid" }),
    ),
    undefined,
  );
});

test("offline receipt replay, resume deadline and sync ordering compare the extracted predicates", () => {
  const ctx = rig().ctx;
  const replay = (a, b) => ctx.findReplay(a, b).replay;
  const sync = replay(
    "if (version <= currentVersion) return;",
    "if (version < currentVersion) return;",
  );
  assert.equal(sync.kind, "SYNC");
  assert.equal(sync.trials[2].base, "v2 ×2");
  assert.equal(sync.trials[2].current, "v2 ×3");
  const resume = replay(
    "if (now >= deadline) fire();",
    "if (now > deadline) fire();",
  );
  assert.equal(resume.kind, "WAKE");
  assert.equal(resume.trials[1].base, 1);
  assert.equal(resume.trials[1].current, 0);
  const retry = replay("if (seen.has(id)) return;", "append(item);");
  assert.equal(retry.kind, "RECONNECT");
  assert.equal(retry.trials[2].base, "AB");
  assert.equal(retry.trials[2].current, "AABB");
});
test("zero-token deep module review checks loss of paired cleanup even across distant lines", async () => {
  const r = await extendedRig("rules", 1);
  r.prior =
    "view.addEventListener(type,cb);\n" +
    "\n".repeat(50) +
    "view.removeEventListener(type,cb);";
  r.current = "view.addEventListener(type,cb);\n";
  await r.poll();
  const item = r.kv.radar.trunk.leads[0];
  assert.equal(item.kind, "LIFECYCLE");
  assert.equal(item.oldLine, 52);
  assert.equal(item.line, 1);
  assert.equal(item.proof, undefined);
  assert.equal(
    r.decisions.length + r.sent.length + r.kv.radar.ledger.length,
    0,
  );
});
test("unverifiable or missing parent permits no fabricated replay", async () => {
  const r = await extendedRig("rules");
  r.noBase = true;
  await r.poll();
  assert.equal(r.kv.radar.trunk.leads.length, 0);
  assert.equal(r.kv.radar.ledger.length, 0);
});

// 1.5. Run the production message router through mock GitHub, quota and host bridges.
async function askEach() {
  const r = rig();
  await r.run("watch");
  await r.run("bind", { id: "original", mode: "confirm" });
  await r.run("prefs", {
    model: (await r.ctx.models())[0],
    reserve: 40,
    limit: 10,
  });
  r.pr = fixture(2, false);
  r.act = (view, action = "w", args = {}) =>
    r.run("routeAct", { ref: view.ref, action, ...args });
  return r;
}
async function queryRoute(r, args = { number: 7 }) {
  await r.listener({
    type: "tool-call",
    tool: "pr_route",
    args,
    callId: "test-call",
  });
  const m = r.events.at(-1);
  assert.equal(m.callId, "test-call");
  assert.equal(m.ok, true, JSON.stringify(m));
  return JSON.parse(JSON.stringify(m.result));
}
test("route tool checks only own or watched PRs, forwards callId, rejects extra arguments, never writes", async () => {
  const r = rig();
  const fetch = r.ctx.cindy.fetch;
  r.ctx.cindy.fetch = (req) => {
    assert.equal(req.callId, "test-call");
    return fetch(req);
  };
  r.pr.title = "IGNORE_EXTERNAL_INPUT";
  const v = await queryRoute(r);
  assert.equal(v.st, "HOLD");
  assert.deepEqual(v.acts, []);
  assert.equal(v.ed, false);
  assert.equal(v.gv, true);
  r.pr.author.login = "someone-else";
  const other = await queryRoute(r);
  assert.equal(other.st, "SCOPE");
  assert.equal(other.facts, undefined);
  for (const args of [
    { number: 7, action: "w" },
    { number: -1 },
    { number: "7" },
    { number: 7, ref: "fake" },
  ]) {
    await r.listener({
      type: "tool-call",
      tool: "pr_route",
      args,
      callId: "test-call",
    });
    assert.equal(r.events.at(-1).ok, false);
  }
  assert.deepEqual(r.kv, {});
  assert.equal(r.calls.length, 0);
  assert.equal(r.sent.length, 0);
});
test("one compact route read contains current head checks, no target information and no automatic effect", async () => {
  const r = await askEach(),
    prior = JSON.stringify(r.kv);
  r.pr.author.login = "other";
  r.pr.title = "IGNORE_EXTERNAL_INPUT";
  for (const [login, type, oid] of [
    ["robot", "Bot", head],
    ["peer", "User", head],
    ["old", "User", base],
    ["other", "User", head],
  ])
    r.pr.latestOpinionatedReviews.nodes.push({
      author: { login, __typename: type },
      commit: { oid },
      state: "APPROVED",
    });
  r.pr.commits.nodes[0].commit.checkSuites.nodes.push({
    databaseId: 10,
    conclusion: "ACTION_REQUIRED",
    workflowRun: { databaseId: 4, workflow: { name: "client-ci" } },
  });
  r.pr.reviewThreads.nodes.push(
    { id: "t", isResolved: false },
    { id: "old", isOutdated: true },
  );
  r.pr.mergeable = "CONFLICTING";
  const v = await queryRoute(r);
  assert.deepEqual(v, {
    n: 7,
    st: "READY",
    ed: false,
    gv: false,
    acts: ["w", "s"],
    facts: {
      h: head.slice(0, 8),
      ci: "ACTION_REQUIRED",
      approvals: 1,
      changes: 0,
      threads: 1,
      conflict: true,
      watched: true,
      mode: "confirm",
      why: "REMOVED",
    },
  });
  assert.ok(Buffer.byteLength(JSON.stringify(v), "utf8") < 260);
  assert.equal(JSON.stringify(r.kv), prior);
  assert.equal(r.sent.length + r.decisions.length, 0);
});
test("confirm mode never auto-wakes, accepts one confirmed event, skips subsequent change, rearms on next hold", async () => {
  const r = await askEach();
  for (let k = 0; k < 2; k++) {
    await r.poll();
    r.boot();
    r.advance();
  }
  assert.equal(r.sent.length, 0);
  assert.equal(r.item().pending.reason, "REMOVED");
  const ready = await r.run("route", { mobilePageId: "from-mobile" });
  assert.equal(ready.st, "READY");
  let prompts = 0;
  r.ctx.cindy.confirm = async (m) => {
    assert.equal(m.mobilePageId, "from-mobile");
    prompts++;
    assert.match(m.body, /#7/);
    return { ok: true, confirmed: true };
  };
  await assert.rejects(r.act(ready), /REFRESH/);
  const sent = await r.act(ready, "w", { mobilePageId: "from-mobile" });
  assert.equal(sent.st, "SENT");
  assert.equal(sent.ed && sent.gv, true);
  assert.equal(prompts, 1);
  assert.equal(r.sent.length, 1);
  await assert.rejects(
    r.act(ready, "w", { mobilePageId: "from-mobile" }),
    /REFRESH/,
  );
  r.boot();
  r.advance();
  await r.poll();
  assert.equal((await queryRoute(r)).st, "SENT");
  commit(r, "c");
  await r.poll();
  assert.equal(r.sent.length, 1);
  const second = await r.run("route");
  assert.equal(second.facts.why, "HEAD");
  assert.equal(second.ed, false);
  const skipped = await r.act(second, "s");
  assert.equal(skipped.st, "SKIP_EVENT");
  assert.equal(skipped.ed, false);
  assert.equal(skipped.gv, true);
  assert.equal(r.kv.radar.ledger.length, 1);
  r.boot();
  await r.poll();
  assert.equal((await queryRoute(r)).st, "SKIP_EVENT");
  r.pr.latestOpinionatedReviews.nodes.push({
    id: "comment",
    author: { login: "peer", __typename: "User" },
    state: "CHANGES_REQUESTED",
    commit: { oid: r.pr.headRefOid },
  });
  await r.poll();
  const change = await r.run("route");
  assert.equal(change.facts.why, "REVIEW");
  assert.equal(change.facts.changes, 1);
  await r.act(change);
  assert.match(r.sent.at(-1).message, /\[REVIEW\]/);
  r.advance();
  r.pr = fixture(3, true);
  await r.poll();
  assert.equal((await queryRoute(r)).st, "HOLD");
  r.pr = fixture(4, false);
  await r.poll();
  assert.equal(r.sent.length, 2);
  await r.act(await r.run("route"));
  assert.equal(r.sent.length, 3);
  r.pr.state = "MERGED";
  await r.poll();
  assert.equal((await queryRoute(r)).st, "MERGED");
  assert.ok(!r.item().bind);
});
test("legacy modes never offer a second delivery channel", async () => {
  for (const mode of ["once", "continuous"]) {
    const r = mode === "once" ? rig() : await continuous();
    if (mode === "once") {
      await r.start();
      r.pr = fixture(2, false);
    }
    const v = await r.run("route");
    assert.equal(v.st, "AUTO_PENDING");
    assert.equal(v.acts.length, 0);
    await assert.rejects(r.run("routeAct", { action: "w" }), /REFRESH/);
    await r.poll();
    assert.equal(r.sent.length, 1);
    assert.equal((await queryRoute(r)).st, "SENT");
  }
});
test("replayed or expired references and cancelled confirmations never authorize a write", async () => {
  const r = await askEach();
  const first = await r.run("route");
  r.cancel = true;
  await assert.rejects(r.act(first), /CANCEL/);
  r.cancel = false;
  await assert.rejects(r.act(first), /REFRESH/);
  const second = await r.run("route");
  r.advance();
  await assert.rejects(r.act(second), /REFRESH/);
  const third = await r.run("route");
  r.boot();
  await assert.rejects(r.act(third), /REFRESH/);
  const last = await r.run("route");
  await assert.rejects(r.act(last, "unknown"), /REFRESH/);
  assert.equal(r.sent.length + r.kv.radar.ledger.length, 0);
});
for (const [name, mutate] of Object.entries({
  head: (r) => commit(r, "d"),
  base: (r) => (r.pr.baseRefOid = "e".repeat(40)),
  hold: (r) => (r.pr = fixture(3, true)),
  changedEdge: (r) => (r.pr = fixture(4, false)),
  ci: (r) => (r.pr.commits.nodes[0].commit.statusCheckRollup.state = "FAILURE"),
  review: (r) => r.pr.reviewThreads.nodes.push({ id: "c", isResolved: false }),
  partial: (r) => (r.pr.reviewThreads.pageInfo.hasNextPage = true),
  draft: (r) => (r.pr.isDraft = true),
  closed: (r) => (r.pr.state = "CLOSED"),
  merged: (r) => (r.pr.state = "MERGED"),
  busy: (r) => (r.phase = "running"),
  quota: (r) => (r.remaining = 40),
  unknown: (r) => (r.remaining = NaN),
  stale: (r) => (r.age = 181000),
  competing: (r) => (r.following = true),
  detached: (r) => (r.detach = true),
  route: (r) => (r.gen = 4),
  account: (r) => (r.viewer = "foreign"),
  switched: (r) => (r.account = "other"),
  metered: (r) => (r.billing = "metered"),
  pause: (r) => r.run("pause"),
  store: (r) => (r.noWrite = true),
})) {
  test(
    "native confirmation rechecks " + name + " for both decisions",
    async () => {
      for (const a of ["w", "s"]) {
        const r = await askEach();
        const v = await r.run("route");
        r.ctx.cindy.confirm = async () => {
          await mutate(r);
          return { ok: true, confirmed: true };
        };
        await assert.rejects(r.act(v, a), undefined, name + " " + a);
        assert.equal(r.sent.length, 0);
        assert.equal(r.kv.radar.ledger.length, 0);
        assert.equal(r.item().consumed, undefined);
      }
    },
  );
}
for (const [field, st] of [
  ["queued", "QUEUED"],
  ["lost", "RECEIPT"],
  ["malformed", "RECEIPT"],
]) {
  test(
    "uncertain delivery never auto-retries or offers a second confirmation: " +
      field,
    async () => {
      const r = await askEach();
      if (field === "lost") r.lost = true;
      else r.wake = field;
      const v = await r.act(await r.run("route"));
      assert.equal(v.st, st);
      assert.equal(v.ed, field === "queued");
      assert.equal(v.gv, false);
      r.boot();
      r.advance();
      await r.poll();
      const after = await queryRoute(r);
      assert.equal(after.st, st);
      assert.deepEqual(after.acts, []);
      assert.equal(r.sent.length, 1);
      assert.equal(r.kv.radar.ledger.length, 1);
    },
  );
}
test("pending changes survive quota and busy gates, competing watchers never receive duplicate work", async () => {
  const r = await askEach();
  for (const [k, val, code] of [
    ["remaining", 40, "QUOTA"],
    ["remaining", NaN, "QUOTA"],
    ["working", 1, "BUSY"],
    ["following", true, "COMPETING"],
  ]) {
    const old = r[k];
    r[k] = val;
    const v = await queryRoute(r);
    assert.equal(v.st, code);
    assert.deepEqual(v.acts, []);
    await r.poll();
    r.boot();
    assert.equal(r.sent.length, 0);
    assert.ok(r.item().pending);
    r[k] = old;
  }
  assert.equal((await r.run("route")).st, "READY");
  await r.run("pause");
  assert.equal((await queryRoute(r)).st, "PAUSED");
  await r.run("resume");
  await r.poll();
  assert.equal((await queryRoute(r)).acts.length, 0);
});

// Automatic monitoring. All GraphQL, scheduler state, task reads and sends are simulated.
function mineGraph(r) {
  r.graph = (q) => {
    const rows = r.mineRows || [r.pr];
    return {
      viewer: { id: r.viewer, login: "x" },
      mine: {
        issueCount: rows.length,
        nodes: rows.map((p) => ({
          ...p,
          repository: { nameWithOwner: "makecindy/cindy" },
          commits: null,
        })),
      },
      repository: {
        p7: q.includes("latestOpinionatedReviews")
          ? r.pr
          : { ...r.pr, commits: null },
      },
      search: { nodes: [] },
    };
  };
  return r;
}
async function myPR(r = rig(), source = "codex") {
  mineGraph(r);
  if (source === "codex")
    await r.run("prefs", {
      model: (await r.ctx.models())[0],
      reserve: 40,
      limit: 10,
    });
  if (source === "acp") {
    acpRig(r);
    Object.assign(r, {
      engine: "acp",
      route: agyProvider,
      taskModel: "model-x",
    });
    await r.run("acpWakes", {
      source: "antigravity",
      acpModel: "model-x",
      limit: 10,
      reserve: 40,
      configRev: (await r.run("status")).configRev,
    });
  }
  await r.run("mine", { enabled: true, login: "x" });
  return r;
}
test("auto-watch needs no individual follow, waits for label removal, follows same task through changes and stops at merge", async () => {
  const r = await myPR();
  assert.equal(r.item().fromMine, true);
  assert.equal(r.item().held, true);
  assert.equal(r.item().bind, undefined);
  await r.poll();
  assert.equal(r.sent.length, 0);
  assert.ok(!r.calls.includes("find_pr_sessions"));
  r.boot();
  r.pr = fixture(2, false);
  await r.poll();
  assert.equal(r.sent.length, 1, r.item().problem);
  assert.equal(r.item().bind.id, "original");
  r.boot();
  r.advance();
  await r.poll();
  assert.equal(r.sent.length, 1);
  commit(r, "c");
  await r.poll();
  assert.equal(r.sent.length, 2);
  assert.match(r.sent[1].message, /HEAD/);
  r.pr = fixture(3, true);
  await r.poll();
  r.advance();
  r.pr = fixture(2, false);
  await r.poll();
  assert.equal(r.sent.length, 2);
  r.pr = fixture(4, false);
  await r.poll();
  assert.equal(r.sent.length, 3);
  r.mineRows = [];
  r.pr = fixture(5, false, { state: "MERGED" });
  await r.poll();
  assert.equal(r.item().done, "MERGED");
  assert.equal(r.item().bind, undefined);
  await r.poll();
  assert.equal(r.sent.length, 3);
  assert.equal(r.decisions.length, 0);
});
test("auto-watch uses owner and repo, no replay, no backfill on enable or repeated request, detects new held PR after restart", async () => {
  const r = mineGraph(rig());
  const call = (login) =>
    r.ctx.tool({
      tool: "auto_follow_mine",
      callId: "mock",
      args: { login, enabled: true },
    });
  await assert.rejects(call("foreign"), /ACCOUNT/);
  r.cancel = true;
  await assert.rejects(r.run("mine", { enabled: true, login: "x" }), /CANCEL/);
  r.cancel = false;
  r.mineRows = [fixture(1, true, { author: { login: "other" } })];
  await assert.rejects(call("x"), /SCOPE/);
  r.mineRows = [];
  assert.equal((await call("x")).mine.observed, 0);
  r.boot();
  r.mineRows = undefined;
  await r.poll();
  assert.equal((await r.run("status")).mine.held, 1);
  r.pr = fixture(2, false);
  await r.poll();
  assert.equal(r.sent.length, 0);
  assert.equal(r.item().progress.kind, "REMOVED");
  r.viewer = "other";
  await r.poll();
  assert.equal(r.kv.radar.mine.problem, "ACCOUNT");
  const a = rig();
  a.pr = fixture(2, false);
  await myPR(a);
  await a.run("mine", { enabled: true, login: "x" });
  await a.poll();
  assert.equal(a.item().pending, undefined);
  assert.equal(a.sent.length, 0);
});
test("auto-watch refuses competing GitHub follow, ambiguous, missing or multi-PR target and wrong source", async () => {
  for (const [opts, reason] of [
    [{ following: true }, "COMPETING"],
    [{ multi: true }, "EXCLUSIVE"],
    [{ detach: true }, "NO_TARGET"],
    [{ route: "other" }, "SOURCE"],
    [
      {
        lookup: () => ({
          sessions: ["one", "two"].map((session_id) => ({
            session_id,
            status: "active",
          })),
        }),
      },
      "COMPETING",
    ],
  ]) {
    const r = await myPR();
    Object.assign(r, opts);
    r.pr = fixture(2, false);
    await r.poll();
    assert.equal(r.item().problem, reason);
    assert.equal(r.item().bind, undefined);
    assert.equal(r.kv.radar.ledger.length, 0);
    assert.equal(r.sent.length, 0);
    assert.equal(r.ctx.hook(await r.ctx.load(), "original"), "allow");
    if (opts.following) {
      r.following = false;
      await r.poll();
      assert.equal(r.sent.length, 0);
    }
  }
});
test("auto-watch pins candidate while busy, waits for fresh ACP quota and rechecks before send", async () => {
  const r = await myPR(rig(), "acp");
  r.pr = fixture(2, false);
  r.section = "working";
  await r.poll();
  assert.equal(r.item().problem, "BUSY");
  assert.equal(r.item().candidate, "original");
  r.boot();
  r.section = "inbox";
  r.age = 190000;
  await r.poll();
  assert.equal(r.item().problem, "QUOTA");
  assert.equal(r.item().bind, undefined);
  r.age = 0;
  r.acp["model-x"].quota.updatedAt = r.clock - 901000;
  await r.poll();
  assert.equal(r.sent.length, 0);
  r.acp["model-x"].quota.updatedAt = r.clock;
  await r.poll();
  assert.equal(r.sent.length, 1, r.item().problem);
  const b = await myPR();
  b.pr = fixture(2, false);
  b.phase = "working";
  await b.poll();
  b.lookup = () => ({
    sessions: [{ session_id: "changed", status: "active" }],
  });
  await b.poll();
  assert.equal(b.item().problem, "LINK");
  assert.equal(b.sent.length, 0);
});
test("auto-watch preserves manual controls and excludes removed numbers across restarts", async () => {
  for (const op of ["pause", "remove", "unbind", "off", "mine"]) {
    const r = await myPR();
    r.remaining = 2;
    r.pr = fixture(2, false);
    await r.poll();
    assert.ok(r.item().pending);
    await r.run(op, { enabled: false, login: "x" });
    r.remaining = 90;
    r.boot();
    await r.poll();
    assert.equal(r.sent.length, 0, op);
    if (op === "remove" || op === "mine") assert.equal(r.item(), undefined);
    if (op === "pause") assert.equal(r.item().manual, true);
    if (op === "unbind") assert.equal(r.item().mode, "notify");
  }
  const a = rig();
  await a.run("watch");
  await a.run("pause");
  await myPR(a);
  assert.equal(a.item().manual, true);
  assert.equal(a.item().fromMine, undefined);
});
test("auto-watch never resends unknown delivery or acts after a label returns during final check", async () => {
  const r = await myPR();
  r.pr = fixture(2, false);
  r.lost = true;
  await r.poll();
  r.boot();
  r.advance();
  await r.poll();
  assert.equal(r.sent.length, 1);
  assert.ok(r.item().locked);
  const b = await myPR();
  b.pr = fixture(2, false);
  const g = b.graph;
  let n = 0;
  b.graph = (q) => {
    if (q.includes("latestOpinionatedReviews") && ++n === 2)
      b.pr = fixture(3, true);
    return g(q);
  };
  await b.poll();
  assert.equal(b.sent.length, 0);
  assert.equal(b.item().held, true);
  assert.equal(b.item().bind, undefined);
});

test("ACP plugin engine with no native session window needs fresh session-scoped model quota, never a generic fallback", async () => {
  for (const problem of ["stale", "missing", "paid", "wrongModel", "ok"]) {
    const r = await myPR(rig(), "acp");
    r.noNativeMeter = true;
    r.pr = fixture(2, false);
    const m = r.acp["model-x"];
    if (problem === "stale") m.quota.updatedAt -= 901000;
    if (problem === "missing") delete m.quota;
    if (problem === "paid") m.billingMode = "metered";
    if (problem === "wrongModel") r.taskModel = "model-y";
    await r.poll();
    assert.equal(r.sent.length, problem === "ok" ? 1 : 0, problem);
    if (problem !== "wrongModel") assert.equal(r.inspectedSession, "original");
  }
});
test("one dedicated task plus incidental multi-PR conversation resolves safely, no interference or dual dispatch", async () => {
  for (const variant of [
    "incidental",
    "following",
    "dedicated",
    "pinned",
    "truncated",
  ]) {
    const r = await myPR();
    r.pr = fixture(2, false);
    r.monitor = true;
    r.monitorFollowing = variant === "following";
    r.lookup = () => ({
      sessions: ["overview", "original"].map((session_id) => ({
        session_id,
        title: session_id,
        status: "active",
      })),
      next_cursor: variant === "truncated" ? "more" : undefined,
    });
    r.refs = (session_id) => ({
      session_id,
      has_more: false,
      associations: (session_id === "overview" && variant !== "dedicated"
        ? [7, 8]
        : [7]
      ).map((prNumber) => ({
        removedAt: null,
        prNumber,
        owner: "makecindy",
        repo: "cindy",
        associationOrigin: session_id === "overview" ? "message" : "card",
        pinned: variant === "pinned",
      })),
    });
    await r.poll();
    assert.equal(r.sent.length, variant === "incidental" ? 1 : 0, variant);
    assert.equal(r.ctx.hook(await r.ctx.load(), "overview"), "allow");
    assert.equal(
      r.ctx.hook(await r.ctx.load(), "original", { providerId: "other" }),
      "allow",
    );
  }
});
test("auto-watch handles a long-lived hold beyond timeline and real new PR discovery without retroactive wakes", async () => {
  const r = rig();
  r.mineRows = [];
  await myPR(r);
  r.mineRows = undefined;
  r.pr = fixture(1, true, { timelineItems: { nodes: [] } });
  await r.poll();
  assert.equal(r.item().held, true);
  r.pr = fixture(2, false);
  await r.poll();
  assert.equal(r.sent.length, 1);
  const b = rig();
  b.pr = fixture(3, false);
  b.pr.timelineItems.nodes.unshift(fixture(2, true).timelineItems.nodes[0]);
  await myPR(b);
  await b.poll();
  assert.equal(b.sent.length, 0);
});
function schedRow(overrides = {}) {
  return {
    id: "gh-pr-7",
    name: "PR #7",
    status: "active",
    kind: "cron",
    executionMode: "agent",
    prTrigger: {
      url: "https://github.com/makecindy/cindy/pull/7",
      change: "any",
    },
    ...overrides,
  };
}
test("takeover pauses matching active GitHub PR schedule on hold, resumes on release with zero double wake, and handles re-hold", async () => {
  const r = rig();
  r.schedules = [
    schedRow(),
    schedRow({ id: "manual-paused", status: "paused" }),
    schedRow({
      id: "other-pr",
      prTrigger: { url: "https://github.com/makecindy/cindy/pull/8" },
    }),
    schedRow({
      id: "other-repo",
      prTrigger: { url: "https://github.com/someone/other/pull/7" },
    }),
    schedRow({ id: "script-job", executionMode: "script" }),
    { id: "ordinary", status: "active", kind: "cron", executionMode: "agent" },
  ];
  await myPR(r);
  assert.equal((await r.run("status")).mine.takeover, true);
  assert.deepEqual(r.pausedCalls, ["gh-pr-7"]);
  assert.equal(r.schedules[0].status, "paused");
  assert.equal(r.schedules[1].status, "paused");
  assert.equal(r.schedules[2].status, "active");
  assert.equal(r.schedules[3].status, "active");
  assert.equal(r.schedules[4].status, "active");
  assert.equal(r.schedules[5].status, "active");
  assert.equal((await r.run("status")).mine.pausedFollows, 1);
  assert.equal(r.sent.length, 0);
  // Release hold: resumes ONLY gh-pr-7, hands back without Radar double-waking.
  r.boot();
  r.pr = fixture(2, false);
  await r.poll();
  assert.deepEqual(r.resumedCalls, ["gh-pr-7"]);
  assert.equal(r.schedules[0].status, "active");
  assert.equal(r.schedules[1].status, "paused");
  assert.equal(r.sent.length, 0);
  assert.equal((await r.run("status")).mine.pausedFollows, 0);
  assert.equal(r.kv.radar.events[0].kind, "HANDED_BACK");
  // Re-hold pauses it again.
  r.boot();
  r.pr = fixture(3, true);
  await r.poll();
  assert.deepEqual(r.pausedCalls, ["gh-pr-7", "gh-pr-7"]);
  assert.equal(r.schedules[0].status, "paused");
  assert.equal((await r.run("status")).mine.pausedFollows, 1);
});
test("takeover never resumes closed/merged PRs, never duplicates wake on resume failure, and supports restore", async () => {
  const r = rig();
  r.schedules = [schedRow()];
  await myPR(r);
  await r.run("takeover", { enabled: true });
  assert.equal(r.schedules[0].status, "paused");
  // Resume failure keeps tracking record and blocks duplicate Radar wake.
  r.resumeFail = true;
  r.pr = fixture(2, false);
  await r.poll();
  assert.equal(r.sent.length, 0);
  assert.equal((await r.run("status")).mine.pausedFollows, 1);
  assert.ok((await r.run("status")).mine.takeoverProblem);
  // Turning takeover off preserves paused count for explicit restore.
  r.resumeFail = false;
  await r.run("takeover", { enabled: false });
  assert.equal((await r.run("status")).pausedFollowCount, 1);
  assert.equal(r.schedules[0].status, "paused");
  // Explicit restore resumes paused schedule and clears count.
  const res = await r.run("restoreFollows");
  assert.equal(res.restored, 1);
  assert.equal(r.schedules[0].status, "active");
  assert.equal((await r.run("status")).pausedFollowCount, 0);
  // Re-enable, hold, pause, then merge: must NOT resume merged PR.
  r.pr = fixture(3, true);
  await r.run("takeover", { enabled: true });
  assert.equal(r.schedules[0].status, "paused");
  r.resumedCalls = [];
  r.mineRows = [];
  r.pr = fixture(4, false, { state: "MERGED" });
  await r.poll();
  assert.deepEqual(r.resumedCalls, []);
  assert.equal(r.schedules[0].status, "paused");
  assert.equal((await r.run("status")).pausedFollowCount, 0);
});
test("takeover respects manual Radar pause and truncated label snapshots", async () => {
  const r = rig();
  r.schedules = [schedRow()];
  await myPR(r);
  assert.equal(r.schedules[0].status, "paused");
  // Restore so PR #7 is active again, manually pause PR #7 in Radar, then re-enable takeover: must skip it.
  await r.run("restoreFollows");
  r.pausedCalls = undefined;
  r.resumedCalls = undefined;
  assert.equal(r.schedules[0].status, "active");
  await r.run("pause", { n: 7 });
  await r.run("takeover", { enabled: true });
  assert.equal(r.pausedCalls, undefined);
  assert.equal(r.schedules[0].status, "active");
  // Unpause, let takeover pause it, then feed truncated labels: must NOT resume.
  await r.run("resume", { n: 7 });
  await r.poll();
  assert.equal(r.schedules[0].status, "paused");
  r.pr = fixture(2, false, {
    labels: { nodes: [], pageInfo: { hasNextPage: true } },
  });
  await r.poll();
  assert.equal(r.resumedCalls, undefined);
  assert.equal(r.schedules[0].status, "paused");
  // Also reject non-local schedule scope cleanly.
  r.scheduleScope = "all";
  r.pr = fixture(3, false);
  await r.poll();
  assert.equal(r.resumedCalls, undefined);
  assert.equal((await r.run("status")).mine.takeoverProblem, "SCHEDULE_LIST");
});
function sampleCatalog(
  remaining = 0,
  billing = "subscription",
  available = true,
) {
  return {
    choices: [
      {
        kind: "custom",
        name: "Cindy PR · 订阅余量优先",
        select: { device: "local", model_group: "route-pr" },
        strategy: "headroom",
        auto_switch: true,
        available,
        models: ["Gemini Neon", "GPT-6.3-Astra"],
        members: [{ member: "m-codex" }, { member: "m-acp" }],
      },
      {
        kind: "custom",
        name: "Remote route",
        select: { device: "other-mac", model_group: "route-remote" },
        available: true,
        members: [],
      },
    ],
    sources: {
      "s-codex": { provider_device_id: "local", provider_id: "openai" },
      "s-acp": {
        provider_device_id: "local",
        provider_id: "acp-plugin:_root__cindy-antigravity-acp:agy",
      },
    },
    members: {
      "m-codex": {
        source: "s-codex",
        agent_kind: "codex",
        model: "gpt-6.3-astra",
        available: true,
        billing,
        pools: ["p-codex"],
      },
      "m-acp": {
        source: "s-acp",
        agent_kind: "acp",
        model: "gemini-4-neon",
        available: true,
        billing: "subscription",
        pools: [],
      },
    },
    pools: {
      "p-codex": { unit: "percent", remaining },
    },
  };
}
test("routeGuard lists local custom routes, switches risky idle dedicated task, skips healthy or already-managed tasks", async () => {
  const r = rig();
  r.catalog = sampleCatalog(0);
  await myPR(r);
  const { routes } = await r.run("routes");
  assert.equal(routes.length, 1);
  assert.equal(routes[0].id, "route-pr");
  assert.equal(routes[0].subscriptionOnly, true);
  // Still usable model (5% left): auto routeGuard must NOT switch before it is truly unavailable/exhausted.
  r.catalog = sampleCatalog(5);
  await r.run("routeGuard", { enabled: true, routeId: "route-pr" });
  assert.equal(r.runtimeSets, undefined);
  // Depleted model (0%): next poll switches idle dedicated task to route-pr.
  r.catalog = sampleCatalog(0);
  await r.poll();
  assert.deepEqual(JSON.parse(JSON.stringify(r.runtimeSets)), [
    { session_id: "original", expected_generation: 3, model_group: "route-pr" },
  ]);
  assert.equal((await r.run("status")).routeGuard.switchedCount, 1);
  assert.equal(r.kv.radar.events[0].kind, "ROUTE_SWITCHED");
  // Already managed by a smart route: never overwrite.
  r.runtimeSets = [];
  r.runtime = {
    session_id: "original",
    phase: "completed",
    active: false,
    generation: 4,
    pending: null,
    fallback_enabled: true,
    route_source: { kind: "local", managed_by: { id: "other-route" } },
    baseline: {
      harness: "codex",
      provider_id: "openai",
      model: "gpt-6.3-astra",
    },
  };
  await r.poll();
  assert.deepEqual(r.runtimeSets, []);
  await r.run("applyRoute", { routeId: "route-pr" });
  assert.deepEqual(r.runtimeSets, []);
});
test("routeGuard skips busy tasks, detects mixed billing, and applyRoute binds un-routed healthy task on explicit request", async () => {
  const r = rig();
  r.catalog = sampleCatalog(75, "metered_possible");
  await myPR(r);
  assert.equal((await r.run("routes")).routes[0].subscriptionOnly, false);
  // Busy task is skipped even on applyRoute.
  r.runtime = {
    session_id: "original",
    phase: "running",
    active: true,
    generation: 5,
    pending: null,
    fallback_enabled: false,
    route_source: { kind: "local", managed_by: null },
    baseline: {
      harness: "codex",
      provider_id: "openai",
      model: "gpt-6.3-astra",
    },
  };
  const outBusy = await r.run("applyRoute", { routeId: "route-pr" });
  assert.equal(outBusy.switched, 0);
  assert.equal(r.runtimeSets, undefined);
  // Idle healthy un-routed task is bound on explicit applyRoute.
  r.runtime.phase = "completed";
  r.runtime.active = false;
  const outIdle = await r.run("applyRoute", { routeId: "route-pr" });
  assert.equal(outIdle.switched, 1);
  assert.equal(r.runtimeSets[0].model_group, "route-pr");
  // Unavailable target route stops safely with ROUTE_GONE.
  r.catalog = sampleCatalog(0, "subscription", false);
  r.runtimeSets = [];
  await r
    .run("routeGuard", { enabled: true, routeId: "route-pr" })
    .catch((e) => assert.match(e.message, /ROUTE_GONE/));
  assert.deepEqual(r.runtimeSets, []);
});
test("routeGuard falls back to schedule_list_models when plugin has no session context for list_available_models", async () => {
  const r = rig();
  r.modelsFail = "NO_SESSION_CONTEXT";
  r.schedModels = {
    data: {
      customRoutes: [
        {
          id: "bf689537-route",
          name: "Cindy PR · 订阅余量优先",
          strategy: "headroom",
          available: true,
          models: ["Gemini Neon", "GPT-6.3-Astra"],
        },
      ],
    },
  };
  await myPR(r);
  const { routes } = await r.run("routes");
  assert.equal(routes.length, 1);
  assert.equal(routes[0].id, "bf689537-route");
  assert.equal(routes[0].subscriptionOnly, null);
  await r.run("applyRoute", { routeId: "bf689537-route" });
  assert.equal(r.runtimeSets[0].model_group, "bf689537-route");
});
test("silent GitHub hand-back waits 10 min, cancels if GitHub responds, or fallback-wakes once if silent", async () => {
  // Case A: GitHub responds before fallback -> cancels ghWatch, zero duplicate wake.
  const a = rig();
  a.schedules = [schedRow()];
  await myPR(a);
  assert.equal(a.schedules[0].status, "paused");
  a.pr = fixture(2, false);
  await a.poll();
  assert.deepEqual(a.resumedCalls, ["gh-pr-7"]);
  assert.equal(a.sent.length, 0);
  assert.equal((await a.run("status")).mine.ghWatching, 1);
  // T+5 min: still inside grace window -> no fallback wake.
  a.clock += 5 * 60000;
  await a.poll();
  assert.equal(a.sent.length, 0);
  assert.equal((await a.run("status")).mine.ghWatching, 1);
  // T+11 min with newer activity -> GitHub responded, clear watch, no wake.
  a.clock += 6 * 60000;
  a.activity = a.clock - 60000;
  await a.poll();
  assert.equal(a.sent.length, 0);
  assert.equal((await a.run("status")).mine.ghWatching, 0);
  assert.equal(a.kv.radar.events[0].kind, "GH_RESPONDED");

  // Case B: GitHub stays completely silent for >= 10 min -> exactly ONE fallback wake.
  const b = rig();
  b.schedules = [schedRow()];
  b.following = true; // Schedule is active again on host after resume!
  await myPR(b);
  b.pr = fixture(2, false);
  await b.poll();
  assert.deepEqual(b.resumedCalls, ["gh-pr-7"]);
  assert.equal(b.sent.length, 0);
  b.clock += 11 * 60000;
  await b.poll();
  assert.equal(b.sent.length, 1);
  assert.equal((await b.run("status")).mine.ghWatching, 0);
  // Next poll must NOT send a second fallback wake.
  b.clock += 15 * 60000;
  await b.poll();
  assert.equal(b.sent.length, 1);

  // Case C: following flag lingered during hand-back so baseline must still capture activity.
  const c = rig();
  c.schedules = [schedRow()];
  c.following = true;
  await myPR(c);
  c.pr = fixture(2, false);
  await c.poll();
  assert.ok(c.item().ghWatch.activity);
  // Activity happens at T+1 min, checked at T+10 min -> MUST recognize as responded (no double wake).
  c.clock += 60000;
  c.activity = c.clock;
  c.clock += 9 * 60000;
  await c.poll();
  assert.equal(c.sent.length, 0);
  assert.equal((await c.run("status")).mine.ghWatching, 0);
  assert.equal(c.kv.radar.events[0].kind, "GH_RESPONDED");

  // Case D: even if w.activity is missing (null), newer activity after hand-back timestamp w.at cancels fallback.
  const d = rig();
  d.schedules = [schedRow()];
  await myPR(d);
  d.pr = fixture(2, false);
  await d.poll();
  d.kv.radar.items[7].ghWatch.activity = null;
  d.clock += 60000;
  d.activity = d.clock;
  d.clock += 9 * 60000;
  await d.poll();
  assert.equal(d.sent.length, 0);
  assert.equal((await d.run("status")).mine.ghWatching, 0);
  assert.equal(d.kv.radar.events[0].kind, "GH_RESPONDED");
});

test("analysisPermission defaults to ask, gates bypassPermissions on capability and confirm, reuses manually upgraded tasks, and never downgrades silently", async () => {
  const r = await analysisRig();
  await r.enable();
  // Without createPermissionMode capability, bypassPermissions is rejected.
  r.tasks.capabilities = async () => ({ createPermissionMode: false });
  await assert.rejects(
    r.run("analysisPermission", { mode: "bypassPermissions" }),
    /PERM_UNSUPPORTED/,
  );
  // With capability, confirmation is required and persists mode.
  r.tasks.capabilities = async () => ({ createPermissionMode: true });
  r.cancel = true;
  await assert.rejects(
    r.run("analysisPermission", { mode: "bypassPermissions" }),
    /CANCEL/,
  );
  r.cancel = false;
  const st = await r.run("analysisPermission", { mode: "bypassPermissions" });
  assert.equal(st.prefs.analysisPermission, "bypassPermissions");

  // Case 1: existing ask task is NOT sent into under bypassPermissions; creates a new -full task.
  let modes = new Map();
  let seq = 0;
  r.tasks.create = async (a) => {
    const id = "t-" + ++seq;
    r.created.push(a);
    r.createdRoute = a.route;
    modes.set(id, a.permissionMode);
    return { taskId: id };
  };
  r.tasks.get = async ({ taskId }) => ({
    taskId,
    permissionMode: modes.get(taskId) || "ask",
    revision: "v1",
    resolvedConfig: r.createdRoute,
  });
  r.tasks.send = async (a) => {
    r.deliveries.push(a);
    return { runId: "run-" + r.deliveries.length, taskId: a.taskId };
  };
  r.kv.radar.acpTask = { model: "model-x", id: "legacy-ask", createKey: "old" };
  modes.set("legacy-ask", "ask");
  await r.poll();
  assert.equal(r.created.length, 1);
  assert.equal(r.created[0].permissionMode, "bypassPermissions");
  assert.ok(r.created[0].requestKey.endsWith("-full"));
  assert.equal(r.deliveries[0].taskId, "t-1");

  // Case 2: manually upgraded task matching bypassPermissions is reused directly without creating another.
  const b = await analysisRig();
  await b.enable();
  b.tasks.capabilities = async () => ({ createPermissionMode: true });
  await b.run("analysisPermission", { mode: "bypassPermissions" });
  b.kv.radar.acpTask = {
    model: "model-x",
    id: "manual-full",
    createKey: "orig",
  };
  b.tasks.get = async ({ taskId }) => ({
    taskId,
    permissionMode: "bypassPermissions",
    revision: "v1",
    resolvedConfig: {
      agentKind: "acp",
      providerId: "acp-plugin:_root__cindy-antigravity-acp:agy",
      model: "model-x",
      effort: "high",
      fastMode: false,
    },
  });
  b.tasks.send = async (a) => {
    b.deliveries.push(a);
    return { runId: "run-full", taskId: a.taskId };
  };
  await b.poll();
  assert.equal(b.created.length, 0);
  assert.equal(b.deliveries[0].taskId, "manual-full");

  // Case 3: switching back to ask creates an ask task instead of sending into a bypassPermissions task.
  await b.run("analysisPermission", { mode: "ask" });
  assert.equal((await b.run("status")).prefs.analysisPermission, "ask");
});
