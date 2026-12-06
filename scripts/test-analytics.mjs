#!/usr/bin/env node
/* analytics.js 的无网络单元验收：快照、DNT、本机退出、本地预览、异常响应。 */
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../analytics.js", import.meta.url), "utf8");
const flush = () => new Promise((resolve) => setImmediate(resolve));

function createHarness(options = {}) {
  const store = new Map(Object.entries(options.storage || {}));
  const listeners = {};
  const scripts = [];
  const countEl = { textContent: "—", parentElement: { hidden: false } };
  const optOut = {
    hidden: true,
    textContent: "",
    title: "",
    attributes: {},
    addEventListener(type, handler) { listeners[type] = handler; },
    setAttribute(name, value) { this.attributes[name] = value; },
  };
  const stats = { hidden: true, dataset: {} };
  const elements = { siteStats: stats, visitorCount: countEl, statsOptOut: optOut };
  let fetchCalls = 0;
  let reloads = 0;
  const context = {
    window: {
      HOMEPAGE_ANALYTICS: {
        endpoint: "https://yangyu.goatcounter.com/count",
        hostname: "yangyu-nuaa.github.io",
        showCounter: true,
        ...(options.config || {}),
      },
      location: {
        hostname: options.hostname || "yangyu-nuaa.github.io",
        hash: options.hash || "",
        pathname: "/yangyu.github.io/",
        search: "",
        reload() { reloads++; },
      },
    },
    document: {
      documentElement: { lang: options.lang || "zh-CN" },
      getElementById(id) { return elements[id] || null; },
      createElement(tag) { return { tag, setAttribute(name, value) { this[name] = value; } }; },
      body: { appendChild(script) { scripts.push(script); } },
    },
    navigator: { doNotTrack: options.dnt || "0", msDoNotTrack: "0", webdriver: Boolean(options.webdriver) },
    localStorage: {
      getItem(key) { return store.has(key) ? store.get(key) : null; },
      setItem(key, value) { store.set(key, String(value)); },
      removeItem(key) { store.delete(key); },
    },
    history: { replaceState() {} },
    fetch: async (url) => {
      fetchCalls++;
      if (options.fetchError) throw new Error("offline");
      return {
        ok: options.responseOk !== false,
        json: async () => options.payload || { count: "1,234" },
      };
    },
    Date,
    Number,
    RegExp,
    Boolean,
    String,
    console,
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  return { context, stats, countEl, optOut, listeners, scripts, store, get fetchCalls() { return fetchCalls; }, get reloads() { return reloads; } };
}

const results = [];
function check(name, condition) {
  results.push([name, Boolean(condition)]);
}

const snapshotConfig = { initialCount: "1,234", countUpdatedAt: "2026-12-06T01:00:00.000Z" };

const production = createHarness({ config: snapshotConfig });
await flush();
check("生产域名先显示构建快照并尝试刷新", production.fetchCalls === 1 && production.countEl.textContent === "1,234" && production.stats.hidden === false);
check("有快照即加载官方脚本", production.scripts.length === 1 && production.scripts[0].src === "https://gc.zgo.at/count.js" && production.scripts[0]["data-goatcounter"] === "https://yangyu.goatcounter.com/count");
check("默认不追踪点击事件", production.context.window.goatcounter.no_events === true && production.context.window.goatcounter.allow_local === false);
production.listeners.click();
check("本机退出保留可见计数并显示恢复入口", production.store.get("skipgc") === "t" && production.countEl.parentElement.hidden === false && production.countEl.textContent === "1,234" && production.optOut.textContent === "恢复统计");

const optedOut = createHarness({ storage: { skipgc: "t" }, config: snapshotConfig });
await flush();
check("退出统计时不请求第三方但仍显示快照", optedOut.fetchCalls === 0 && optedOut.scripts.length === 0 && optedOut.stats.hidden === false && optedOut.countEl.textContent === "1,234" && optedOut.optOut.textContent === "恢复统计");
optedOut.listeners.click();
check("恢复统计后刷新", optedOut.store.has("skipgc") === false && optedOut.reloads === 1);

const dnt = createHarness({ dnt: "1", config: snapshotConfig });
await flush();
check("DNT 不发送统计请求但保留可见快照", dnt.fetchCalls === 0 && dnt.scripts.length === 0 && dnt.stats.hidden === false && dnt.countEl.textContent === "1,234" && dnt.optOut.hidden === true);

const local = createHarness({ hostname: "localhost", config: snapshotConfig });
await flush();
check("localhost 不请求也不显示统计", local.fetchCalls === 0 && local.scripts.length === 0 && local.stats.hidden === true);

const automated = createHarness({ webdriver: true, config: snapshotConfig });
await flush();
check("无头浏览器不请求统计", automated.fetchCalls === 0 && automated.scripts.length === 0 && automated.stats.hidden === true);

const invalid = createHarness({ payload: { count: "not-a-number" } });
await flush();
check("异常计数不显示假数字", invalid.fetchCalls === 1 && invalid.countEl.textContent === "—" && invalid.stats.hidden === true && invalid.scripts.length === 0);

const offline = createHarness({ fetchError: true });
await flush();
check("无快照且离线时静默隐藏", offline.fetchCalls === 1 && offline.stats.hidden === true && offline.scripts.length === 0);

const offlineWithSnapshot = createHarness({ fetchError: true, config: snapshotConfig });
await flush();
check("刷新失败时保留快照且仍可计数", offlineWithSnapshot.fetchCalls === 1 && offlineWithSnapshot.stats.hidden === false && offlineWithSnapshot.countEl.textContent === "1,234" && offlineWithSnapshot.scripts.length === 1 && offlineWithSnapshot.stats.dataset.analyticsState === "snapshot");

const hiddenCounter = createHarness({ config: { ...snapshotConfig, showCounter: false } });
await flush();
check("关闭公开数字时仍保留后台统计", hiddenCounter.stats.hidden === true && hiddenCounter.scripts.length === 1);

const runtimeOnly = createHarness();
await flush();
check("没有快照时运行时读取公开计数", runtimeOnly.fetchCalls === 1 && runtimeOnly.countEl.textContent === "1,234" && runtimeOnly.stats.hidden === false && runtimeOnly.scripts.length === 1);

for (const [name, ok] of results) console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
process.exit(results.every(([, ok]) => ok) ? 0 : 1);
