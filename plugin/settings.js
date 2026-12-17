(async () => {
  const $ = (id) => document.getElementById(id);
  const c = (await (await fetch("/app-context")).json()).context,
    cn = (c.uiLocale ?? c.locale) === "zh-CN",
    t = (a, b) => (cn ? a : b);
  document.documentElement.lang = cn ? "zh-CN" : "en";
  $("help").textContent = t(
    "在电脑上连接 GitHub CLI。点「使用」后在巡检面板中管理关注和预算。",
    "Connect GitHub CLI on the computer. Open the panel to manage PRs and budget.",
  );
  if (window.cindyMobile) return;
  async function read() {
    const a = (await (await fetch("/secrets")).json()).find(
      (x) => x.key === "github_token",
    );
    if (!a) return;
    $("more").hidden = false;
    $("info").textContent = a.saved
      ? t("已保存备用凭据", "Fallback saved")
      : t("未保存备用凭据", "No fallback");
    $("clear").disabled = !a.saved;
  }
  $("alt").textContent = t(
    "其他连接方式 · 只读备用 PAT",
    "Alternative · read-only fallback PAT",
  );
  $("save").textContent = t("存入保险库", "Save to vault");
  $("clear").textContent = t("清除备用", "Remove fallback");
  async function change(put) {
    const value = $("pat").value.trim();
    $("pat").value = "";
    if (put && !value) return;
    try {
      const r = await fetch(
        "/secrets/github_token",
        put
          ? { method: "PUT", body: JSON.stringify({ value }) }
          : { method: "DELETE" },
      );
      if (!r.ok) throw Error();
      await read();
    } catch {
      $("info").textContent = t(
        "未确认，重新打开详情核对",
        "Unconfirmed. Reopen details to verify.",
      );
    }
  }
  $("save").onclick = () => change(true);
  $("clear").onclick = () => change(false);
  await read();
})().catch(() => {});
