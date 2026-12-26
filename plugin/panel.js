"use strict";
const $ = (id) => document.getElementById(id),
  view = $("view"),
  bc = new BroadcastChannel("radar-v1"),
  pending = new Map();
let cn = false,
  tab = 0,
  page = 1,
  busy = false,
  rev = 0,
  budgetOn = false,
  viewedSource,
  viewedAcpModel,
  unread,
  actionButton,
  lastOptions,
  editing = false,
  advOpen = false,
  receiptTimer;
const t = (z, e) => (cn ? z : e),
  stamp = (time) =>
    time
      ? new Date(time).toLocaleTimeString(cn ? "zh-CN" : "en", {
          hour: "2-digit",
          minute: "2-digit",
        })
      : "—";
const names = {
  SWITCH: ["切换任务与迟到响应", "Task switching and late results"],
  DOUBLE: ["重复点击与发送", "Repeated clicks and sends"],
  SYNC: ["多端同步", "Cross-device sync"],
  RECONNECT: ["断网重连", "Offline and reconnect"],
  WAKE: ["休眠恢复", "Resume after sleep"],
  NO_SIGNAL: ["本轮未发现匹配线索", "No matching leads this round"],
  SKIPPED: ["来源不满足条件，已跳过", "Source ineligible, skipped"],
  UNCHANGED: ["模块已检查，跳过重复分析", "Module already reviewed"],
  REVIEWING: ["等待模块分析结果", "Waiting for module review"],
  STATIC_ONLY: ["已检查，尚无已验证差异", "Checked, no verified difference"],
  DIFFERENCE: ["出现对照差异，待复核", "Difference to verify"],
  NAV: [
    "无法打开，请核对任务关联和查看权限",
    "Unable to open. Check the task association and permission.",
  ],
  notify: ["仅提醒", "Notify only"],
  once: ["只读复核一次", "One read-only recheck"],
  continuous: ["持续自动跟进", "Continuous follow-up"],
  confirm: ["逐次确认", "Ask each time"],
  READY: ["本次可以续接", "Ready for your decision"],
  ARMED: ["等待下一次移标", "Waiting for the next removal"],
  AUTO_PENDING: [
    "已交给自动跟进，等待下一轮复核",
    "Automatic follow-up pending the next check",
  ],
  PAUSED: ["已手动暂停", "Manually paused"],
  UNWATCHED: ["尚未关注，仅查看状态", "Not watched. View only."],
  AUTO_WAIT: [
    "自动观察中，移标时匹配原任务",
    "Auto-watch on. Match original task when hold lifts.",
  ],
  MATCHING: ["正在核对原任务和余量", "Checking original task and quota"],
  MINE_CAP: [
    "部分 PR 未纳入，最多保存 48 条。可移除已结束的关注。",
    "Partial coverage. Up to 48 tracks. Remove finished watches.",
  ],
  NO_TARGET: [
    "移标时没有可用关联任务，本次仅提醒",
    "No active task at release. Notification only.",
  ],
  HOLD_PAUSED_GH: [
    "等待讨论，已暂停 GitHub 跟进",
    "On hold. GitHub follow-up paused.",
  ],
  HANDED_BACK: [
    "标签已移除，已恢复 GitHub 跟进",
    "Hold removed. GitHub follow-up resumed.",
  ],
  ROUTE_SWITCHED: [
    "已切换到智能路由托管",
    "Switched task to smart route",
  ],
  ROUTE_GONE: [
    "所选智能路由已失效或不可用，请重新选择",
    "Selected smart route is missing or unavailable. Pick another.",
  ],
  ROUTES_READ: [
    "无法读取智能路由，请检查 control 权限",
    "Could not read smart routes. Check control permission.",
  ],
  MODEL_LOW: ["原模型额度已耗尽", "Model quota exhausted"],
  MODEL_UNAVAILABLE: ["原模型不可用", "Model unavailable"],
  MANUAL_ROUTE: ["已手动切到智能路由", "Bound to smart route"],
  SCHEDULE_LIST: [
    "无法读取本机调度列表，请检查调度权限",
    "Could not read local schedules. Check scheduler permission.",
  ],
  SCHEDULE_PAUSE: [
    "暂停原 GitHub 跟进失败，请检查调度权限",
    "Could not pause GitHub follow-up. Check scheduler permission.",
  ],
  SCHEDULE_RESUME: [
    "恢复原 GitHub 跟进失败，请检查调度权限",
    "Could not resume GitHub follow-up. Check scheduler permission.",
  ],
  NOTIFY: ["仅提醒，不唤醒任务", "Notify only. No task wake."],
  UNCHANGED_PR: ["还没有新变化", "No new changes"],
  SKIP_EVENT: ["已跳过本次，继续观察", "Skipped. Monitoring continues."],
  SCOPE: [
    "仅可查看本人或已关注的 PR",
    "Only owned or watched PRs are available",
  ],
  PARTIAL: [
    "提交或检查信息不全，暂缓判断",
    "Incomplete head or checks. Decision deferred.",
  ],
  ENDED: ["跟进已结束", "Follow-up ended"],
  UNAVAILABLE: ["暂时无法核实，请重新核对", "Unable to verify. Check again."],
  COMPETING: [
    "已有跟进或多个关联。保留原跟进，巡检可选仅提醒。",
    "Another watcher or multiple associations. Keep the original watcher and use notify only.",
  ],
  SOURCE: [
    "来源或账号不一致。请核对原任务引擎和余量来源。",
    "Source or account mismatch. Check the task route and budget.",
  ],
  GH_RESPONDED: [
    "GitHub 跟进已响应，无需兜底唤醒",
    "GitHub follow-up responded. No fallback wake needed.",
  ],
  QUOTA_OFF: ["如需兜底唤醒，请在「设置」高级里配置额度", "Configure quota under Settings to enable fallback wakes"],
  GROUP: [
    "供应组可能切换账户，已阻止",
    "Account switching is possible. Blocked.",
  ],
  DISCONNECTED: ["未连接本机订阅", "No connected local subscription"],
  ACP_FAILED: [
    "主干分析未完成，未自动重发",
    "Analysis failed, no automatic retry",
  ],
  ACP_UNSUPPORTED: [
    "当前宿主未提供任务权限，请核对插件授权",
    "Task access unavailable. Check plugin approval.",
  ],
  ACP_RUNNING: ["主干分析已投递，等待结果", "Waiting for the analysis result"],
  ACP_LOCK: [
    "投递待核实，已停止新分析。请检查 Cindy PR Radar · Mainline 任务。",
    "Delivery uncertain. Check Cindy PR Radar · Mainline. Further sends paused.",
  ],
  ACP_DONE: ["分析已返回", "Analysis received"],
  ACP_QUOTA: [
    "已发现 ACP，无法核验订阅余量",
    "ACP detected. No verifiable subscription quota.",
  ],
  ACP_UNKNOWN: [
    "缺少可验证的 ACP 订阅及余量，不使用 Gemini API",
    "No verified ACP subscription and quota. Gemini API excluded.",
  ],
  ACP_STALE: [
    "宿主缓存已超过 15 分钟未更新，暂不消耗额度。等宿主自动刷新后再试。",
    "Host quota cache is over 15 minutes old. Spending paused until the host refreshes.",
  ],
  ACP_RESET: [
    "重置时间缺失或已到期，暂不自动使用。",
    "Reset time missing or expired. Automatic use blocked.",
  ],
  PERM_UNSUPPORTED: [
    "当前 Cindy 版本不支持自定义任务权限，保持「询问」。",
    "This Cindy host does not support custom task permissions. Staying on Ask.",
  ],
  REVIEW: ["当前提交人审变化", "Review on current head"],
  CONFLICT: ["出现冲突", "Conflict detected"],
  CI: ["CI 失败或受阻", "CI failed or blocked"],
  RECEIPT: [
    "投递待核实，已锁定。核对原任务后重新关联。",
    "Delivery uncertain. Inspect the original task before relinking.",
  ],
  UNVERIFIED: ["未确认移标，继续观察", "Removal unverified. Monitoring."],
  INCOMPLETE: ["标签不完整，已阻止", "Incomplete labels. Blocked."],
  EXPIRED: ["待办已过期，请人工复核", "Expired. Review manually."],
  DRAFT: ["草稿，暂停投递", "Draft. Delivery paused."],
  ACTION_REQUIRED: ["待批准", "Approval needed"],
  SUCCESS: ["通过", "Passed"],
  FAILURE: ["失败", "Failed"],
  PENDING: ["进行中", "Pending"],
  IN_PROGRESS: ["进行中", "Running"],
  QUEUED: ["已排队", "Queued"],
  UNKNOWN: ["未知", "Unknown"],
  HOLD: ["等待讨论", "Discussion hold"],
  REMOVED: ["已移除等待标签，仍需评审", "Hold lifted, review separately"],
  HEAD: ["新提交", "New head"],
  CHANGE: ["检查或评审变化", "Check or review changed"],
  CLOSED: ["已关闭", "Closed"],
  MERGED: ["已合并", "Merged"],
  SENT: ["已发往原任务", "Sent to linked task"],
  FINDING: ["新线索", "New lead"],
  TRIAGED: ["已分级", "Triaged"],
  LIFECYCLE: ["重复监听或计时", "Listener or timer lifetime"],
  BLOCKING: ["同步操作卡顿", "Blocking operation"],
  GUARD: ["取消或提前返回变化", "Changed guard or cancellation"],
  THREAD: ["未解决反馈", "Unresolved review"],
  TEST: ["测试失败", "Failing test"],
  infra: ["可能为基础设施", "Possible infrastructure issue"],
  repro: ["优先复现", "Reproduce first"],
  uncertain: ["证据不足", "Inconclusive"],
  REFRESH: ["状态已更新，请刷新", "Data changed. Refresh first."],
  QUOTA: ["余量未知、过期或触及预留", "Quota unknown, stale or at reserve"],
  COOLDOWN: ["冷却中或已处理", "Cooling down or already handled"],
  LIMIT: ["核对预算或等待额度恢复", "Check budget or wait for capacity"],
  MODEL: ["当前没有匹配的模型", "No matching model"],
  LINK: ["需要已关联且未绑定的本机任务", "Choose an unused linked local task"],
  TASK: ["任务未空闲或路线不明确", "Task busy or route uncertain"],
  ROUTE: ["任务路线变更或无法核实", "Route changed or unverified"],
  BUSY: ["普通任务优先", "Yielding to other tasks"],
  LOGIN: [
    "请在执行电脑连接 GitHub CLI 或在插件详情配置只读备用凭据。",
    "Connect GitHub CLI on the host or add a read-only fallback in plugin details.",
  ],
  RATE: [
    "GitHub 限流或权限不足，稍后刷新",
    "GitHub access limited. Retry later.",
  ],
  ACCOUNT: [
    "GitHub 账号已变化，已停用原账号的自动处理。请切回原账号。",
    "Account changed. Switch back to resume.",
  ],
  CAP: [
    "已关注或达到上限（手动 24 条，共 48 条）",
    "Already followed or at limit (24 manual, 48 total)",
  ],
  STALE: ["已暂停或提交发生变化，请刷新", "Paused or head changed. Refresh."],
  NUMBER: ["请输入有效 PR 编号", "Enter a valid PR number"],
  TIMEOUT: [
    "未收到回执，请刷新核对，勿重复操作",
    "No receipt. Refresh before taking further action.",
  ],
  PROOF: [
    "需要四项不同的复现记录，每项至少四个字符",
    "Four distinct evidence fields of at least four characters required",
  ],
  CANCEL: ["已取消", "Cancelled"],
  FULL: [
    "本地空间不足，请清理已结束的关注",
    "Storage full. Remove finished watches.",
  ],
  DETACHED: [
    "为避免重复跟进，已解除任务关联",
    "Task unlinked to prevent competing work",
  ],
  EXCLUSIVE: [
    "仅限无其他跟进、单一 PR 的空闲专用任务",
    "Use a dedicated idle task with a single PR and no other watcher",
  ],
  DUPLICATE: ["已处理或有疑似重复", "Processed or possible duplicate"],
};
const label = (k) => (names[k] ? t(...names[k]) : k || "—");
function el(p, tag, text, cls) {
  const x = document.createElement(tag);
  if (text != null) x.textContent = text;
  if (cls) x.className = cls;
  p.append(x);
  return x;
}
const feedback = "https://github.com/armyja/pr-radar-community/issues";
function safeLink(url) {
  return (
    url === feedback ||
    url === feedback + "/new/choose" ||
    (/^https:\/\/github\.com\/makecindy\/cindy\/(?:pull\/\d+(?:\/files)?|issues\/\d+|actions\/runs\/\d+|commit\/[0-9a-f]{40}|blob\/[0-9a-f]{40}\/[\w.%/()!~'*-]+#L\d+)$/.test(
      url,
    ) &&
      !url.includes("/../"))
  );
}
function link(p, title, url, cls) {
  if (!safeLink(url)) return el(p, "span", title);
  const x = el(p, "a", title, cls);
  x.href = url;
  x.rel = "noopener noreferrer";
  return x;
}
function btn(p, text, fn, cls) {
  const x = el(p, "button", text, cls);
  x.onclick = () => run(fn, x);
  return x;
}
function bar(p, cls = "") {
  return el(p, "div", null, "bar " + cls);
}
function field(p, l, v, type = "text") {
  const x = el(el(p, "label", l), "input");
  x.type = type;
  x.value = v;
  return x;
}
function details(p, title) {
  const x = el(p, "details");
  el(x, "summary", title);
  return x;
}
function say(s = "", failure = false) {
  $("status").textContent = s;
  $("status").className = failure ? "error" : "";
}
function flash(message, warning = false) {
  const node = $("receipt");
  clearTimeout(receiptTimer);
  node.className = warning ? "warn" : "";
  node.textContent = message;
  node.hidden = false;
  receiptTimer = setTimeout(() => {
    node.hidden = true;
  }, 4500);
}
const loadingTexts = () => [
  t("核对中…", "Checking…"),
  t("正在读取 PR…", "Loading PRs…"),
  t("更新中…", "Updating…"),
  "核对中…",
  "Checking…",
  "正在读取 PR…",
  "Loading PRs…",
  "更新中…",
  "Updating…",
];
function clearLoading() {
  if (loadingTexts().includes($("status").textContent)) say();
}
function ackUnread() {
  if (unread == null) return;
  const token = unread;
  unread = null;
  requestAnimationFrame(() => window.cindyMobile?.contentRendered?.(token));
}
function cacheKey(targetTab, targetPage) {
  return "radar-board-v1:" + (targetTab === 1 ? "w" : "m") + ":" + targetPage;
}
function readBoardCache(targetTab, targetPage) {
  if (targetTab >= 2) return null;
  try {
    const raw = localStorage.getItem(cacheKey(targetTab, targetPage));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && Array.isArray(parsed.rows) && parsed.prefs ? parsed : null;
  } catch {
    return null;
  }
}
function writeBoardCache(targetTab, targetPage, data) {
  if (targetTab >= 2 || data?.mismatch) return;
  try {
    localStorage.setItem(
      cacheKey(targetTab, targetPage),
      JSON.stringify({
        viewer: data.viewer,
        enabled: data.enabled,
        total: data.total,
        heldTotal: data.heldTotal,
        lastPoll: data.lastPoll,
        lastIssue: data.lastIssue,
        prefs: data.prefs,
        events: (data.events || []).slice(0, 6),
        rows: data.rows,
        cachedAt: Date.now(),
      }),
    );
  } catch {}
}
async function run(fn, button) {
  if (busy) return;
  busy = true;
  actionButton = button;
  view.classList.add("pulse");
  say(t("核对中…", "Checking…"));
  try {
    await fn();
    clearLoading();
  } catch (e) {
    const failure =
      e.message === "CANCEL"
        ? t("已取消，设置未变", "Cancelled. No changes.")
        : label(e.message) + " · " + t("刷新后核对", "Refresh to check");
    say(failure, true);
    flash(failure, true);
  } finally {
    view.classList.remove("pulse");
    busy = false;
    actionButton = null;
  }
}
function request(op, data = {}) {
  const requestId =
    Date.now().toString(36) + Math.random().toString(36).slice(2);
  const payload = { type: "ask", op, requestId, revision: rev, ...data };
  return new Promise((resolve, reject) => {
    const send = () => bc.postMessage(payload);
    const retry = [
      "board",
      "options",
      "links",
      "brief",
      "status",
      "related",
      "routes",
    ].includes(op)
      ? setInterval(send, 1500)
      : null;
    const done = (r) => {
      clearInterval(retry);
      clearTimeout(timer);
      pending.delete(requestId);
      if (r.error) return reject(Error(r.error));
      if (r.value?.revision != null) rev = r.value.revision;
      resolve(r.value);
    };
    const timer = setTimeout(
      () => done({ error: "TIMEOUT" }),
      ["manual", "routeAct"].includes(op) ? 160000 : 90000,
    );
    pending.set(requestId, done);
    send();
  });
}
bc.onmessage = ({ data: r }) => {
  if (r.type === "answer") pending.get(r.requestId)?.(r);
  if (r.type === "language") run(init);
};
function renderTabs() {
  $("tabs").replaceChildren();
  [
    t("我的 PR", "Mine"),
    t("已关注", "Watching"),
    t("主干找 Bug", "Find bugs"),
    t("设置", "Settings"),
  ].forEach((x, k) =>
    btn(
      $("tabs"),
      x,
      async () => {
        editing = false;
        advOpen = false;
        viewedSource = viewedAcpModel = undefined;
        tab = [0, 1, 3, 2][k];
        page = 1;
        await refresh();
      },
      tab === [0, 1, 3, 2][k] ? "active" : "",
    ),
  );
}
function focusReceipt(op) {
  const target = $(op === "coverage" ? "coverage" : "activeState") || $("view");
  if (target) {
    target.scrollIntoView({ block: "nearest", behavior: "instant" });
  }
}
async function update(op, data = {}) {
  const feedback = {
    mine: data.enabled
      ? t("已开启我的 PR 自动跟进", "My PR auto-follow enabled")
      : t(
          "已关闭我的 PR 自动跟进，保留手动设置",
          "Auto-follow off. Manual settings kept.",
        ),
    takeover: data.enabled
      ? t(
          "已开启等待讨论自动暂停 / 移标自动恢复 GitHub 跟进",
          "Auto-pause on hold and resume on release enabled",
        )
      : t("已关闭等待讨论接管", "Hold takeover disabled"),
    restoreFollows: t(
      "已恢复本插件暂停的 GitHub 跟进",
      "Paused GitHub follow-ups restored",
    ),
    routeGuard: data.enabled
      ? t("已开启智能路由托管", "Smart route guard enabled")
      : t("已关闭智能路由托管", "Smart route guard disabled"),
    applyRoute: t(
      "已检查并切换符合条件的 PR 任务",
      "Checked and bound eligible PR tasks",
    ),
    rulesOnly: t("规则筛查已开启 · 0 token", "Rule checks enabled · 0 tokens"),
    acpAnalysis: t("ACP 主干分析已开启", "ACP mainline analysis enabled"),
    acpWakes: t("已开启兜底唤醒额度", "Fallback wake quota enabled"),
    prefs: t("AI 已开启", "AI enabled"),
    off: t("自动工作已停止", "Automation stopped"),
    stopTrunk: t("主干巡检已暂停", "Mainline paused"),
    coverage: [
      t("已切回仅增量", "Recent changes only"),
      t("已开启深度巡检", "Deep review enabled"),
      t(
        "增量、深度和行为巡检已开启",
        "Recent, deep and behavior checks enabled",
      ),
    ][data.level],
    saveBudget: t("已保存额度偏好", "Preferences saved"),
  }[op];
  const button = actionButton;
  const prior = button?.textContent;
  if (feedback && button) {
    button.disabled = true;
    button.textContent = t("正在处理…", "Working…");
    button.setAttribute("aria-busy", "true");
  }
  let result;
  try {
    result = await request(op, data);
  } finally {
    if (feedback && button?.isConnected) {
      button.disabled = false;
      button.textContent = prior;
      button.removeAttribute("aria-busy");
    }
  }
  viewedSource = viewedAcpModel = undefined;
  editing = false;
  if (feedback && result?.prefs && lastOptions && tab >= 2) {
    // A confirmed write has its own receipt. Do not depend on a later provider refresh for visible success.
    flash(feedback);
    const d = { ...lastOptions, ...result, checking: true };
    view.replaceChildren();
    if (tab === 2) budgetPanel(d);
    else mainline(d);
    focusReceipt(op);
    try {
      await refresh();
    } catch {
      say(
        t("已保存。实时状态暂未刷新。", "Saved. Live status needs refresh."),
        true,
      );
      flash(feedback + t(" · 实时状态待刷新", " · Refresh for live status"));
    }
    focusReceipt(op);
    return;
  }
  await refresh();
  if (feedback) flash(feedback);
}
function select(p, items) {
  const x = el(p, "select");
  for (const item of items) el(x, "option", item);
  return x;
}
function checklist(root, text) {
  root.replaceChildren();
  el(root, "h3", t("修复与验证清单", "Repair & verification"));
  const x = el(root, "textarea");
  x.readOnly = true;
  x.value = text;
  x.rows = 10;
  btn(
    root,
    t("选中清单，在原任务中粘贴", "Select to copy into original task"),
    async () => {
      x.focus();
      x.select();
      try {
        await navigator.clipboard.writeText(text);
        say(t("已复制", "Copied"));
      } catch {
        say(t("请复制选中文字", "Copy selected text"));
      }
    },
  );
}
function evidence(p, r, i) {
  const n = r.n,
    f = i.finding;
  const a = el(p, "div", null, "case");
  el(
    a,
    "h3",
    label(f.kind) +
      " · " +
      (i.confirmed
        ? t("已人工复现", "User reproduced")
        : t("待核实", "Unverified")),
  );
  el(a, "p", [f.path, f.delta, f.job].filter(Boolean).join(" · "));
  link(a, t("查看本次改动 ↗", "Inspect changes ↗"), r.url + "/files");
  const steps = {
    LIFECYCLE: t(
      "反复打开、退出同一页面，比较事件次数和退出后回调。",
      "Reopen and exit repeatedly. Compare event counts and late callbacks.",
    ),
    BLOCKING: t(
      "使用相同大文件，比较首帧耗时、交互延迟和重复操作的中位数。",
      "Compare median first paint and interaction latency with the same large input.",
    ),
    GUARD: t(
      "对照空输入、取消和连续提交，核对是否残留或重复写入。",
      "Compare empty input, cancellation and rapid submits for stale or duplicate writes.",
    ),
    THREAD: t(
      "从未解决线程提取最小输入，分别对照基线和当前提交。",
      "Use the minimal case from the thread on base and head.",
    ),
    TEST: t(
      "定位首个失败断言，相同环境分别跑基线和当前提交，排除偶发超时。",
      "Isolate the first failing assertion. Compare both revisions and rule out flakes.",
    ),
  };
  el(a, "p", steps[f.kind]);
  el(a, "code", "base " + r.base.slice(0, 8) + " → " + r.head.slice(0, 8));
  el(
    a,
    "p",
    f.dupes.length
      ? t("疑似重复，已跳过模型", "Possible matches. Model skipped.")
      : t("未见关键词命中，仍需人工查重", "No keyword match. Verify manually."),
  );
  for (const d of f.dupes)
    link(a, "#" + d + " ↗ ", "https://github.com/makecindy/cindy/issues/" + d);
  if (f.result || f.spent)
    el(
      a,
      "p",
      f.result
        ? label(f.result)
        : t("已扣份，结果未确认", "Reserved, result unconfirmed"),
    );
  if (i.confirmed) {
    btn(a, t("读取修复清单", "Open checklist"), async () =>
      checklist(a, await request("brief", { n })),
    );
    return;
  }
  if (!f.spent && !f.dupes.length)
    btn(a, t("单次划拨…", "Allocate once…"), async () => {
      const { list } = await request("options");
      if (!list.length) throw Error("MODEL");
      const box = el(a, "div");
      const sel = select(
        box,
        list.map(
          (m) =>
            m.label +
            " · " +
            m.provider +
            (m.native ? "" : t(" · 模拟", " · simulated")),
        ),
      );
      el(
        box,
        "p",
        t(
          "手动独立预算，每 24 小时至多一次。会占用总份数，可能付费。模拟决策消耗更多。",
          "Separate manual allocation, once per day within total units. May incur charges. Simulation uses more tokens.",
        ),
      );
      btn(box, t("核对并确认", "Review allocation"), () =>
        update("manual", { n, key: f.key, model: list[sel.selectedIndex] }),
      );
    });
  const b = details(a, t("记录复现并生成清单", "Record reproduction"));
  const fields = [
    t("复现步骤与环境", "Steps and environment"),
    t("当前提交的实测结果", "Observed on head"),
    t("同条件基线结果", "Control on base"),
    t("影响范围与查重结论", "Impact and duplicate check"),
  ].map((l) => {
    const x = el(el(b, "label", l), "textarea");
    x.maxLength = 160;
    return x;
  });
  el(
    b,
    "p",
    t(
      "仅本机保存，不含秘密。确认后仍需手动交给原任务。",
      "Saved locally. Exclude secrets. Hand off manually.",
    ),
  );
  btn(b, t("确认复现", "Confirm reproduction"), async () =>
    checklist(
      a,
      await request("proof", {
        n,
        key: f.key,
        fields: fields.map((x) => x.value),
      }),
    ),
  );
}
function taskShortcut(parent, n, task, after) {
  if (
    !task ||
    typeof task.id !== "string" ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(task.id)
  )
    return;
  const title = task.title || task.id.slice(0, 8);
  const name = (task.archived ? t("已归档 · ", "Archived · ") : "") + title;
  const open = t("打开任务", "Open task");
  let x;
  if (window.cindyMobile) {
    x = el(parent, "a", null, "taskLink");
    x.href = "cindy://sessions/" + task.id;
  } else {
    x = btn(
      parent,
      "",
      () => request("openLinked", { n, id: task.id, after }),
      "taskLink",
    );
  }
  el(x, "b", open);
  el(x, "span", name);
  el(x, "b", "›");
  x.title = name;
  x.setAttribute("aria-label", open + " · " + name);
}
function relatedTasks(a, r) {
  if (r.linkedTaskCount === 0 && !r.moreTasks) return;
  const group = el(a, "div", null, "related");
  if (r.relatedTask) return taskShortcut(group, r.n, r.relatedTask);
  const load = async (after) => {
    const { list, next } = await request("related", { n: r.n, after });
    group.replaceChildren();
    if (!list.length) el(group, "p", t("未找到关联任务", "No linked task"));
    for (const task of list) taskShortcut(group, r.n, task, after);
    if (next) btn(group, t("更多任务", "More tasks"), () => load(next));
    if (after) btn(group, t("回到首批任务", "First tasks"), () => load());
  };
  btn(
    group,
    r.linkedTaskCount == null
      ? t("重查关联任务", "Retry task lookup")
      : t("查看关联任务", "Linked tasks") +
          " · " +
          r.linkedTaskCount +
          (r.moreTasks ? "+" : "") +
          " ›",
    () => load(),
    "multiTask",
  );
}
function routeControl(a, actions, n) {
  const box = el(a, "div", null, "routeResult");
  box.setAttribute("aria-live", "polite");
  box.hidden = true;
  const probe = btn(actions, t("核对跟进", "Check follow-up"), () => check());
  async function check(action, ref) {
    box.hidden = false;
    box.replaceChildren();
    probe.disabled = true;
    const stage = action
      ? t("等待确认并复核…", "Confirming and rechecking…")
      : t("正在核对跟进…", "Checking follow-up…");
    probe.textContent = stage;
    el(box, "p", stage);
    try {
      const v = await request(action ? "routeAct" : "route", {
        n,
        action,
        ref,
      });
      box.replaceChildren();
      const f = v.facts;
      el(box, "b", label(v.st), v.gv || v.st === "READY" ? "good" : "warn");
      if (f) {
        el(
          box,
          "p",
          [
            f.h,
            "CI · " + label(f.ci),
            t("人审通过 ", "Approvals ") + f.approvals,
            t("要求修改 ", "Changes ") + f.changes,
            t("未解决 ", "Threads ") + f.threads,
            f.conflict === null
              ? t("冲突未知", "Merge unknown")
              : f.conflict
                ? t("有冲突", "Conflict")
                : t("无冲突", "No conflict"),
            f.why && label(f.why),
          ]
            .filter(Boolean)
            .join(" · "),
        );
      }
      if (v.st === "QUEUED")
        el(
          box,
          "p",
          t("尚未确认任务开始，不会重复发送。", "Start unverified. No resend."),
        );
      if (v.st === "SENT")
        el(
          box,
          "p",
          t(
            "原任务已受理，请在任务中查看处理结果。",
            "Accepted. Open the linked task to check progress.",
          ),
        );
      if (v.ref && v.acts.length) {
        el(
          box,
          "p",
          t(
            "移标不代表批准。续接占用一份额度，跳过不扣份数。",
            "Removal is not approval. A wake costs one unit. Skipping is free.",
          ),
        );
        const buttons = bar(box);
        if (v.acts.includes("w"))
          btn(
            buttons,
            t("续接原任务", "Wake linked task"),
            () => check("w", v.ref),
            "primary",
          );
        if (v.acts.includes("s"))
          btn(buttons, t("跳过本次", "Skip this change"), () =>
            check("s", v.ref),
          );
      }
      if (action) {
        for (const stale of a.querySelectorAll(".oldProgress")) stale.remove();
        flash(label(v.st), !v.gv);
      }
    } catch (e) {
      box.replaceChildren();
      el(
        box,
        "p",
        label(e.message) + " · " + t("请重新核对跟进", "Check follow-up again"),
        "warn",
      );
      throw e;
    } finally {
      probe.disabled = false;
      probe.textContent = t("核对跟进", "Check follow-up");
    }
  }
}
function row(r) {
  const n = r.n,
    i = r.track,
    a = el(view, "article"),
    closed = r.state !== "OPEN";
  link(a, "#" + n + "  " + r.title + " ↗", r.url, "link");
  if ("linkedTaskCount" in r) relatedTasks(a, r);
  const tags = el(a, "div", null, "tags"),
    tag = (x, c) => el(tags, "span", x, c);
  if (closed) tag(label(r.state));
  else if (i?.fromMine) tag(t("自动观察", "Auto-watch"), "good");
  if (i?.manual) tag(t("手动暂停", "Paused"), "warn");
  if (r.held) tag(label("HOLD"), "warn");
  if (r.uncertain || r.partial) tag(t("数据不全", "Partial"), "warn");
  if (r.draft) tag(t("草稿", "Draft"));
  tag("CI · " + label(r.ci.state), r.ci.state === "SUCCESS" ? "good" : "warn");
  if (r.merge === "CONFLICTING") tag(t("有冲突", "Conflict"), "warn");
  else if (r.merge === "UNKNOWN") tag(t("冲突未知", "Merge unknown"));
  tag(t("人审通过 ", "Approvals ") + r.approves);
  if (r.changes) tag(t("要求修改 ", "Changes ") + r.changes, "warn");
  tag(t("未解决 ", "Open threads ") + r.threads, r.threads ? "warn" : "");
  const info = details(
    a,
    r.head.slice(0, 8) + " · " + t("工作流与评审", "Workflows & reviews"),
  );
  if (!r.ci.flows.some((f) => f.name === "client-ci"))
    el(info, "p", t("未见 client-ci", "client-ci not observed"));
  for (const f of r.ci.flows) {
    const p = el(info, "p");
    if (Number.isSafeInteger(f.run))
      link(
        p,
        f.name + " ↗",
        "https://github.com/makecindy/cindy/actions/runs/" + f.run,
      );
    else el(p, "span", f.name);
    el(p, "span", " · " + label(f.state));
  }
  el(
    info,
    "p",
    t("仓库规则 ", "Repository ") +
      (r.decision || "—") +
      " · " +
      t("旧提交人审 ", "Earlier reviews ") +
      r.old +
      " · " +
      t("过时未解决 ", "Outdated open ") +
      r.outdated,
  );
  el(
    info,
    "p",
    t(
      "人审仅统计当前提交的非作者个人评审。CI 通过或移除标签都不代表获批。",
      "Only non-author human opinions on this head count. Passing checks or losing the label is not approval.",
    ),
  );
  const actions = bar(a);
  if (!i?.fromMine) routeControl(a, actions, n);
  if (!i) {
    if (!closed)
      btn(actions, t("＋ 关注", "＋ Follow"), async () => {
        await request("watch", { n });
        tab = 1;
        page = 1;
        await refresh();
      });
    return;
  }
  if (!closed)
    btn(actions, i.manual ? t("继续观察", "Resume") : t("暂停", "Pause"), () =>
      update(i.manual ? "resume" : "pause", { n }),
    );
  if (i.problem && (!i.fromMine || i.problem !== "QUOTA_OFF"))
    el(a, "p", label(i.problem), "warn oldProgress");
  if (!closed && !i.manual && !r.held && !r.uncertain && !r.draft) {
    btn(actions, t("筛查线索", "Screen"), async () => {
      await update("check", { n });
      say(
        t(
          "已检查，未列出线索时请核对数据完整性和 CI。",
          "Checked. If no lead appears, check completeness and CI.",
        ),
      );
    });
    if (i.finding) evidence(a, r, i);
  }
  if (i.pending)
    el(
      a,
      "p",
      i.mode === "confirm"
        ? t(
            "有新变化，点「核对跟进」决定是否续接。",
            "New change. Check follow-up to decide.",
          )
        : t("等待复核额度与空闲状态", "Waiting for quota and idle task"),
      "oldProgress",
    );
  if (i.delivery)
    el(
      a,
      "p",
      t("上次处理 · ", "Last outcome · ") + label(i.delivery),
      "oldProgress",
    );
  if (i.fromMine) {
    if (i.progress)
      el(
        a,
        "p",
        t("最后进展 ", "Latest ") +
          stamp(i.progress.time) +
          " · " +
          label(i.progress.kind),
        "oldProgress",
      );
    return;
  }
  const manage = el(a, "section", null, "line");
  if (!closed) {
    el(
      manage,
      "b",
      t("移除等待讨论标签后", "After discussion hold") + " · " + label(i.mode),
    );
    if (i.progress)
      el(
        manage,
        "p",
        t("最后进展 ", "Latest ") +
          stamp(i.progress.time) +
          " · " +
          label(i.progress.kind),
        "oldProgress",
      );
    if (i.fromMine && !i.bound) {
      el(
        manage,
        "p",
        i.manual
          ? t("手动暂停", "Paused")
          : !budgetOn
            ? label("QUOTA_OFF")
            : i.pending
              ? label("MATCHING")
              : label("AUTO_WAIT"),
        "oldProgress",
      );
      btn(manage, t("改为仅提醒", "Switch to notify only"), () =>
        update("unbind", { n }),
      );
    }
    if (i.bound) {
      el(
        manage,
        "p",
        i.engine +
          " · " +
          i.provider +
          " · " +
          (i.manual
            ? t("手动暂停", "Paused")
            : !budgetOn
              ? label("QUOTA_OFF")
              : r.held
                ? t("等待移标", "Waiting for removal")
                : i.pending
                  ? label(i.reason)
                  : i.active
                    ? t("持续观察实质变化", "Watching for changes")
                    : t("等待下一次移标", "Armed for next removal")),
        "oldProgress",
      );
      btn(manage, t("停止跟进，改为仅提醒", "Stop and notify only"), () =>
        update("unbind", { n }),
      );
    }
    if (!i.manual) {
      const modes = i.fromMine
        ? ["AUTO_WAIT", "notify", "once", "continuous", "confirm"]
        : ["notify", "once", "continuous", "confirm"];
      const x = select(manage, modes.map(label));
      x.setAttribute("aria-label", t("移标后", "After release") + " #" + n);
      x.selectedIndex = i.fromMine ? 0 : Math.max(0, modes.indexOf(i.mode));
      const controls = el(manage, "div");
      const show = () => {
        controls.replaceChildren();
        const mode = modes[x.selectedIndex];
        if (mode === "AUTO_WAIT") return;
        if (mode === "notify") {
          if (i.fromMine || i.bound) {
            btn(controls, t("确认仅提醒", "Confirm notifications only"), () =>
              update("unbind", { n }),
            );
            return;
          }
          if (!i.bound)
            el(
              controls,
              "p",
              t("仅角标提醒，不唤醒任务。", "Badges only. No task wake."),
            );
          return;
        }
        el(
          controls,
          "p",
          mode === "confirm"
            ? t(
                "移标或之后有实质变化时，点「核对跟进」选择续接或跳过。每次都需确认，不会自动唤醒。",
                "After removal or later changes, use Check follow-up to wake or skip. No automatic wakes.",
              )
            : mode === "continuous"
              ? t(
                  "移标后，提交、人审、线程、CI 受阻和冲突变化可再次唤醒同一任务。仅在已有授权内修复验证。",
                  "After removal, new commits, reviews, threads, blocked checks and conflicts can wake the same task again. Existing authorization only.",
                )
              : t(
                  "每次确认移标后，只唤醒一次进行只读复核。",
                  "One read-only wake per confirmed removal.",
                ),
        );
        el(
          controls,
          "p",
          t(
            "续接需到「设置」高级里确认额度，并选无其他跟进的专用任务。移标不代表批准。请在该任务插件中启用巡检并设为失败停止。",
            "Enable AI under AI setup. Use a dedicated task without other watchers. Removal is not approval. Select Radar with stop-on-failure in that task.",
          ),
        );
        const target = el(controls, "div");
        btn(controls, t("选择原任务", "Choose original task"), async () => {
          target.replaceChildren();
          const list = await request("links", { n });
          if (!list.length) return el(target, "p", label("LINK"));
          const choice = select(
            target,
            list.map((v) => v.title + " · " + v.id.slice(0, 8)),
          );
          btn(
            target,
            t("确认", "Confirm") + " · " + label(mode),
            () =>
              update("bind", { n, mode, id: list[choice.selectedIndex].id }),
            "primary",
          );
        });
      };
      x.onchange = show;
      show();
    }
  }
  const del = details(
    manage,
    t("移除关注及本地证据", "Remove watch and evidence"),
  );
  btn(del, t("确认移除", "Confirm removal"), () => update("remove", { n }));
}

function jumpTab(key, openAdv = false) {
  editing = false;
  advOpen = openAdv;
  viewedSource = viewedAcpModel = undefined;
  tab = key;
  page = 1;
  return refresh();
}
function analysisLink(parent, d) {
  if (d.analysisTask)
    btn(
      parent,
      t("打开主干分析任务 ›", "Open analysis task ›"),
      () => request("openAnalysis", { id: d.analysisTask }),
      "multiTask",
    );
}
function runningState(d) {
  const p = d.prefs;
  if (d.acpPending) return label(d.acpPending);
  if (d.checking) return t("正在核对运行条件…", "Checking current conditions…");
  if (p.auto) {
    const active = d.choices?.find((x) => x.active);
    if (!active || active.problem)
      return (
        t("暂缓使用额度 · ", "Spending paused · ") +
        label(active?.problem || "QUOTA")
      );
  }
  if (d.trunk?.problem && (p.trunk || p.rulesOnly))
    return label(d.trunk.problem);
  if (p.auto && d.used >= p.limit)
    return t("已达今日上限，等待额度释放", "Rolling limit reached");
  return p.trunk || p.rulesOnly
    ? t(
        "等待下一轮检查，普通任务优先",
        "Waiting for the next check. Other tasks take priority.",
      )
    : t("等待已绑定任务出现变化", "Waiting for a linked PR change");
}
function coveragePanel(root, d) {
  const level = d.prefs.coverage || 0;
  const box = el(root, "section", null, "box range");
  box.id = "coverage";
  el(box, "h3", t("巡检范围", "Coverage"));
  for (const [i, [title, info]] of [
    [t("增量", "Recent"), t("查最近合入的代码。", "Check recent changes.")],
    [
      t("深度", "Deep"),
      t(
        "轮换检查 12 个新旧模块，结合历史版本和关联代码。",
        "Rotate through 12 modules, related files and earlier versions.",
      ),
    ],
    [
      t("行为", "Behavior"),
      t(
        "用合成数据重放乱序、连点等场景，比较两版结果。",
        "Compare versions with synthetic event sequences and repeat clicks.",
      ),
    ],
  ].entries()) {
    const row = el(box, "div", null, "scopeRow");
    el(row, "strong", title);
    el(row, "span", info);
    el(
      row,
      "b",
      level >= i ? t("已开启", "On") : t("未开启", "Off"),
      level >= i ? "good" : "muted",
    );
  }
  const fullAccess = d.prefs.analysisPermission === "bypassPermissions";
  el(
    box,
    "p",
    d.prefs.acpAnalysis
      ? fullAccess
        ? t(
            "任务权限：完全访问（命令自动放行，无需人工确认）。公开仓库代码存在风险，独立目录不构成系统隔离。",
            "Task permission: Full Access (commands auto-approved). Public code carries risk; directory is not an OS sandbox.",
          )
        : t(
            "任务权限：询问（默认安全）。行为模式可用独立 ACP 任务编写、运行离线测试，可能需要确认。",
            "Task permission: Ask (default). Behavior mode can use a separate ACP task to write and run offline tests and may ask for confirmation.",
          )
      : t(
          "只运行内置对照，不执行下载的代码。原生决策只能分级。",
          "Built-in comparisons only. Downloaded code is never executed. Native decisions only rank leads.",
        ),
  );
  if (level !== 2)
    btn(
      box,
      t("开启深度和行为巡检", "Enable deep and behavior checks"),
      () => update("coverage", { level: 2, configRev: d.configRev }),
      "primary",
    );
  if (level !== 1)
    btn(
      box,
      level === 2
        ? t("关闭行为，保留深度", "Turn off behavior checks")
        : t("只加深度巡检", "Add deep review only"),
      () => update("coverage", { level: 1, configRev: d.configRev }),
    );
  if (level > 0)
    btn(box, t("切回仅增量", "Recent changes only"), () =>
      update("coverage", { level: 0, configRev: d.configRev }),
    );
  if (d.prefs.acpAnalysis)
    btn(
      box,
      fullAccess
        ? t("改回询问权限", "Switch back to Ask")
        : t("改为完全访问（免确认）", "Switch to Full Access"),
      () =>
        update("analysisPermission", {
          mode: fullAccess ? "ask" : "bypassPermissions",
        }),
    );
}
function activeBudget(d) {
  const p = d.prefs,
    box = el(view, "article", null, "enabledCard");
  box.id = "activeState";
  box.setAttribute("role", "status");
  const main = p.trunk;
  el(
    box,
    "h3",
    main
      ? t("✓ 主干分析已开启", "✓ Mainline analysis enabled")
      : t("✓ AI 已开启", "✓ AI enabled"),
    "good",
  );
  const model = p.source === "antigravity" ? p.acpModel : p.model?.id;
  el(
    box,
    "p",
    { antigravity: "Antigravity ACP", codex: "Codex", claude: "Claude Code" }[
      p.source
    ] + (model ? " · " + model : ""),
  );
  el(box, "strong", runningState(d));
  el(
    box,
    "p",
    t("预留 ", "Reserve ") +
      p.reserve +
      "% · " +
      t("过去 24 小时已用 ", "24h usage ") +
      d.used +
      " / " +
      p.limit +
      t(" 份", " units"),
  );
  const row = bar(box);
  if (main)
    btn(row, t("暂停主干巡检", "Pause mainline"), () => update("stopTrunk"));
  btn(row, t("停止自动工作", "Stop automation"), () => update("off"));
  btn(box, t("查看额度或更改配置", "View quota or edit"), async () => {
    editing = true;
    view.replaceChildren();
    budgetPanel(d);
    $("configuration")?.scrollIntoView({ block: "start" });
  });
  const active = d.choices?.find((r) => r.active);
  const windows =
    (active?.acp
      ? active.models?.find((m) => m.id === model)?.windows
      : active?.windows) || [];
  if (windows.length)
    el(
      box,
      "p",
      t("最近读数 · ", "Last reading · ") +
        windows
          .map(
            (w) =>
              (w.minutes === 10080
                ? t("周 ", "Week ")
                : w.minutes === 300
                  ? t("5 小时 ", "5h ")
                  : "") + (w.left == null ? "—" : w.left + "%"),
          )
          .join(" · "),
    );
}
function taskSummary(root, d) {
  const p = d.prefs,
    active = p.auto && p.trunk;
  const mode = active
    ? t("规则筛查 + AI 分析", "Rules and AI")
    : p.rulesOnly
      ? t("仅规则筛查 · 0 token", "Rules only · 0 tokens")
      : t("关闭", "Off");
  const m = d.mine;
  const rg = d.routeGuard || {};
  const box = el(root, "section", null, "overview");
  if (tab === 3) box.id = "activeState";
  for (const [title, state, on] of [
    [t("主干找 Bug", "Find bugs"), mode, active || p.rulesOnly],
    [
      t("我的 PR 自动跟进", "My PR auto-follow"),
      m
        ? t("开启 · 已纳入 ", "On · ") + m.observed
        : t("关闭", "Off"),
      !!m,
    ],
    [
      t("智能路由兜底", "Smart route guard"),
      rg.enabled && rg.routeName
        ? rg.routeName
        : t("关闭", "Off"),
      !!rg.enabled,
    ],
  ]) {
    const line = el(box, "div", null, "summaryRow");
    el(line, "span", title);
    el(line, "strong", state, on ? "good" : "");
  }
  if ((active || p.rulesOnly) && d.trunk?.problem)
    el(
      box,
      "p",
      d.trunk.problem === "BUSY"
        ? t(
            "正在等电脑空闲，约 2 分钟后再检查。",
            "Waiting for an idle computer. Checks again in about 2 minutes.",
          )
        : label(d.trunk.problem),
      "warn",
    );
  analysisLink(box, d);
}
function rulesEntry(box, d) {
  if (d.prefs.trunk && d.prefs.auto) return;
  if (d.prefs.rulesOnly) {
    btn(box, t("暂停主干巡检", "Pause mainline"), () => update("stopTrunk"));
    return;
  }
  el(
    box,
    "p",
    t("无需订阅额度，也不会创建任务。", "No quota or new tasks required."),
  );
  btn(box, t("开启规则筛查 · 0 token", "Enable rule checks · 0 tokens"), () =>
    update("rulesOnly"),
  );
}
function acpPanel(root, d, row) {
  const models = row.models || [];
  const visible = models.filter(
    (m) => m.visible !== false || m.id === d.prefs.acpModel,
  );
  const chosen = visible.findIndex(
    (m) => m.id === (viewedAcpModel ?? d.prefs.acpModel),
  );
  const fmt = (ts) =>
    ts
      ? new Date(ts).toLocaleString(cn ? "zh-CN" : "en")
      : t("未知", "Unknown");
  el(
    root,
    "label",
    t("反重力 ACP · 本机模型", "Antigravity ACP · Local model"),
  );
  const picker = select(root, [
    t("选择模型查看余量", "Select a model to view quota"),
    ...visible.map(
      (m) =>
        m.label +
        (m.left == null ? "" : " · " + m.left + "%") +
        (m.meterProblem === "ACP_STALE" ? t(" · 上次读数", " · stale") : ""),
    ),
  ]);
  picker.id = "acpModel";
  picker.selectedIndex = chosen + 1;
  picker.disabled = !visible.length;
  const info = el(root, "div");
  const reserve = field(
    root,
    t("每个窗口预留 % · 10–90", "Reserve % · 10–90"),
    row.reserve,
    "number",
  );
  const limit = field(
    root,
    t("滚动 24 小时上限 · 1–10 份", "Rolling 24h limit · 1–10 units"),
    d.prefs.limit,
    "number",
  );
  reserve.id = "reserve";
  limit.id = "limit";
  const params = () => ({
    source: "antigravity",
    acpModel: visible[picker.selectedIndex - 1]?.id,
    configRev: d.configRev,
    reserve: Number(reserve.value),
    limit: Number(limit.value),
  });
  btn(root, t("仅保存额度偏好", "Save preferences only"), () =>
    update("saveBudget", params()),
  );
  const extra = el(root, "div");
  function draw() {
    info.replaceChildren();
    extra.replaceChildren();
    const m = visible[picker.selectedIndex - 1];
    if (!m)
      el(
        info,
        "p",
        visible.length
          ? t(
              "同一模型可能共享多个额度窗口，以最低剩余为准。",
              "All applicable windows must clear the reserve.",
            )
          : label(row.problem || "ACP_UNKNOWN"),
      );
    else {
      el(
        info,
        "p",
        m.label + " · " + t("读数时间 ", "Observed ") + fmt(m.updatedAt),
      );
      for (const w of m.windows || []) {
        const period =
          w.minutes === 10080
            ? t("周余量", "Weekly")
            : w.minutes === 300
              ? t("5 小时余量", "5-hour")
              : w.minutes
                ? w.minutes + t(" 分钟", " min")
                : t("剩余", "Left");
        const r = el(info, "div", null, "line");
        el(r, "b", period + " · " + (w.left == null ? "—" : w.left + "%"));
        el(r, "p", t("重置 ", "Reset ") + fmt(w.reset));
      }
      if (m.problem) {
        if (m.meterProblem && m.meterProblem !== m.problem)
          el(info, "p", label(m.meterProblem), "warn");
        el(info, "p", label(m.problem), "warn");
      } else if (m.left <= Number(reserve.value))
        el(info, "p", label("QUOTA"), "warn");
      else
        el(
          info,
          "p",
          t("已核验模型订阅窗口", "Verified model subscription windows"),
          "good",
        );
    }
    const ready = m && !m.problem && m.left > Number(reserve.value);
    el(
      extra,
      "p",
      t(
        "可选。发现新线索时，AI 用专用任务判断哪些值得优先复现，只发送公开代码片段，不自动修复。",
        "A dedicated ACP task ranks public excerpts for new mainline leads. One unit per turn. No automatic repair.",
      ),
    );
    if (!d.acpTasksSupported) el(extra, "p", label("ACP_UNSUPPORTED"), "warn");
    const enable = btn(
      extra,
      editing
        ? t("确认更改主干分析", "Apply mainline changes")
        : t("确认开启 ACP 主干分析", "Enable ACP mainline analysis"),
      () => update("acpAnalysis", { ...params(), wakes: false }),
      "primary",
    );
    enable.disabled =
      !ready || !d.acpTasksSupported || d.acpPending === "ACP_LOCK";
    if (ready)
      btn(
        extra,
        t("保存此模型作为兜底唤醒额度", "Use this model for fallback wakes"),
        () => update("acpWakes", params()),
      );
  }
  picker.onchange = () => {
    viewedAcpModel = visible[picker.selectedIndex - 1]?.id ?? "";
    draw();
  };
  reserve.oninput = draw;
  draw();
}
function settingsSwitches(root, d) {
  const m = d.mine;
  const bug = el(root, "section", null, "line");
  el(bug, "b", t("1. 主干找 Bug（可选）", "1. Find bugs on mainline (optional)"));
  el(
    bug,
    "p",
    t(
      "扫描 makecindy/cindy 主干近期变更找潜在回归，与你的 PR 无关。",
      "Checks recent makecindy/cindy mainline changes for regressions. Separate from your PRs.",
    ),
  );
  btn(
    bug,
    d.prefs.rulesOnly || (d.prefs.auto && d.prefs.trunk)
      ? t("查看或调整主干找 Bug ›", "View or edit mainline checks ›")
      : t("去开启主干找 Bug ›", "Configure mainline checks ›"),
    () => jumpTab(3),
  );
  const a = el(root, "section", null, "line mineSettings");
  el(
    a,
    "b",
    m
      ? t("2. 我的 PR 自动跟进（已开启）", "2. My PR auto-follow (on)")
      : t("2. 我的 PR 自动跟进", "2. My PR auto-follow"),
  );
  el(
    a,
    "p",
    t(
      "挂上 awaiting-discussion 自动暂停本机 GitHub 跟进；撤标先恢复 GitHub 跟进，若超过 10 分钟无反应（或未开 GitHub 跟进）且已配额度，再兜底唤醒原任务 1 次。",
      "Pauses local GitHub follow-ups on awaiting-discussion, resumes them on release, and falls back to waking the original task once after 10 min of silence (or if no schedule exists) when quota is configured.",
    ),
  );
  if (m) {
    el(
      a,
      "p",
      t("已纳入 ", "Watching ") +
        m.observed +
        t(" · 待讨论 ", " · On hold ") +
        m.held +
        t(" · 已暂停 GitHub ", " · GH paused ") +
        (m.pausedFollows || 0) +
        (m.ghWatching
          ? t(" · 等待响应 ", " · Waiting ") + m.ghWatching
          : ""),
      "good",
    );
    if (m.problem) el(a, "p", label(m.problem), "warn");
    if (m.takeoverProblem) el(a, "p", label(m.takeoverProblem), "warn");
  }
  btn(
    a,
    m
      ? t("关闭自动跟进", "Stop auto-follow")
      : t("开启自动跟进", "Enable auto-follow"),
    async () => {
      if (m) return update("mine", { enabled: false, login: d.viewer || "x" });
      let login = d.viewer;
      if (!login) {
        try {
          login = (await request("board", { page: 1, watched: false })).viewer;
        } catch (e) {
          return say(label(e.message), true);
        }
      }
      if (!login) return say(label("LOGIN"), true);
      await update("mine", { enabled: true, login });
    },
    m ? "" : "primary",
  );
  const pausedTotal = d.pausedFollowCount || 0;
  if (pausedTotal > 0)
    btn(
      a,
      t("恢复已暂停的 GitHub 跟进 (", "Restore paused GitHub follow-ups (") +
        pausedTotal +
        ")",
      () => update("restoreFollows"),
    );
  const rg = el(root, "section", null, "line routeGuardBox");
  const g = d.routeGuard || {};
  el(
    rg,
    "b",
    g.enabled
      ? t("3. 智能路由兜底（已开启）", "3. Smart route guard (on)")
      : t("3. 智能路由兜底（可选）", "3. Smart route guard (optional)"),
  );
  el(
    rg,
    "p",
    g.enabled && g.routeName
      ? t("目标路由：", "Target route: ") +
          g.routeName +
          t(" · 已切换 ", " · Switched ") +
          (g.switchedCount || 0) +
          t(" 个任务", " task(s)")
      : t(
          "当开放 PR 的空闲专用任务原模型不可用时，自动切到你指定的 Cindy 智能路由，不覆盖已有智能路由。",
          "Switch idle dedicated PR tasks to your chosen smart route when the pinned model is unavailable or exhausted. Never overwrites existing smart routes.",
        ),
    g.enabled ? "good" : "",
  );
  if (g.problem) el(rg, "p", label(g.problem), "warn");
  if (!m) {
    el(
      rg,
      "p",
      t("请先开启上方「我的 PR 自动跟进」。", "Enable My PR auto-follow above first."),
    );
  } else {
    const routeArea = el(rg, "div");
    const loadRoutes = async () => {
      routeArea.replaceChildren();
      let list = [];
      try {
        list = (await request("routes")).routes || [];
      } catch (e) {
        el(routeArea, "p", label(e.message), "warn");
        return;
      }
      if (!list.length) {
        el(
          routeArea,
          "p",
          t(
            "本机暂无可用自定义智能路由，可先在 Cindy 设置 → 智能路由中创建。",
            "No local custom smart routes found. Create one in Cindy Settings → Smart Routes.",
          ),
        );
        return;
      }
      const picker = select(
        routeArea,
        list.map(
          (r) =>
            r.name +
            " · " +
            r.strategy +
            (r.subscriptionOnly === true
              ? ""
              : r.subscriptionOnly === false
                ? t(" · 含非纯订阅", " · mixed billing")
                : t(" · 请核对计费", " · check billing")),
        ),
      );
      picker.setAttribute("aria-label", t("选择智能路由", "Select smart route"));
      const cur = list.findIndex((r) => r.id === g.routeId);
      if (cur >= 0) picker.selectedIndex = cur;
      const picked = () => list[picker.selectedIndex]?.id;
      btn(
        routeArea,
        g.enabled
          ? t("切换目标路由并保持开启", "Update target route")
          : t("开启自动切换", "Enable auto-switch"),
        () => update("routeGuard", { enabled: true, routeId: picked() }),
      );
      btn(routeArea, t("立即切到所选路由", "Apply route now"), () =>
        update("applyRoute", { routeId: picked() }),
      );
    };
    if (g.enabled)
      btn(rg, t("关闭路由托管", "Stop route guard"), () =>
        update("routeGuard", { enabled: false }),
      );
    btn(
      rg,
      t("选择或刷新智能路由", "Pick or refresh smart route"),
      () => loadRoutes(),
    );
  }
}
function budgetPanel(d) {
  const current = d.prefs;
  taskSummary(view, d);
  settingsSwitches(view, d);
  const adv = details(
    view,
    t("高级 · 兜底唤醒额度与主干 AI 模型", "Advanced · Fallback quota & AI model"),
  );
  adv.open = editing || advOpen;
  adv.ontoggle = () => {
    advOpen = adv.open;
  };
  if (current.auto && !editing) {
    activeBudget(d);
    pendingAnalysis(adv, d);
    if (current.trunk) coveragePanel(adv, d);
    return;
  }
  if (current.auto && editing) {
    btn(adv, t("返回当前状态", "Back to status"), async () => {
      editing = false;
      view.replaceChildren();
      budgetPanel(d);
    });
  } else {
    el(
      adv,
      "p",
      t(
        "AI 额度默认关闭。仅在主干 AI 分析或 GitHub 未响应需要兜底唤醒时使用。",
        "AI quota is off by default. Used only for mainline AI analysis or silent-GitHub fallback wakes.",
      ),
    );
  }
  pendingAnalysis(adv, d);
  const box = el(adv, "article");
  box.id = "configuration";
  el(
    box,
    "h3",
    t("过去 24 小时已用份数 · ", "Units used in 24h · ") +
      d.used +
      " / " +
      current.limit,
  );
  el(
    box,
    "p",
    t(
      "预留给日常使用。任一窗口剩余不高于预留，或反重力缓存超过 15 分钟（Codex/Claude 超过 3 分钟），AI 就会暂停。每次分析或续接计 1 份，至少间隔 15 分钟，整轮 token 无法封顶。",
      "One unit per analysis or wake, at least 15 minutes apart. No full-turn token cap. Windows must stay above reserve and fresh (15 min cache for Antigravity, 3 min for Codex/Claude).",
    ),
  );
  const sources = {
    codex: "Codex",
    claude: "Claude Code",
    antigravity: t("Antigravity（反重力）", "Antigravity"),
  };
  const active = d.choices.find((r) => r.active);
  const model = active?.models?.find((m) => m.id === current.model?.id);
  const effective =
    active &&
    !active.problem &&
    (!current.model || model?.left > current.reserve);
  if (current.auto)
    el(
      box,
      "p",
      t("实际可用来源 · ", "Effective source · ") +
        (effective
          ? sources[active.source] +
            " · " +
            (active.acp ? current.acpModel : active.provider) +
            " · " +
            (current.acpAnalysis
              ? t("主干分析", "Mainline analysis")
              : model?.id || t("仅原任务", "Task only"))
          : t(
              "暂不可用，请查看下方原因",
              "Unavailable. Check the details below.",
            )),
      effective ? "good" : "warn",
    );
  if (current.needsPin)
    el(
      box,
      "p",
      t(
        "请重新核对并确认订阅账号，原选择已保留。",
        "Review and confirm your saved subscription.",
      ),
      "warn",
    );
  el(box, "label", t("额度来源", "Quota source"));
  const source = select(box, Object.values(sources));
  source.id = "source";
  source.selectedIndex = Object.keys(sources).indexOf(
    viewedSource ?? current.source,
  );
  const detail = el(box, "div");
  function render() {
    detail.replaceChildren();
    const key = Object.keys(sources)[source.selectedIndex],
      rows = d.choices.filter((r) => r.source === key);
    if (key === "antigravity") {
      acpPanel(detail, d, rows[0]);
      return;
    }
    el(detail, "label", t("本机订阅账号 / 线路", "Local account / route"));
    const route = select(
      detail,
      rows.map((r) => r.provider || label(r.problem)),
    );
    route.selectedIndex = Math.max(
      0,
      rows.findIndex((r) => r.provider === current.provider),
    );
    const content = el(detail, "div");
    function draw() {
      content.replaceChildren();
      const row = rows[route.selectedIndex];
      for (const w of row.windows || [])
        el(
          content,
          "p",
          t("剩余 ", "Left ") +
            w.left +
            "% · " +
            t("重置 ", "Reset ") +
            new Date(w.reset).toLocaleString(cn ? "zh-CN" : "en"),
        );
      const problem =
        row.problem === "QUOTA" && row.left != null ? null : row.problem;
      el(
        content,
        "p",
        problem
          ? label(problem)
          : t("已核验本机订阅", "Local subscription verified"),
        problem ? "warn" : "good",
      );
      const auto = row.models || [];
      el(content, "label", t("执行方式", "Execution"));
      const x = select(content, [
        t("仅允许原任务续接", "Task wakes only"),
        ...auto.map((m) => m.label + " · " + m.id + " · " + m.left + "%"),
      ]);
      x.id = "decision";
      x.selectedIndex =
        1 +
        auto.findIndex(
          (m) =>
            m.id === current.model?.id &&
            m.provider === current.model?.provider,
        );
      if (!auto.length)
        el(
          content,
          "p",
          t(
            "该来源暂不能自动分级。可在「主干找 Bug」开启零 token 规则筛查。",
            "No verified decision model. Rule checks remain available under Find bugs.",
          ),
        );
      const entry = el(content, "label"),
        trunk = el(entry, "input");
      trunk.type = "checkbox";
      trunk.checked = !!current.trunk && x.selectedIndex > 0;
      el(entry, "span", t("独立巡检主干", "Independent mainline checks"));
      el(
        content,
        "p",
        t(
          "即使无人关注或全部等待讨论，也可筛查主干。仅发送公开代码短片段。不更改原任务引擎。",
          "Screen mainline even when all PRs are on hold or none are watched. Public excerpts only. Task engines stay unchanged.",
        ),
      );
      const promo = el(content, "label"),
        triage = el(promo, "input");
      triage.type = "checkbox";
      triage.checked = !!current.triage && x.selectedIndex > 0;
      el(
        promo,
        "span",
        t(
          "首次移标前分级只读模式下的新线索",
          "Triage new leads in one-shot mode before first release",
        ),
      );
      const reserve = field(
          content,
          t("每个窗口预留 % · 10–90", "Reserve % · 10–90"),
          row.reserve,
          "number",
        ),
        limit = field(
          content,
          t("滚动 24 小时上限 · 1–10 份", "Rolling 24h limit · 1–10 units"),
          current.limit,
          "number",
        );
      reserve.id = "reserve";
      limit.id = "limit";
      const params = () => ({
        source: key,
        configRev: d.configRev,
        reserve: Number(reserve.value),
        limit: Number(limit.value),
      });
      btn(content, t("仅保存额度偏好", "Save preferences only"), () =>
        update("saveBudget", params()),
      );
      const enable = btn(
        content,
        editing
          ? t("确认更改", "Apply changes")
          : t("确认并启用", "Review & enable"),
        () =>
          update("prefs", {
            ...params(),
            provider: row.provider,
            model: auto[x.selectedIndex - 1] || null,
            trunk: trunk.checked,
            triage: triage.checked,
          }),
        "primary",
      );
      const why = el(content, "p", "", "warn");
      function verify() {
        triage.disabled = trunk.disabled = !x.selectedIndex;
        if (!x.selectedIndex) triage.checked = trunk.checked = false;
        const left = auto[x.selectedIndex - 1]?.left ?? row.left;
        enable.disabled =
          !!problem || left == null || left <= Number(reserve.value);
        why.textContent = !problem && enable.disabled ? label("QUOTA") : "";
      }
      x.onchange = verify;
      reserve.oninput = verify;
      verify();
    }
    route.onchange = draw;
    draw();
  }
  source.onchange = () => {
    viewedSource = Object.keys(sources)[source.selectedIndex];
    render();
  };
  render();
  el(
    view,
    "p",
    t(
      "切换来源须重新确认。原任务与所选账号不符、读数失效或计费不明时不执行，不转 API、共享或远程。",
      "Confirm source changes. No execution on source mismatch, stale readings or unclear billing. No API, shared or remote fallback.",
    ),
  );
}
function drawBoard(d) {
  view.replaceChildren();
  $("account").textContent =
    (d.viewer ? "@" + d.viewer + " · " : "") +
    t("社区工具", "Community tool") +
    " · " +
    t("已关注 ", "Watching ") +
    (d.enabled ?? 0);
  $("footer").textContent =
    (d.cachedAt
      ? t("缓存 ", "Cached ") + stamp(d.cachedAt)
      : t("最近轮询 ", "Last poll ") + stamp(d.lastPoll)) +
    " · " +
    (d.prefs.auto
      ? t("已允许使用 AI", "AI allowed")
      : d.prefs.rulesOnly
        ? t("主干规则筛查中", "Rule checks on")
        : t("仅观察", "Monitor only")) +
    (d.lastIssue ? " · " + label(d.lastIssue) : "");
  budgetOn =
    !!d.prefs.auto && (d.prefs.source !== "antigravity" || d.prefs.acpWakes);
  if (d.mismatch) say(label("ACCOUNT"), true);
  if (tab === 1) {
    const b = bar(view);
    const input = el(b, "input");
    input.placeholder = t("PR 编号", "PR number");
    input.inputMode = "numeric";
    input.setAttribute("aria-label", input.placeholder);
    btn(b, t("＋ 关注", "＋ Follow"), async () => {
      page = 1;
      await update("watch", { n: Number(input.value.replace(/^#/, "")) });
    });
    if (d.events?.length) {
      const events = details(
        view,
        t("最近变化", "Recent changes") +
          " · #" +
          d.events[0].n +
          " " +
          label(d.events[0].kind),
      );
      for (const j of d.events)
        el(events, "p", stamp(j.time) + "  #" + j.n + " · " + label(j.kind));
    }
    el(
      view,
      "p",
      t(
        "电脑运行 Cindy 时约每 2 分钟检查。等待讨论时只读，移除标签不代表批准。",
        "Checks about every two minutes while Cindy runs. Holds are read-only. Removal is not approval.",
      ),
    );
  }
  const counts = el(view, "div", null, "counts");
  for (const [k, title] of [
    [d.total, tab ? t("全部关注", "Watching") : t("开放总数", "Open total")],
    [d.heldTotal ?? "—", t("待讨论总数", "Total on hold")],
  ]) {
    const a = el(counts, "div");
    el(a, "strong", k);
    el(a, "span", title);
  }
  if (d.heldTotal == null)
    el(
      view,
      "p",
      t(
        "待讨论总数暂不可用，请刷新重试。",
        "Total on hold unavailable. Refresh to retry.",
      ),
      "warn",
    );
  if (!d.rows.length)
    el(
      view,
      "p",
      tab
        ? t(
            "输入 PR 编号，或从「我的 PR」添加关注。",
            "Enter a PR number or follow one from Mine.",
          )
        : t(
            "本页没有开放的 PR。可在「已关注」按编号添加。",
            "No open PRs here. Follow by number under Watching.",
          ),
      "empty",
    );
  for (const [key, title] of [
    [0, t("无需等待讨论", "No discussion hold")],
    [3, t("待核对标签", "Check labels")],
    [1, label("HOLD")],
    [2, t("已结束", "Finished")],
  ]) {
    const rows = d.rows.filter(
      (v) =>
        (v.state !== "OPEN" ? 2 : v.held ? 1 : v.uncertain ? 3 : 0) === key,
    );
    if (!rows.length) continue;
    el(view, "h2", title);
    rows.forEach(row);
  }
  if (d.total > 6 || page > 1) {
    const b = bar(view, "end");
    btn(b, t("上一页", "Previous"), async () => {
      page--;
      await refresh();
    }).disabled = page === 1;
    el(b, "span", page + " / " + Math.ceil(d.total / 6));
    btn(b, t("下一页", "Next"), async () => {
      page++;
      await refresh();
    }).disabled = page >= 166 || page * 6 >= d.total;
  }
}
async function refresh() {
  renderTabs();
  $("heading").textContent = [
    t("我的开放 PR", "My open PRs"),
    t("已关注", "Watching"),
    t("设置", "Settings"),
    t("主干找 Bug", "Find bugs"),
  ][tab];
  const reqTab = tab,
    reqPage = page;
  const cached = readBoardCache(reqTab, reqPage);
  if (cached && !view.children.length) {
    drawBoard(cached);
    say(t("更新中…", "Updating…"));
  }
  const d = await request(reqTab >= 2 ? "options" : "board", {
    page: reqPage,
    watched: reqTab === 1,
  });
  if (reqTab !== tab || reqPage !== page) return;
  if (reqTab >= 2) {
    lastOptions = d;
    view.replaceChildren();
    $("account").textContent =
      (d.viewer ? "@" + d.viewer + " · " : "") +
      t("社区工具", "Community tool") +
      " · " +
      t("已关注 ", "Watching ") +
      d.enabled;
    $("footer").textContent =
      t("最近轮询 ", "Last poll ") +
      stamp(d.lastPoll) +
      " · " +
      (d.prefs.auto
        ? t("已允许使用 AI", "AI allowed")
        : d.prefs.rulesOnly
          ? t("主干规则筛查中", "Rule checks on")
          : t("仅观察", "Monitor only")) +
      (d.lastIssue ? " · " + label(d.lastIssue) : "");
    budgetOn =
      !!d.prefs.auto && (d.prefs.source !== "antigravity" || d.prefs.acpWakes);
    if (reqTab === 3) mainline(d);
    else budgetPanel(d);
    clearLoading();
    ackUnread();
    return;
  }
  writeBoardCache(reqTab, reqPage, d);
  drawBoard(d);
  if (!d.mismatch) clearLoading();
  ackUnread();
}
function paintShell() {
  document.documentElement.lang = cn ? "zh-CN" : "en";
  $("heading").textContent = [
    t("我的开放 PR", "My open PRs"),
    t("已关注", "Watching"),
    t("主干找 Bug", "Find bugs"),
    t("设置", "Settings"),
  ][[0, 1, 3, 2].indexOf(tab)];
  $("refresh").textContent = t("↻ 刷新", "↻ Refresh");
  renderTabs();
  const help = $("feedback");
  help.replaceChildren();
  el(help, "b", t("插件反馈", "Plugin feedback") + " · v1.9.10");
  el(
    help,
    "p",
    t(
      "独立社区仓库，公开 Issue。请先查重，删除隐私后手动提交。",
      "Independent community repo. Issues are public. Check for duplicates and remove private details before submitting manually.",
    ),
  );
  link(help, t("已有反馈 ↗", "Existing issues ↗"), feedback);
  link(
    help,
    t("报告问题 / 功能建议 ↗", "Report a bug / Request a feature ↗"),
    feedback + "/new/choose",
  );
}
async function syncLocale() {
  try {
    const ctrl =
      typeof AbortController === "function" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 2000) : null;
    let r;
    try {
      r = await fetch("/app-context", ctrl ? { signal: ctrl.signal } : {});
    } finally {
      clearTimeout(timer);
    }
    const c = (await r.json()).context;
    const next = (c.uiLocale ?? c.locale) === "zh-CN";
    try {
      localStorage.setItem("radar-lang", next ? "zh-CN" : "en");
    } catch {}
    if (next !== cn) {
      cn = next;
      paintShell();
    }
  } catch {}
}
async function init() {
  try {
    const saved = localStorage.getItem("radar-lang");
    if (saved) cn = saved === "zh-CN";
    else cn = /^zh/i.test(navigator.language || "");
  } catch {}
  paintShell();
  const cached = readBoardCache(tab, page);
  if (cached) {
    drawBoard(cached);
    say(t("更新中…", "Updating…"));
  } else {
    say(t("正在读取 PR…", "Loading PRs…"));
  }
  const locJob = syncLocale();
  if (!window.cindyMobile)
    try {
      await fetch("/wake", { signal: AbortSignal.timeout(5000) });
    } catch {}
  await refresh();
  await locJob;
}
$("refresh").onclick = () => run(refresh);
window.cindyMobile?.onUnread?.((x) => {
  unread = x;
});
run(init);

function pendingAnalysis(parent, d) {
  if (!d.acpPending) return;
  el(parent, "p", label(d.acpPending), "warn");
  if (d.acpPending === "ACP_LOCK")
    btn(parent, t("已核实上次分析结束", "Confirm prior run ended"), () =>
      update("ackAcp"),
    );
}
function mainline(d) {
  pendingAnalysis(view, d);
  const z = d.trunk,
    active = d.prefs.auto && d.prefs.trunk;
  el(
    view,
    "p",
    t(
      "找出可能引起功能异常或卡顿的代码。可检查最近合入的改动，也可轮换复查旧模块。不需要关注 PR。",
      "Look for potential regressions and slowdowns in recent changes and older modules. No watched PRs required.",
    ),
  );
  taskSummary(view, d);
  const box = el(view, "article", null, "controls");
  if (active) {
    el(box, "h3", t("AI 协助筛选", "AI-assisted checks"));
    el(
      box,
      "p",
      d.prefs.acpAnalysis
        ? "Antigravity ACP · " + d.prefs.acpModel
        : d.prefs.model?.id,
    );
    btn(box, t("暂停主干巡检", "Pause mainline"), () => update("stopTrunk"));
  } else {
    if (!d.prefs.rulesOnly)
      el(box, "h3", t("从规则筛查开始", "Start with rule checks"));
    rulesEntry(box, d);
  }
  el(
    box,
    "p",
    active
      ? t(
          "AI 结果和测试差异仍需人工核实。",
          "Review AI results and test differences manually.",
        )
      : t(
          "规则筛查会自动找线索、查重并列在下方。AI 可选，只帮你判断先验证哪条。",
          "Rules flag potential issues and check for duplicates. Optional AI ranks what to verify first.",
        ),
    "line",
  );
  btn(
    box,
    active
      ? t("查看模型和额度 ›", "View model & quota ›")
      : t("可选 · 设置 AI 分析 ›", "Optional AI setup ›"),
    () => jumpTab(2, true),
  );
  if (active || d.prefs.rulesOnly) {
    el(box, "p", runningState(d));
    coveragePanel(view, d);
  }
  if (z?.lastScope) {
    const log = el(view, "section", null, "case");
    el(
      log,
      "b",
      z.lastScope === "deep"
        ? t("最近一次模块复查", "Latest module review")
        : t("最近一次增量检查", "Latest incremental check"),
    );
    if (z.lastPath) el(log, "p", z.lastPath);
    if (z.outcome) el(log, "p", label(z.outcome));
  }
  if (z?.at)
    el(
      view,
      "p",
      (z.branch || t("默认分支", "Default branch")) +
        " · " +
        t("上次检查 ", "Last check ") +
        stamp(z.at) +
        " · " +
        (z.problem ? label(z.problem) : t("已检查", "Checked")),
    );
  if (!z?.leads?.length)
    el(
      view,
      "p",
      active || d.prefs.rulesOnly
        ? t(
            "还没有待验证的线索。发现后会在这里显示代码对照和复现步骤。",
            "No leads yet. New ones will include code comparisons and verification steps.",
          )
        : t(
            "开启筛查后，线索会显示在这里。",
            "Enable checks to see leads here.",
          ),
      "empty",
    );
  const scope = details(view, t("检查范围与频率", "Scope and frequency"));
  el(
    scope,
    "p",
    t(
      "深度模式下增量与模块复查轮流进行。增量看默认分支近 7 天最新 12 个提交，每轮最多 2 个，每个取前 30 个文件的有限片段。每 30 分钟至多一轮，每 24 小时最多 6 轮。保留 6 条线索，优先保留已复现记录。",
      "Deep mode alternates modules and recent changes. Latest 12 default branch commits from the past week. Two commits per round, up to 30 files each. At most one round per 30 minutes and six per 24 hours. Keeps six leads, favoring verified cases.",
    ),
  );
  if (!z?.leads?.length) return;
  const group = (l) =>
    l.proof
      ? 1
      : l.deep && !l.replay && !l.signal && l.result !== "repro"
        ? 2
        : 0;
  for (const [k, title] of [
    t("待核实", "Unverified"),
    t("人工已复现", "User reproduced"),
    t("其他检查记录", "Other checks"),
  ].entries()) {
    const list = z.leads.filter((l) => group(l) === k);
    if (!list.length) continue;
    el(view, "h2", title + " · " + list.length);
    for (const l of list) {
      const a = el(view, "article");
      el(
        a,
        "h3",
        label(l.kind) +
          " · " +
          (l.result
            ? label(l.result)
            : l.analysis
              ? label(l.analysis)
              : t("代码对照", "Code comparison")),
      );
      el(a, "p", l.path);
      if (l.deep) {
        el(
          a,
          "p",
          l.complete
            ? t("深度 · 已读取完整文件", "Deep · full file read")
            : t("深度 · 仅限上下文片段", "Deep · partial context"),
        );
        if (l.related)
          link(
            a,
            t("关联文件 · ", "Related · ") + l.related,
            "https://github.com/makecindy/cindy/blob/" +
              l.tip +
              "/" +
              l.related +
              "#L1",
          );
        if (l.noBase)
          el(
            a,
            "p",
            t(
              "父版本未找到同路径文件，需另找对照。",
              "No prior file at that path. Supply a separate control.",
            ),
            "warn",
          );
      }
      if (l.taskId)
        btn(a, t("打开这次分析的任务 ›", "Open this analysis task ›"), () =>
          request("openAnalysis", { id: l.taskId }),
        );
      if (l.replay) {
        const block = el(a, "div", null, "replay");
        el(
          block,
          "strong",
          t("模拟重放 · 需人工复核", "Synthetic replay · verify manually"),
        );
        el(
          block,
          "p",
          t(
            "输入 · 旧规则 → 新规则。未运行真实客户端。",
            "Input · prior → current. Client not executed.",
          ),
        );
        const output = el(
          block,
          "pre",
          l.replay.trials
            .map((v) => v.input + " · " + v.base + " → " + v.current)
            .join("\n"),
        );
        btn(block, t("重跑对照 · 0 token", "Replay · 0 tokens"), async () => {
          const result = await request("replay", { key: l.key });
          output.textContent = result.trace;
          flash(
            t("重放完成，差异数 ", "Replay differences · ") +
              result.differences,
          );
        });
      }
      if (l.report) {
        const report = el(a, "div", null, "case");
        el(
          report,
          "b",
          l.report.ran
            ? t("AI 报告已测试 · 待复核", "AI reports a run · verify")
            : t("AI 静态研判 · 未实测", "AI review · not tested"),
        );
        for (const [name, key] of [
          [t("步骤", "Steps"), "steps"],
          [t("对照", "Control"), "control"],
          [t("结果", "Result"), "observed"],
          [t("影响", "Impact"), "impact"],
        ])
          el(report, "p", name + " · " + l.report[key]);
      }
      for (const [oid, no, excerpt] of [
        [l.base, l.oldLine, l.before],
        [l.head, l.line, l.after],
      ]) {
        if (oid === l.base && l.noBase) continue;
        const path = l.path.split("/").map(encodeURIComponent).join("/");
        link(
          a,
          oid.slice(0, 8) + " · L" + no + " ↗",
          "https://github.com/makecindy/cindy/blob/" +
            oid +
            "/" +
            path +
            "#L" +
            no,
        );
        el(a, "pre", excerpt);
      }
      el(a, "p", l.how);
      link(
        a,
        t("查看完整变更 ↗", "See the full change ↗"),
        "https://github.com/makecindy/cindy/commit/" + l.head,
      );
      el(
        a,
        "p",
        l.dupes.length
          ? t("可能相关，已跳过模型", "Related work. Model skipped.")
          : t(
              "未见关键词匹配，仍需查重。",
              "No keyword match. Verify duplicates.",
            ),
      );
      for (const n of l.dupes)
        link(
          a,
          "#" + n + " ↗ ",
          "https://github.com/makecindy/cindy/issues/" + n,
        );
      const box = el(a, "div");
      if (l.proof)
        btn(box, t("打开修复清单", "Open repair checklist"), async () =>
          checklist(box, await request("trunkBrief", { key: l.key })),
        );
      else {
        const b = details(
          box,
          t("记录复现与影响", "Reproduce & record impact"),
        );
        const fields = [
          t("环境、步骤和输入", "Environment, steps and inputs"),
          t("目标提交行为或测量值", "Target behavior or measurement"),
          l.noBase
            ? t("独立可靠对照及预期", "Independent control and expectation")
            : t("父提交同条件对照", "Control on parent"),
          t("影响、预期和查重结果", "Impact, expectation and duplicate check"),
        ].map((label) => {
          const v = el(el(b, "label", label), "textarea");
          v.maxLength = 160;
          return v;
        });
        el(
          b,
          "p",
          t("仅保存本机。请勿填入秘密。", "Local only. Exclude secrets."),
        );
        btn(
          b,
          t("确认复现并生成修复清单", "Confirm & prepare checklist"),
          async () =>
            checklist(
              box,
              await request("proveTrunk", {
                key: l.key,
                fields: fields.map((v) => v.value),
              }),
            ),
        );
      }
      const rm = details(a, t("排除或清理", "Dismiss or clear"));
      btn(rm, t("删除本地记录", "Remove local record"), () =>
        update("discard", { key: l.key }),
      );
    }
  }
}
