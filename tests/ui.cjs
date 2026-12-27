const { chromium } = require("playwright-core"),
  fs = require("node:fs"),
  assert = require("node:assert/strict");
const main = fs.readFileSync("plugin/main.js", "utf8");
async function check() {
  const browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    timeout: 12000,
  });
  try {
    for (const [lang, theme, width] of [
      ["zh-CN", "light", 320],
      ["en", "dark", 375],
      ["fr", "light", 320],
      ["zh-CN", "dark", 390],
      ["en", "light", 850],
    ]) {
      const page = await browser.newPage({
        viewport: { width, height: 844 },
        colorScheme: theme,
      });
      page.setDefaultTimeout(7000);
      const errors = [];
      page.on("pageerror", (e) => {
        errors.push(e.message);
        console.error(e.message);
      });
      await page.route("**/*", async (route) => {
        const f = new URL(route.request().url()).pathname.slice(1);
        if (f === "app-context")
          return route.fulfill({
            json: { context: { uiLocale: lang, locale: "zh-CN" } },
          });
        if (f === "agent-models")
          return route.fulfill({
            json: {
              ok: true,
              models: [
                {
                  id: "sample",
                  name: "Sample",
                  agent: "acp",
                  providerId: "acp-plugin:_root__cindy-antigravity-acp:agy",
                },
              ],
            },
          });
        if (f === "wake") return route.fulfill({ json: {} });
        if (f === "kv") {
          if (route.request().method() === "PUT")
            data = route.request().postDataJSON();
          return route.fulfill({ json: data });
        }
        if (f === "engine")
          return route.fulfill({
            contentType: "text/html; charset=utf-8",
            body: "<!doctype html>",
          });
        if (!["ui.css", "panel.js", "panel.html"].includes(f))
          return route.abort();
        await route.fulfill({ path: "plugin/" + f });
      });
      let data = {};
      await page.goto("https://plugin.test/engine");
      await page.evaluate(() => {
        window.cindy = {
          request: async () => (await fetch("/app-context")).json(),
          onHostMessage() {},
          observe: {
            openSession: async ({ sessionId }) => {
              window.openedTask = sessionId;
              return { opened: true };
            },
          },
          tasks: {
            create: async () => {
              throw Error("no live task");
            },
            get() {},
            send() {},
            getRun() {},
            readMessages() {},
          },
          send: async () => ({ ok: true, models: [] }),
          confirm: async () => ({ ok: true, confirmed: !window.fixtureCancel }),
          host: {
            call: async (_, name, args) => {
              const meter = {
                updatedAt: Date.now(),
                usedPercent: 38,
                resetsAt: Date.now() + 600000,
              };
              if (name === "send_to_session") {
                window.mockWakes = (window.mockWakes || 0) + 1;
                window.mockTarget = args.target_session_id;
              }
              const answer = {
                send_to_session: {
                  target_session_id: "demo",
                  wake_kind: "resumed",
                },
                get_provider_group: {
                  providerId: args.providerId,
                  config: null,
                  members: [],
                },
                inspect: {
                  connected: true,
                  topology: "local",
                  providerId: args.providerId,
                  accessKind: "subscription",
                  billingMode:
                    args.agentKind === "acp" ? "quota" : "subscription",
                  quota: {
                    updatedAt: window.fixtureStale
                      ? Date.now() - 901000
                      : Date.now(),
                    status: window.fixtureStale ? "stale" : "available",
                    windows:
                      args.agentKind === "codex"
                        ? [meter]
                        : [
                            {
                              remainingPercent: 62,
                              windowMinutes: 10080,
                              resetsAt: Date.now() + 600000,
                            },
                          ],
                  },
                },
                find_pr_sessions: {
                  sessions:
                    args.pr?.number === 3
                      ? []
                      : args.pr?.number === 4
                        ? [
                            { session_id: "one", title: "First" },
                            { session_id: "two", title: "Second" },
                          ]
                        : [
                            {
                              session_id: "demo",
                              status: "active",
                              title: "Review <title> task · mobile Client CI",
                            },
                          ],
                },
                manage_session_prs: {
                  session_id: "demo",
                  has_more: false,
                  associations: [
                    {
                      owner: "makecindy",
                      repo: "cindy",
                      prNumber: 2,
                      removedAt: null,
                    },
                  ],
                },
                schedule_list: {
                  scope: "local",
                  data: [
                    {
                      id: "gh-pr-2",
                      status: "active",
                      kind: "cron",
                      executionMode: "agent",
                      prTrigger: {
                        url: "https://github.com/makecindy/cindy/pull/2",
                        change: "any",
                      },
                    },
                  ],
                },
                schedule_pause: { paused: true },
                schedule_resume: { resumed: true },
                list_available_models: {
                  choices: [
                    {
                      kind: "custom",
                      name: "Cindy PR · 订阅余量优先",
                      select: { device: "local", model_group: "route-pr" },
                      strategy: "headroom",
                      auto_switch: true,
                      available: true,
                      models: ["Gemini Neon", "GPT-6.3-Astra"],
                      members: [{ member: "m1" }],
                    },
                  ],
                  members: { m1: { billing: "subscription" } },
                },
                get_session_runtime: {
                  session_id: "demo",
                  phase: "completed",
                  active: false,
                  generation: 1,
                  pending: null,
                  fallback_enabled: false,
                  route_source: { kind: "local", managed_by: null },
                  baseline: {
                    harness: "codex",
                    provider_id: "openai",
                    model: "gpt-6.3-astra",
                  },
                },
                set_session_runtime: { status: "next_send", generation: 2 },
                list_tasks: {
                  totalMatching: 0,
                  hasMore: false,
                  tasks: [
                    {
                      id: "demo",
                      section: "inbox",
                      kind: "task",
                      lastActivityAt: "2026-01-01",
                    },
                  ],
                },
                get_task_digest: {
                  session_id: "demo",
                  phase: "finished",
                  queued_count: 0,
                  current_route: {
                    provider_id: "test",
                    model: "test",
                    harness: "codex",
                    source_kind: "local",
                    provider_device_id: "local",
                  },
                },
                get_session_quota: {
                  source: "local",
                  status: "available",
                  updatedAt: Date.now(),
                  windows: [meter],
                },
                get_subscription_usage: {
                  scope: "local",
                  accounts: window.fixtureSubscription
                    ? [
                        {
                          providerId: "test",
                          provider: "openai",
                          accountId: "fixture",
                          status: "connected",
                          usageStatus: "available",
                          updatedAt: Date.now(),
                          windows: [
                            { ...meter, resetsAt: meter.resetsAt / 1000 },
                          ],
                        },
                      ]
                    : [],
                },
              }[name];
              return answer
                ? {
                    content: [
                      { text: JSON.stringify({ ok: true, ...answer }) },
                    ],
                  }
                : { isError: true };
            },
          },
          fetch: async ({ body }) => {
            const list = (...nodes) => ({
              nodes,
              pageInfo: { hasNextPage: false },
            });
            function pr(n) {
              const oid = (n === 2 && window.nextHead ? "c" : "a").repeat(40);
              const held =
                n !== 1 && n !== 3 && !(n === 2 && window.fixtureReleased);
              return {
                state: "OPEN",
                number: n,
                title:
                  n === 1
                    ? "fix(mobile): retain scroll position on refresh"
                    : "fix(desktop): restore the selected tab",
                updatedAt: held ? "2026-01-02" : "2026-01-03",
                timelineItems: list({
                  id: held ? "added" : "removed",
                  createdAt: held ? "2026-01-02" : "2026-01-03",
                  __typename: held ? "LabeledEvent" : "UnlabeledEvent",
                  label: { name: "awaiting-discussion" },
                }),
                headRefOid: oid,
                baseRefOid: "b".repeat(40),
                author: { login: "sample" },
                mergeable: n === 1 ? "CONFLICTING" : "MERGEABLE",
                reviewThreads: list(),
                latestOpinionatedReviews: list(),
                labels: held ? list({ name: "awaiting-discussion" }) : list(),
                commits: list({
                  commit: {
                    oid,
                    statusCheckRollup: { state: "SUCCESS", contexts: list() },
                    checkSuites: list({
                      databaseId: 3,
                      conclusion: held ? "SUCCESS" : "ACTION_REQUIRED",
                      workflowRun: {
                        databaseId: 3,
                        workflow: { name: "client-ci" },
                      },
                    }),
                  },
                }),
              };
            }
            const viewer = { id: "fixture", login: "sample" },
              next = body?.includes("after:");
            return {
              ok: true,
              status: 200,
              body: JSON.stringify(
                body
                  ? {
                      data: {
                        viewer,
                        mine: {
                          issueCount: 7,
                          nodes: [1, 2, 3, 4, 5, 6, 7].map((n) => ({
                            ...pr(n),
                            repository: { nameWithOwner: "makecindy/cindy" },
                          })),
                        },
                        held: { issueCount: 5, nodes: [2, 4, 5, 6, 7].map(pr) },
                        ready: { issueCount: 2, nodes: [1, 3].map(pr) },
                        search: { issueCount: 7 },
                        repository: Object.fromEntries(
                          [1, 2, 3, 4, 5, 6, 7].map((n) => ["p" + n, pr(n)]),
                        ),
                      },
                    }
                  : [],
              ),
            };
          },
        };
      });
      await page.addScriptTag({ content: "(()=>{" + main + "})()" });
      await page.evaluate(
        ({ theme, width }) => {
          document.documentElement.style.colorScheme = theme;
          if (width <= 400)
            window.cindyMobile = {
              onUnread: (fn) => {
                window.__fireUnread = fn;
                fn("tok-1");
              },
              contentRendered: (t) => {
                window.__cleared = t;
              },
            };
          const style = document.createElement("link");
          style.rel = "stylesheet";
          style.href = "ui.css";
          document.head.appendChild(style);
        },
        { theme, width },
      );
      await page.evaluate(async () => {
        document.body.innerHTML = new DOMParser().parseFromString(
          await (await fetch("panel.html")).text(),
          "text/html",
        ).body.innerHTML;
      });
      await page.addScriptTag({ url: "https://plugin.test/panel.js" });
      const zh = lang === "zh-CN",
        expect = async (t) =>
          page
            .getByText(t, { exact: true })
            .first()
            .waitFor({ state: "visible" });
      await expect(zh ? "我的开放 PR" : "My open PRs");
      await expect(zh ? "CI · 待批准" : "CI · Approval needed");
      const totals = async () =>
        assert.deepEqual(
          await page.locator(".counts strong").allTextContents(),
          ["7", "5"],
        );
      await expect(zh ? "待讨论总数" : "Total on hold");
      await totals();
      await page.evaluate(
        () =>
          new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(r)),
          ),
      );
      assert.equal(await page.locator("#status").innerText(), "");
      if (width <= 400)
        assert.equal(await page.evaluate(() => window.__cleared), "tok-1");
      assert.ok(
        await page.evaluate(() => !!localStorage.getItem("radar-board-v1:m:1")),
      );
      const feedback = "https://github.com/armyja/pr-radar-community/issues";
      assert.deepEqual(
        await page
          .locator("#feedback a")
          .evaluateAll((links) => links.map((a) => a.href)),
        [feedback, feedback + "/new/choose"],
      );
      for (const path of [
        feedback + "/new/choose?body=test",
        feedback + "/4",
        "https://github.com/makecindy/cindy/issues/new",
        "https://github.com.evil/",
      ]) {
        assert.equal(await page.evaluate((url) => safeLink(url), path), false);
      }
      const fit = async () =>
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
      await fit();
      assert.equal(
        await page.locator("article a.link").first().getAttribute("href"),
        "https://github.com/makecindy/cindy/pull/1",
      );
      assert.equal(
        await page.locator("article a.link").first().getAttribute("target"),
        null,
      );
      if (process.env.PREVIEW && zh)
        await page.screenshot({
          path: "tests/" + theme + ".png",
          fullPage: true,
        });
      const nav = page.locator("article .taskLink").first();
      assert.equal(
        await page.locator("article").nth(1).locator(".taskLink").count(),
        0,
      );
      assert.equal(
        await nav.locator("span").textContent(),
        "Review <title> task · mobile Client CI",
      );
      assert.equal(await nav.locator("title").count(), 0);
      if (width <= 400) {
        assert.equal(await nav.getAttribute("href"), "cindy://sessions/demo");
        assert.equal(
          await page.evaluate(() => safeLink("cindy://sessions/demo")),
          false,
        );
      } else {
        await nav.click();
        await page.waitForFunction(() => window.openedTask === "demo");
      }
      assert.deepEqual(
        await page
          .locator("article .link")
          .evaluateAll((xs) => xs.map((x) => x.href.split("/").pop())),
        ["1", "3", "2", "4", "5", "6"],
      );
      await page.locator("article .multiTask").first().click();
      await expect("Second");
      assert.equal(
        await page.locator("article").nth(3).locator(".taskLink").count(),
        2,
      );
      assert.ok(!data.radar);
      // Regression: viewer must NOT be clobbered by empty snapshot.viewer on initial Tab 0 load.
      await expect(
        "@sample · " +
          (zh ? "社区工具" : "Community tool") +
          " · " +
          (zh ? "已关注 0" : "Watching 0"),
      );
      await fit();
      await page.getByText(zh ? "下一页" : "Next", { exact: true }).click();
      await expect("2 / 2");
      await totals();
      await fit();
      await page.locator("#tabs button").nth(1).click();
      await expect(
        zh
          ? "输入 PR 编号，或从「我的 PR」添加关注。"
          : "Enter a PR number or follow one from Mine.",
      );
      await page.locator("input").fill("1");
      await page.locator("#view button").first().click();
      await expect(zh ? "暂停" : "Pause");
      assert.equal(
        await page
          .getByText(zh ? "筛查线索" : "Screen", { exact: true })
          .count(),
        0,
      );
      assert.equal(await page.locator("textarea").count(), 0);
      await page.getByText(zh ? "暂停" : "Pause", { exact: true }).click();
      await expect(zh ? "手动暂停" : "Paused");
      await page.locator("#view .bar input").first().fill("2");
      await page.locator("#view button").first().click();
      const select = page.locator("select[aria-label$='#2']");
      await select.waitFor();
      assert.deepEqual(await page.locator(".counts strong").allTextContents(), [
        "2",
        "1",
      ]);
      await select.selectOption({ index: 2 });
      await page
        .getByText(zh ? "选择原任务" : "Choose original task", { exact: true })
        .click();
      if (process.env.PREVIEW && zh && theme === "light")
        await page
          .locator("article")
          .filter({ has: select })
          .screenshot({ path: "tests/choice.png" });
      await page
        .getByText(
          zh ? "确认 · 持续自动跟进" : "Confirm · Continuous follow-up",
          { exact: true },
        )
        .click();
      await expect(zh ? "停止跟进，改为仅提醒" : "Stop and notify only");
      assert.equal(data.radar.items["2"].mode, "continuous");
      await fit();
      await page
        .getByText(zh ? "停止跟进，改为仅提醒" : "Stop and notify only", {
          exact: true,
        })
        .click();
      await expect(
        zh ? "仅角标提醒，不唤醒任务。" : "Badges only. No task wake.",
      );
      assert.equal(data.radar.items["2"].mode, "notify");
      await page.evaluate(() => {
        window.fixtureSubscription = true;
      });
      await page.evaluate(() =>
        request("prefs", { provider: "test", reserve: 40, limit: 3 }),
      );
      await select.selectOption({ index: 3 });
      await page
        .getByText(zh ? "选择原任务" : "Choose original task", { exact: true })
        .click();
      await page
        .getByText(zh ? "确认 · 逐次确认" : "Confirm · Ask each time", {
          exact: true,
        })
        .click();
      await expect(zh ? "停止跟进，改为仅提醒" : "Stop and notify only");
      assert.equal(data.radar.items["2"].mode, "confirm");
      const pr = page.locator("article").filter({ has: select });
      const checkFollow = pr.getByText(zh ? "核对跟进" : "Check follow-up", {
        exact: true,
      });
      await checkFollow.click();
      await pr.locator(".routeResult b").waitFor();
      assert.equal(await pr.locator(".routeResult button").count(), 0);
      await page.evaluate(() => {
        window.fixtureReleased = true;
      });
      await checkFollow.click();
      await expect(zh ? "续接原任务" : "Wake linked task");
      await fit();
      await pr
        .getByText(zh ? "跳过本次" : "Skip this change", { exact: true })
        .click();
      await expect(
        zh ? "已跳过本次，继续观察" : "Skipped. Monitoring continues.",
      );
      assert.equal(await pr.locator(".routeResult button").count(), 0);
      assert.equal(data.radar.items["2"].delivery, "SKIP_EVENT");
      assert.equal(data.radar.ledger.length, 0);
      assert.equal(await page.evaluate(() => window.mockWakes || 0), 0);
      // A later head needs a new decision. Dismiss the prompt once, then
      // double-click the same button. The host here is only a browser fixture.
      await page.evaluate(() => {
        window.nextHead = true;
        window.fixtureCancel = true;
      });
      const wakeButton = pr.getByText(zh ? "续接原任务" : "Wake linked task", {
        exact: true,
      });
      await checkFollow.click();
      await wakeButton.click();
      await pr
        .locator(".routeResult")
        .getByText(zh ? /已取消/ : /Cancelled/)
        .waitFor();
      assert.equal(await page.evaluate(() => window.mockWakes || 0), 0);
      assert.equal(data.radar.ledger.length, 0);
      await page.evaluate(() => {
        window.fixtureCancel = false;
      });
      await checkFollow.click();
      await wakeButton.evaluate((button) => {
        button.click();
        button.click();
      });
      await pr
        .locator(".routeResult")
        .getByText(zh ? "已发往原任务" : "Sent to linked task", { exact: true })
        .waitFor();
      await checkFollow.click();
      await pr.locator(".routeResult b").waitFor();
      assert.equal(await pr.locator(".routeResult button").count(), 0);
      assert.equal(await page.evaluate(() => window.mockWakes), 1);
      assert.equal(await page.evaluate(() => window.mockTarget), "demo");
      assert.equal(data.radar.ledger.length, 1);
      assert.equal(data.radar.items["2"].delivery, "SENT");
      await fit();
      await page.evaluate(async () => {
        await request("off");
        window.fixtureSubscription = false;
        window.fixtureReleased = false;
      });
      await page
        .getByText(zh ? "停止跟进，改为仅提醒" : "Stop and notify only", {
          exact: true,
        })
        .click();
      await expect(
        zh ? "仅角标提醒，不唤醒任务。" : "Badges only. No task wake.",
      );
      await fit();
      // A pending mainline lead still shows its comparison and matching work,
      // and even a legacy record cannot bring the input form back.
      const lead = {
        key: "fixture",
        kind: "BLOCKING",
        path: "apps/mobile/panel.ts",
        line: 8,
        oldLine: 8,
        base: "a".repeat(40),
        head: "b".repeat(40),
        before: "await readFile(file)",
        after: "readFileSync(file)",
        dupes: [45],
      };
      const priorTrunk = data.radar.trunk;
      data.radar.trunk = {
        leads: [
          lead,
          { ...lead, key: "saved", proof: ["one", "two", "three", "four"] },
        ],
      };
      await page.locator("#tabs button").nth(2).click();
      await expect(zh ? "主干找 Bug" : "Find bugs");
      await expect(zh ? "查看旧版复现记录" : "View saved reproduction");
      assert.equal(await page.locator("textarea").count(), 0);
      assert.equal(
        await page
          .getByText(zh ? "记录复现与影响" : "Reproduce & record impact", {
            exact: true,
          })
          .count(),
        0,
      );
      assert.ok(
        (await page.locator("#view").innerText()).includes(
          "readFileSync(file)",
        ),
      );
      assert.ok(await page.locator('#view a[href$="/issues/45"]').count());
      data.radar.trunk = priorTrunk;
      await expect(
        zh ? "开启规则筛查 · 0 token" : "Enable rule checks · 0 tokens",
      );
      await fit();
      await page.locator("#tabs button").last().click();
      await expect(zh ? "2. 我的 PR 自动跟进" : "2. My PR auto-follow");
      await expect(
        zh ? "3. 智能路由兜底（可选）" : "3. Smart route guard (optional)",
      );
      const mineToggle = page.locator(".mineSettings button").first();
      await mineToggle.click();
      await expect(
        zh ? "2. 我的 PR 自动跟进（已开启）" : "2. My PR auto-follow (on)",
      );
      await page
        .getByText(zh ? "选择或刷新智能路由" : "Pick or refresh smart route", {
          exact: true,
        })
        .click();
      await expect(zh ? "开启自动切换" : "Enable auto-switch");
      const routeOpt = await page
        .locator(".routeGuardBox select option")
        .first()
        .textContent();
      assert.ok(routeOpt.includes("Cindy PR · 订阅余量优先"));
      await page
        .getByText(zh ? "开启自动切换" : "Enable auto-switch", { exact: true })
        .click();
      await expect(zh ? "关闭路由托管" : "Stop route guard");
      await page
        .getByText(zh ? "关闭路由托管" : "Stop route guard", { exact: true })
        .click();
      await expect(
        zh ? "3. 智能路由兜底（可选）" : "3. Smart route guard (optional)",
      );
      await mineToggle.click();
      await expect(zh ? "2. 我的 PR 自动跟进" : "2. My PR auto-follow");
      assert.equal(data.radar.mine, undefined);
      await page.locator("#view details > summary").first().click();
      await page.locator("#source").waitFor({ state: "visible" });
      const src = page.locator("#source");
      assert.equal(await src.locator("option").count(), 3);
      await src.selectOption({ index: 2 });
      const acp = page.locator("#acpModel");
      await acp.selectOption({ index: 1 });
      await expect(zh ? "周余量 · 62%" : "Weekly · 62%");
      await page.locator("#refresh").click();
      await page.waitForFunction(
        () => !document.getElementById("view").classList.contains("pulse"),
      );
      assert.equal(await acp.evaluate((el) => el.selectedIndex), 1);
      await expect(zh ? "周余量 · 62%" : "Weekly · 62%");
      await fit();
      if (process.env.PREVIEW && zh && theme === "dark") {
        await page
          .locator("#view article")
          .screenshot({ path: "tests/source.png" });
        await page
          .locator("#feedback")
          .screenshot({ path: "tests/feedback.png" });
      }
      const startAcp = page.getByText(
        zh ? "确认开启 ACP 主干分析" : "Enable ACP mainline analysis",
        { exact: true },
      );
      assert.ok(await startAcp.isEnabled());
      await page.locator("#reserve").fill("62");
      assert.ok(await startAcp.isDisabled());
      await page.locator("#reserve").fill("47");
      await page
        .getByText(zh ? "仅保存额度偏好" : "Save preferences only", {
          exact: true,
        })
        .click();
      await page.waitForFunction(
        () => !document.getElementById("view").classList.contains("pulse"),
      );
      assert.equal(data.antigravity_reserve, 47);
      assert.equal(data.source, "antigravity");
      assert.equal(data.radar.prefs.acpModel, "sample");
      await page.locator("#tabs button").nth(2).click();
      await page
        .getByText(
          zh ? "开启规则筛查 · 0 token" : "Enable rule checks · 0 tokens",
          { exact: true },
        )
        .click();
      await expect(zh ? "暂停主干巡检" : "Pause mainline");
      assert.equal(data.radar.prefs.rulesOnly, true);
      assert.equal(
        await page
          .getByText(
            zh ? "开启规则筛查 · 0 token" : "Enable rule checks · 0 tokens",
            { exact: true },
          )
          .count(),
        0,
      );
      await expect(zh ? "仅规则筛查 · 0 token" : "Rules only · 0 tokens");
      if (process.env.PREVIEW && zh)
        await page.screenshot({
          path: "tests/rules-" + theme + ".png",
          fullPage: true,
        });
      assert.equal(data.radar.prefs.auto, false);
      await page
        .getByText(zh ? "暂停主干巡检" : "Pause mainline", { exact: true })
        .click();
      await expect(
        zh ? "开启规则筛查 · 0 token" : "Enable rule checks · 0 tokens",
      );
      assert.equal(data.radar.prefs.rulesOnly, false);
      await page
        .getByText(zh ? "可选 · 设置 AI 分析 ›" : "Optional AI setup ›", {
          exact: true,
        })
        .click();
      await page.setViewportSize({ width, height: width <= 400 ? 586 : 690 });
      await startAcp.scrollIntoViewIfNeeded();
      const settled = () =>
        page.waitForFunction(
          () => !document.querySelector("#view").classList.contains("pulse"),
        );
      await page.evaluate(() => {
        window.fixtureCancel = true;
      });
      await startAcp.click();
      await settled();
      assert.equal(data.radar.prefs.acpAnalysis || false, false);
      assert.ok(await startAcp.isEnabled());
      assert.ok(
        (await page.locator("#receipt").innerText()).includes(
          zh ? "已取消" : "Cancelled",
        ),
      );
      await page.evaluate(() => {
        window.fixtureCancel = false;
      });
      await startAcp.click();
      await expect(zh ? "停止自动工作" : "Stop automation");
      await settled();
      assert.equal(await startAcp.count(), 0);
      assert.ok(
        (await page.locator("#receipt").innerText()).includes(
          zh ? "已开启" : "enabled",
        ),
      );
      const visible = async (selector) =>
        assert.ok(
          await page.locator(selector).evaluate((el) => {
            const b = el.getBoundingClientRect();
            return b.top >= -1 && b.bottom < window.innerHeight + 1;
          }),
          selector,
        );
      await visible("#activeState h3");
      await visible("#activeState .bar button:first-child");
      if (process.env.PREVIEW && zh)
        await page.screenshot({ path: "tests/enabled-" + theme + ".png" });
      await page.locator("#coverage button").first().click();
      await settled();
      assert.equal(data.radar.prefs.coverage, 2);
      assert.ok(
        (await page.locator("#receipt").innerText()).includes(
          zh ? "行为" : "behavior",
        ),
      );
      await visible("#coverage h3");
      assert.equal(await page.locator("#coverage .scopeRow b.good").count(), 3);
      if (process.env.PREVIEW && zh)
        await page.screenshot({ path: "tests/coverage-" + theme + ".png" });
      await page.evaluate(() => {
        window.fixtureStale = true;
      });
      await page.locator("#refresh").click();
      await settled();
      assert.equal(await startAcp.count(), 0);
      assert.ok(
        (await page.locator("#activeState").innerText()).includes(
          zh ? "超过 15 分钟" : "over 15 minutes",
        ),
      );
      await page.locator("#activeState > button").click();
      await expect(zh ? "确认更改主干分析" : "Apply mainline changes");
      assert.ok(await page.locator("#acpModel").isVisible());
      await page
        .getByText(zh ? "返回当前状态" : "Back to status", { exact: true })
        .click();
      await settled();
      assert.equal(await startAcp.count(), 0);
      await fit();
      assert.equal(data.radar.prefs.acpAnalysis, true);
      assert.equal(data.radar.prefs.acpWakes, false);
      assert.ok(!data.radar.acpTask);
      await page
        .getByText(zh ? "停止自动工作" : "Stop automation", { exact: true })
        .click();
      await settled();
      await expect(zh ? "2. 我的 PR 自动跟进" : "2. My PR auto-follow");
      await fit();
      assert.ok(!data.radar.prefs.coverage);
      assert.deepEqual(errors, []);
      await page.close();
      console.log("PASS", lang, theme, width);
    }
  } finally {
    await browser.close();
  }
}
check().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
