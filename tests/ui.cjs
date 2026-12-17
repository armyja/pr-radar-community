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
          request: async () => ({ context: { locale: "en" } }),
          onHostMessage() {},
          send: async () => ({ ok: true, models: [] }),
          host: { call: async () => ({ isError: true }) },
          fetch: async ({ body }) => {
            const list = (...nodes) => ({
              nodes,
              pageInfo: { hasNextPage: false },
            });
            function pr(n) {
              const held = n === 2;
              return {
                state: "OPEN",
                number: n,
                title:
                  n === 1
                    ? "fix(mobile): retain scroll position on refresh"
                    : "fix(desktop): restore the selected tab",
                updatedAt: "2026-01-02",
                headRefOid: "a".repeat(40),
                baseRefOid: "b".repeat(40),
                author: { login: "sample" },
                mergeable: n === 1 ? "CONFLICTING" : "MERGEABLE",
                reviewThreads: list(),
                latestOpinionatedReviews: list(),
                labels: held ? list({ name: "awaiting-discussion" }) : list(),
                commits: list({
                  commit: {
                    oid: "a".repeat(40),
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
                        search: {
                          nodes: next ? [pr(3)] : [pr(1), pr(2)],
                          issueCount: 7,
                          pageInfo: { hasNextPage: !next, endCursor: "cursor" },
                        },
                        repository: { p1: pr(1), p2: pr(2) },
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
          if (width <= 400) window.cindyMobile = {};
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
      await page.getByText(zh ? "下一页" : "Next", { exact: true }).click();
      await expect("2 / 2");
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
      await page.getByText(zh ? "暂停" : "Pause", { exact: true }).click();
      await expect(zh ? "手动暂停" : "Paused");
      await fit();
      await page.locator("#tabs button").nth(2).click();
      await expect(zh ? "主干巡检已关闭" : "Mainline off");
      await fit();
      await page.locator("#tabs button").last().click();
      await expect(zh ? "自动工作已关闭" : "Automatic work off");
      await fit();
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
