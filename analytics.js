/* ============================================================
   余洋个人主页 — 轻量浏览统计
   - GoatCounter 官方 count.js，无 Cookie；只统计页面浏览，不追踪点击事件
   - 仅在生产域名加载；localhost、file、webdriver、DNT 默认不计数
   - 复用官方 skipgc 本机退出标记，支持页面按钮与 #toggle-goatcounter
   - 先读取公开计数器；站点未注册/未开启计数时不加载跟踪脚本、不显示假数字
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
  if (!isProduction || dnt || automated) return;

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
  stats.title = isChinese() ? "GoatCounter 聚合浏览统计" : "Aggregate pageview statistics by GoatCounter";

  // 兼容 GoatCounter 官方的本机切换 URL。
  if (window.location.hash === "#toggle-goatcounter") {
    writeOptOut(!readOptOut());
    history.replaceState(null, "", window.location.pathname + window.location.search);
    window.location.reload();
    return;
  }

  function showRestoreOnly() {
    stats.hidden = false;
    countEl.parentElement.hidden = true;
    optOut.hidden = false;
    optOut.textContent = isChinese() ? "恢复统计" : "Resume stats";
    optOut.title = isChinese() ? "恢复本机浏览统计" : "Resume pageview counting on this browser";
    optOut.setAttribute("aria-label", optOut.title);
  }

  if (readOptOut()) {
    showRestoreOnly();
    optOut.addEventListener("click", () => {
      if (writeOptOut(false)) window.location.reload();
    });
    return;
  }

  optOut.addEventListener("click", () => {
    if (!writeOptOut(true)) return;
    showRestoreOnly();
  });

  async function init() {
    const counterUrl = config.endpoint.replace(/\/count$/, "/counter/TOTAL.json") +
      "?no_branding=1&rnd=" + Date.now();
    let data;
    try {
      const response = await fetch(counterUrl, {
        credentials: "omit",
        cache: "no-store",
        referrerPolicy: "no-referrer",
      });
      if (!response.ok) return;
      data = await response.json();
    } catch (_) {
      return;
    }

    const value = typeof data.count === "string" ? data.count.trim() : "";
    if (!/^[0-9][0-9,.\s]*$/.test(value)) return;
    countEl.textContent = value;
    if (config.showCounter !== false) {
      stats.hidden = false;
      optOut.hidden = false;
      optOut.textContent = isChinese() ? "不计我的访问" : "Exclude me";
      optOut.title = isChinese() ? "本机不再计入浏览统计（当前页面已计入）" : "Stop counting this browser (current page already counted)";
      optOut.setAttribute("aria-label", optOut.title);
    }

    // 只有公开计数器可读时才加载官方跟踪脚本，避免未注册站点产生无效请求。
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
      if (config.showCounter === false) stats.hidden = true;
    };
    document.body.appendChild(script);
  }

  init();
})();
