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
  unread;
const t = (z, e) => (cn ? z : e),
  stamp = (time) =>
    time
      ? new Date(time).toLocaleTimeString(cn ? "zh-CN" : "en", {
          hour: "2-digit",
          minute: "2-digit",
        })
      : "—";
const names = {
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
  CAP: ["已关注或已达到 24 条上限", "Already followed or at the 24 PR limit"],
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
function link(p, title, url, cls) {
  const x = el(p, "a", title, cls);
  x.href = url;
  x.rel = "noopener noreferrer";
  return x;
}
function btn(p, text, fn, cls) {
  const x = el(p, "button", text, cls);
  x.onclick = () => run(fn);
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
async function run(fn) {
  if (busy) return;
  busy = true;
  view.classList.add("pulse");
  say(t("核对中…", "Checking…"));
  try {
    await fn();
    if (["核对中…", "Checking…"].includes($("status").textContent)) say();
  } catch (e) {
    say(label(e.message) + " · " + t("刷新后重试", "Refresh to check"), true);
  } finally {
    view.classList.remove("pulse");
    busy = false;
  }
}
function request(op, data = {}) {
  const requestId =
    Date.now().toString(36) + Math.random().toString(36).slice(2);
  const payload = { type: "ask", op, requestId, revision: rev, ...data };
  return new Promise((resolve, reject) => {
    const send = () => bc.postMessage(payload);
    const retry = ["board", "options", "links", "brief", "status"].includes(op)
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
      op === "manual" ? 160000 : 90000,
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
    t("主干", "Mainline"),
    t("余量巡检", "Budget"),
  ].forEach((x, k) =>
    btn(
      $("tabs"),
      x,
      async () => {
        tab = [0, 1, 3, 2][k];
        page = 1;
        await refresh();
      },
      tab === [0, 1, 3, 2][k] ? "active" : "",
    ),
  );
}
async function update(op, data = {}) {
  await request(op, data);
  await refresh();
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
function row(r) {
  const n = r.n,
    i = r.track,
    a = el(view, "article"),
    closed = r.state !== "OPEN";
  link(a, "#" + n + "  " + r.title + " ↗", r.url, "link");
  const tags = el(a, "div", null, "tags"),
    tag = (x, c) => el(tags, "span", x, c);
  if (closed) tag(label(r.state));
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
  if (i.problem) el(a, "p", label(i.problem), "warn");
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
    el(a, "p", t("等待复核额度与空闲状态", "Waiting for quota and idle task"));
  if (i.delivery)
    el(a, "p", t("续接回执 · ", "Wake receipt · ") + label(i.delivery));
  const manage = details(
    a,
    i.bound
      ? t("已关联原任务", "Original task linked")
      : t("续接与关注设置", "Task & watch settings"),
  );
  if (!closed && !i.manual) {
    el(
      manage,
      "p",
      t(
        "只选此 PR 的本机专用任务，不与 GitHub 自动跟进并用。开启余量巡检后，观察到移除标签并核实额度才会续接。请在原任务的「任务插件」中选中本插件，失败策略选停止，以拦截受支持的后续模型请求。",
        "Use a dedicated local task without other watchers. Enable budget for a recheck after label removal. Select Radar in task plugins with stop-on-failure to guard supported model requests.",
      ),
    );
    if (i.bound)
      btn(manage, t("解除关联", "Unlink"), () => update("unbind", { n }));
    else
      btn(manage, t("查找原任务", "Find linked tasks"), async () => {
        const list = await request("links", { n });
        if (!list.length)
          return say(t("未找到关联的本机任务", "No linked local task"));
        const b = el(manage, "div"),
          x = select(
            b,
            list.map((v) => v.title + " · " + v.id.slice(0, 8)),
          );
        btn(b, t("关联所选任务", "Link selection"), () =>
          update("bind", { n, id: list[x.selectedIndex].id }),
        );
      });
  }
  const del = details(
    manage,
    t("移除关注及本地证据", "Remove watch and evidence"),
  );
  btn(del, t("确认移除", "Confirm removal"), () => update("remove", { n }));
}

function budgetPanel(d) {
  const current = d.prefs,
    auto = d.list.filter((m) => m.native && m.sub);
  el(
    view,
    "h2",
    current.auto
      ? t("已开启", "Enabled")
      : t("自动工作已关闭", "Automatic work off"),
  );
  if (current.auto)
    btn(view, t("停止自动工作", "Stop automation"), () => update("off"));
  el(
    view,
    "p",
    t(
      "只读观察不耗模型额度。每次决策只分级一条线索，或仅唤醒一个已绑定的原任务。整轮 token 无法封顶。每 15 分钟最多一份。",
      "Observation uses no model. One lead per decision or one linked task wake. Tokens per resumed turn cannot be capped. One unit every 15 minutes.",
    ),
  );
  const box = el(view, "article");
  el(
    box,
    "h3",
    t("过去 24 小时 · ", "Last 24h · ") + d.used + " / " + current.limit,
  );
  el(
    box,
    "p",
    t(
      "只允许本机单一订阅账号。所有可见窗口都要有 3 分钟内的读数并高于预留。普通任务优先。",
      "Only a single local subscription per provider. Every reported window must be fresher than three minutes and above reserve. Other tasks take priority.",
    ),
  );
  el(box, "label", t("自动决策模型", "Automatic decision model"));
  const x = select(box, [
    t("仅允许原任务续接", "Task rechecks only"),
    ...auto.map(
      (m) =>
        m.label +
        " · " +
        m.provider +
        " · " +
        (m.left === null ? t("余量未知", "Unknown") : m.left + "%"),
    ),
  ]);
  x.selectedIndex =
    1 +
    auto.findIndex(
      (m) =>
        m.id === current.model?.id && m.provider === current.model?.provider,
    );
  if (!auto.length)
    el(
      box,
      "p",
      t(
        "没有合适的原生订阅决策模型。仍可手动复现或在具体线索下单次划拨。",
        "No eligible native subscription. Reproduce manually or allocate once on a lead.",
      ),
    );
  const entry = el(box, "label"),
    trunk = el(entry, "input");
  trunk.type = "checkbox";
  trunk.checked = !!current.trunk;
  el(
    entry,
    "span",
    t(
      "独立巡检主干（需原生模型）",
      "Check mainline independently (native model required)",
    ),
  );
  el(
    box,
    "p",
    t(
      "即使没有关注或全部在等讨论，也会筛查近期功能和性能变更。只将公开代码短片段交给选中模型。",
      "Even without active PRs, screen recent behavior and performance changes. Only short public code excerpts go to the selected model.",
    ),
  );
  const reserve = field(
      box,
      t("每个窗口预留 % · 10–90", "Reserve % · 10–90"),
      current.reserve,
      "number",
    ),
    limit = field(
      box,
      t("滚动 24 小时上限 · 1–10 份", "Rolling 24h limit · 1–10 units"),
      current.limit,
      "number",
    );
  btn(
    box,
    t("确认并启用", "Review & enable"),
    () =>
      update("prefs", {
        trunk: trunk.checked,
        reserve: Number(reserve.value),
        limit: Number(limit.value),
        model: auto[x.selectedIndex - 1] || null,
      }),
    "primary",
  );
  el(
    view,
    "p",
    t(
      "任何窗口过期、未知、低于门槛或任务忙时不自动消耗。API、共享和远程线路均不自动使用。不会自动切换到其他模型。",
      "Stale, unknown or low capacity and busy tasks stop automatic use. No API, shared or remote fallback.",
    ),
  );
}
async function refresh() {
  renderTabs();
  $("heading").textContent = [
    t("我的开放 PR", "My open PRs"),
    t("已关注", "Watching"),
    t("余量巡检", "Spare capacity"),
    t("主干线索", "Mainline leads"),
  ][tab];
  const d = await request(tab >= 2 ? "options" : "board", {
    page,
    watched: tab === 1,
  });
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
      ? t("已开启余量巡检", "Budget enabled")
      : t("仅观察", "Monitor only")) +
    (d.lastIssue ? " · " + label(d.lastIssue) : "");
  if (tab === 3) return mainline(d);
  if (tab === 2) return budgetPanel(d);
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
    if (d.events.length) {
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
    [d.rows.filter((v) => v.held).length, t("本页等待讨论", "Held on page")],
  ]) {
    const a = el(counts, "div");
    el(a, "strong", k);
    el(a, "span", title);
  }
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
    [0, t("跟进中", "Open")],
    [1, label("HOLD")],
    [2, t("已结束", "Finished")],
  ]) {
    const rows = d.rows.filter(
      (v) => (v.state !== "OPEN" ? 2 : v.held ? 1 : 0) === key,
    );
    if (!rows.length) continue;
    el(view, "h2", title + " · " + rows.length);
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
  if (tab === 1 && unread != null) {
    const token = unread;
    requestAnimationFrame(() => window.cindyMobile?.contentRendered?.(token));
  }
}
async function init() {
  try {
    const c = (await (await fetch("/app-context")).json()).context;
    cn = (c.uiLocale ?? c.locale) === "zh-CN";
  } catch {}
  document.documentElement.lang = cn ? "zh-CN" : "en";
  $("refresh").textContent = t("↻ 刷新", "↻ Refresh");
  if (!window.cindyMobile)
    try {
      await fetch("/wake", { signal: AbortSignal.timeout(5000) });
    } catch {}
  await refresh();
}
$("refresh").onclick = () => run(refresh);
window.cindyMobile?.onUnread?.((x) => {
  unread = x;
});
run(init);

function mainline(d) {
  const z = d.trunk,
    active = d.prefs.auto && d.prefs.trunk;
  el(
    view,
    "h2",
    active
      ? t("主干巡检已开启", "Mainline enabled")
      : t("主干巡检已关闭", "Mainline off"),
  );
  if (active)
    btn(view, t("暂停主干巡检", "Pause mainline"), () => update("stopTrunk"));
  else
    btn(view, t("到余量设置启用", "Open budget settings"), async () => {
      tab = 2;
      await refresh();
    });
  el(
    view,
    "p",
    t(
      "与 PR 关注分开运行。只看默认分支近 7 天最新 12 个提交。每轮最多 2 个，每 30 分钟至多一轮，每 24 小时最多 6 轮。取前 30 个文件的有限片段。",
      "Independent of watched PRs. Latest 12 commits from the past week. Up to two commits per 30-minute round, six rounds per 24h. Samples up to 30 files.",
    ),
  );
  if (z)
    el(
      view,
      "p",
      (z.branch || "—") +
        " · " +
        stamp(z.at) +
        " · " +
        (z.problem ? label(z.problem) : t("已检查", "Checked")),
    );
  el(
    view,
    "p",
    t(
      "保留最近 6 条，优先保留已复现记录。下列候选需人工验证，模型只分级。",
      "Up to six leads, keeping reproduced cases first. Decisions only rank leads. Verify manually.",
    ),
  );
  for (const confirmed of [false, true]) {
    const list = (z?.leads || []).filter((l) => !!l.proof === confirmed);
    el(
      view,
      "h2",
      (confirmed
        ? t("人工已复现", "User reproduced")
        : t("待核实", "Unverified")) +
        " · " +
        list.length,
    );
    for (const l of list) {
      const a = el(view, "article");
      el(
        a,
        "h3",
        label(l.kind) +
          " · " +
          (l.result ? label(l.result) : t("代码对照", "Code comparison")),
      );
      el(a, "p", l.path);
      for (const [oid, no, excerpt] of [
        [l.base, l.oldLine, l.before],
        [l.head, l.line, l.after],
      ]) {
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
          t("父提交同条件对照", "Control on parent"),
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
