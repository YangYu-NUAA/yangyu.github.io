#!/usr/bin/env node
/**
 * 在构建/部署前读取 GoatCounter 公开计数，生成本地快照。
 * 快照会嵌入页面，因此桌面端开启 DNT、本机退出统计或被插件拦截时，
 * 仍能显示最近一次构建取得的真实聚合计数。
 * 请求失败时保留已有快照，不阻塞静态站点构建。
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const sitePath = join(ROOT, "content", "site.json");
const snapshotPath = join(ROOT, "content", "analytics-count.json");

try {
  const site = JSON.parse(readFileSync(sitePath, "utf8"));
  const analytics = site.analytics || {};
  if (
    analytics.enabled !== true ||
    analytics.provider !== "goatcounter" ||
    !/^[a-z0-9-]+$/i.test(analytics.site_code || "")
  ) {
    console.log("GoatCounter 未启用，跳过公开计数快照。");
    process.exit(0);
  }

  const endpoint = `https://${analytics.site_code}.goatcounter.com/counter/TOTAL.json`;
  const response = await fetch(`${endpoint}?no_branding=1&rnd=${Date.now()}`, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  const count = typeof data.count === "string" ? data.count.trim() : "";
  if (!/^[0-9][0-9,.\s]*$/.test(count)) throw new Error("公开计数格式无效");

  const snapshot = {
    count,
    fetched_at: new Date().toISOString(),
    source: endpoint,
  };
  writeFileSync(snapshotPath, `${JSON.stringify(snapshot, null, 2)}\n`, "utf8");
  console.log(`GoatCounter 公开计数快照：${count}`);
} catch (error) {
  const hasSnapshot = existsSync(snapshotPath);
  console.warn(`GoatCounter 快照未更新：${error.message}`);
  console.warn(hasSnapshot ? "继续使用已有快照。" : "本次构建将不嵌入初始计数。");
}
