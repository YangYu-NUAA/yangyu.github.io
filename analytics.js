/* ============================================================
   余洋个人主页 — 轻量浏览统计
   - 构建时嵌入 GoatCounter 公开计数快照，桌面隐私设置/插件不会让数字消失
   - 普通访客再尝试运行时刷新；DNT、本机退出统计时不发送跟踪请求
   - GoatCounter 官方 count.js，无 Cookie；只统计页面浏览，不追踪点击事件
   - 仅在生产域名加载；localhost、file、webdriver 不计数
   - 复用官方 skipgc 本机退出标记，支持页面按钮与 #toggle-goatcounter
   ============================================================ */
(function () {
  "use strict";

  const config = window.HOMEPAGE_ANALYTICS;
  const stats = document.getElementById("siteStats");
  const countEl = document.getElementById("visitorCount");
  const optOut = document.getElementById("statsOptOut");
  if (!config || !stats || !countEl || !optOut) return;

  const root = document.documentElement;
  const hostname = window.location.hostname.toLowerCase();
  const isProduction = hostname === String(config.hostname).toLowerCase();
  const dnt = navigator.doNotTrack === "1" || navigator.doNotTrack === "yes" || navigator.msDoNotTrack === "1";
  const automated = Boolean(navigator.webdriver);
  if (!isProduction || automated) return;

  const readOptOut = () => {
    try { return localStorage.getItem("skipgc") === "t"; } catch (_) { return false; }
  };
  const writeOptOut = (disabled) => {
    try {
      if (disabled) localStorage.setItem("skipgc", "t");
      else localStorage.removeItem("skipgc");
      return true;
    } catch (_) {
      return false;
    }
  };
  const isChinese = () => root.lang === "zh-CN";
  const isValidCount = (value) => typeof value === "string" && /^[0-9][0-9,.\s]*$/.test(value.trim());
  const hasInitialCount = isValidCount(config.initialCount);
  let trackerLoaded = false;

  function updateTitle(updatedAt) {
    let suffix = "";
    if (updatedAt) {
      const date = new Date(updatedAt);
      if (!Number.isNaN(date.getTime())) {
        suffix = isChinese()
          ? `（更新于 ${date.toLocaleString()}）`
          : ` (updated ${date.toLocaleString()})`;
      }
    }
    stats.title = (isChinese() ? "GoatCounter 聚合浏览统计" : "Aggregate pageview statistics by GoatCounter") + suffix;
  }

  function updateOptOutUI() {
    if (dnt) {
      optOut.hidden = true;
      return;
    }
    const optedOut = readOptOut();
    optOut.hidden = false;
    optOut.textContent = optedOut
      ? (isChinese() ? "恢复统计" : "Resume stats")
      : (isChinese() ? "不计我的访问" : "Exclude me");
    optOut.title = optedOut
      ? (isChinese() ? "恢复本机浏览统计" : "Resume pageview counting on this browser")
      : (isChinese() ? "本机不再计入浏览统计（当前页面已计入）" : "Stop counting this browser (current page already counted)");
    optOut.setAttribute("aria-label", optOut.title);
  }

  function showCount(value, updatedAt) {
    countEl.textContent = value.trim();
    if (config.showCounter !== false) {
      stats.hidden = false;
      stats.dataset.analyticsState = "ready";
      if (updatedAt) stats.dataset.countUpdatedAt = updatedAt;
      updateTitle(updatedAt);
      updateOptOutUI();
    }
  }

  function loadTracker() {
    if (trackerLoaded || dnt || readOptOut()) return;
    trackerLoaded = true;
    window.goatcounter = {
      allow_local: false,
      no_events: true,
      referrer: "",
    };
    const script = document.createElement("script");
    script.async = true;
    script.src = "https://gc.zgo.at/count.js";
    script.setAttribute("data-goatcounter", config.endpoint);
    script.setAttribute("referrerpolicy", "no-referrer");
    script.onerror = () => {
      stats.dataset.analyticsState = "tracker-blocked";
    };
    document.body.appendChild(script);
  }

  // 兼容 GoatCounter 官方的本机切换 URL。
  if (window.location.hash === "#toggle-goatcounter") {
    writeOptOut(!readOptOut());
    history.replaceState(null, "", window.location.pathname + window.location.search);
    window.location.reload();
    return;
  }

  optOut.addEventListener("click", () => {
    const nextOptedOut = !readOptOut();
    if (!writeOptOut(nextOptedOut)) return;
    if (!nextOptedOut) {
      window.location.reload();
      return;
    }
    stats.dataset.tracking = "opted-out";
    updateOptOutUI();
  });

  updateTitle(config.countUpdatedAt);
  stats.dataset.tracking = dnt ? "dnt" : (readOptOut() ? "opted-out" : "enabled");

  // 先显示部署前取得的真实快照。DNT 和本机退出只阻止跟踪，不隐藏聚合计数。
  if (hasInitialCount) showCount(config.initialCount, config.countUpdatedAt);

  // 尊重 DNT 与 skipgc：不请求第三方公开计数，也不加载官方跟踪脚本。
  if (dnt || readOptOut()) return;

  // 已有快照即说明站点已注册，可以立即加载计数脚本；运行时刷新失败也不影响显示。
  if (hasInitialCount) loadTracker();

  async function refreshCount() {
    const counterUrl = config.endpoint.replace(/\/count$/, "/counter/TOTAL.json") +
      "?no_branding=1&rnd=" + Date.now();
    try {
      const response = await fetch(counterUrl, {
        credentials: "omit",
        cache: "no-store",
        referrerPolicy: "no-referrer",
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (!isValidCount(data.count)) throw new Error("invalid count");
      showCount(data.count, new Date().toISOString());
      loadTracker();
    } catch (_) {
      if (!hasInitialCount) {
        stats.dataset.analyticsState = "unavailable";
      } else {
        stats.dataset.analyticsState = "snapshot";
      }
    }
  }

  refreshCount();
})();
