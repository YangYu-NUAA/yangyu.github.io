#!/usr/bin/env node
/* analytics.js 的无网络单元验收：生产域名、本机退出、本地预览、DNT、异常响应。 */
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
  const stats = { hidden: true };
  const elements = { siteStats: stats, visitorCount: countEl, statsOptOut: optOut };
  let fetchCalls = 0;
  let reloads = 0;
  const context = {
    window: {
      HOMEPAGE_ANALYTICS: options.config || {
        endpoint: "https://yangyu.goatcounter.com/count",
        hostname: "yangyu-nuaa.github.io",
        showCounter: true,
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

const production = createHarness();
await flush();
check("生产域名读取公开计数", production.fetchCalls === 1 && production.countEl.textContent === "1,234" && production.stats.hidden === false);
check("读取成功后才加载官方脚本", production.scripts.length === 1 && production.scripts[0].src === "https://gc.zgo.at/count.js" && production.scripts[0]["data-goatcounter"] === "https://yangyu.goatcounter.com/count");
check("默认不追踪点击事件", production.context.window.goatcounter.no_events === true && production.context.window.goatcounter.allow_local === false);
production.listeners.click();
check("本机退出复用 skipgc 并隐藏读数", production.store.get("skipgc") === "t" && production.countEl.parentElement.hidden === true && production.optOut.textContent === "恢复统计");

const optedOut = createHarness({ storage: { skipgc: "t" } });
await flush();
check("下次访问保持退出且可恢复", optedOut.fetchCalls === 0 && optedOut.stats.hidden === false && optedOut.countEl.parentElement.hidden === true && optedOut.optOut.textContent === "恢复统计");
optedOut.listeners.click();
check("恢复统计后刷新", optedOut.store.has("skipgc") === false && optedOut.reloads === 1);

const local = createHarness({ hostname: "localhost" });
await flush();
check("localhost 不请求统计", local.fetchCalls === 0 && local.scripts.length === 0 && local.stats.hidden === true);

const dnt = createHarness({ dnt: "1" });
await flush();
check("DNT 不请求统计", dnt.fetchCalls === 0 && dnt.scripts.length === 0);

const invalid = createHarness({ payload: { count: "not-a-number" } });
await flush();
check("异常计数不显示假数字", invalid.fetchCalls === 1 && invalid.countEl.textContent === "—" && invalid.stats.hidden === true && invalid.scripts.length === 0);

const offline = createHarness({ fetchError: true });
await flush();
check("离线时静默隐藏", offline.fetchCalls === 1 && offline.stats.hidden === true && offline.scripts.length === 0);

for (const [name, ok] of results) console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
process.exit(results.every(([, ok]) => ok) ? 0 : 1);
