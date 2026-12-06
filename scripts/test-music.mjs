#!/usr/bin/env node
/* music.js 的无设备单元验收：点击启动、音量、循环、场景与后台暂停。 */
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../music.js", import.meta.url), "utf8");
const flush = async () => { await Promise.resolve(); await Promise.resolve(); };

class FakeParam {
  constructor(value = 0) { this.value = value; this.events = []; }
  setValueAtTime(value, time) { this.value = value; this.events.push(["set", value, time]); return this; }
  linearRampToValueAtTime(value, time) { this.events.push(["ramp", value, time]); return this; }
  exponentialRampToValueAtTime(value, time) { this.events.push(["exp", value, time]); return this; }
  cancelScheduledValues(time) { this.events.push(["cancel", time]); return this; }
}

class FakeNode {
  constructor() { this.connections = []; this.listeners = {}; this.disconnected = false; }
  connect(node) { this.connections.push(node); return node; }
  disconnect() { this.disconnected = true; this.connections = []; }
  addEventListener(type, handler) { this.listeners[type] = handler; }
  dispatch(type) { this.listeners[type]?.({}); }
}

class FakeGain extends FakeNode {
  constructor() { super(); this.gain = new FakeParam(1); }
}

class FakeOscillator extends FakeNode {
  constructor() { super(); this.frequency = new FakeParam(440); this.started = []; this.stopped = []; }
  start(time) { this.started.push(time); }
  stop(time) { this.stopped.push(time); }
}

class FakeFilter extends FakeNode {
  constructor() { super(); this.type = "lowpass"; this.frequency = new FakeParam(350); this.Q = new FakeParam(1); }
}

class FakeDelay extends FakeNode {
  constructor() { super(); this.delayTime = new FakeParam(0); }
}

class FakeAudioContext {
  static instances = [];
  constructor() {
    this.state = "suspended";
    this.currentTime = 0;
    this.destination = new FakeNode();
    this.gains = [];
    this.oscillators = [];
    this.listeners = {};
    FakeAudioContext.instances.push(this);
  }
  createGain() { const node = new FakeGain(); this.gains.push(node); return node; }
  createOscillator() { const node = new FakeOscillator(); this.oscillators.push(node); return node; }
  createBiquadFilter() { return new FakeFilter(); }
  createDelay() { return new FakeDelay(); }
  addEventListener(type, handler) { this.listeners[type] = handler; }
  dispatch(type) { this.listeners[type]?.({}); }
  async resume() { this.state = "running"; this.dispatch("statechange"); }
  async suspend() { this.state = "suspended"; this.dispatch("statechange"); }
}

function createHarness() {
  FakeAudioContext.instances = [];
  const buttonListeners = {};
  const windowListeners = {};
  const documentListeners = {};
  const labels = {
    ".music-label.zh-only": { textContent: "音乐" },
    ".music-label.en-only": { textContent: "Music" },
  };
  const button = {
    hidden: true,
    dataset: {},
    attributes: {},
    classList: { toggle() {} },
    querySelector(selector) { return labels[selector] || null; },
    addEventListener(type, handler) { buttonListeners[type] = handler; },
    setAttribute(name, value) { this.attributes[name] = value; },
  };
  const root = { dataset: { scene: "xmas" }, lang: "zh-CN" };
  const document = {
    documentElement: root,
    hidden: false,
    getElementById(id) { return id === "musicToggle" ? button : null; },
    addEventListener(type, handler) { documentListeners[type] = handler; },
  };
  let timerId = 0;
  const timers = new Map();
  const window = {
    AudioContext: FakeAudioContext,
    setTimeout(fn, delay) { const id = ++timerId; timers.set(id, { fn, delay }); return id; },
    clearTimeout(id) { timers.delete(id); },
    addEventListener(type, handler) { windowListeners[type] = handler; },
  };
  const context = {
    window,
    document,
    navigator: {},
    Set,
    Math,
    Error,
    Promise,
    console,
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  return {
    button,
    labels,
    root,
    document,
    buttonListeners,
    windowListeners,
    documentListeners,
    timers,
    get audio() { return FakeAudioContext.instances[0] || null; },
    runTimers() {
      for (const [id, timer] of [...timers]) {
        timers.delete(id);
        timer.fn();
      }
    },
  };
}

const results = [];
const check = (name, condition) => results.push([name, Boolean(condition)]);

const harness = createHarness();
check("默认关闭且不创建 AudioContext", harness.button.hidden === false && harness.button.attributes["aria-pressed"] === "false" && FakeAudioContext.instances.length === 0);

harness.buttonListeners.click();
await flush();
const audio = harness.audio;
check("真实点击处理启动音频并显示播放中", audio?.state === "running" && harness.button.attributes["aria-pressed"] === "true" && harness.labels[".music-label.zh-only"].textContent === "播放中");
check("主增益提升到清晰可闻的 0.12", audio?.gains?.[0]?.gain?.events?.some((event) => event[0] === "ramp" && event[1] === 0.12));
check("完整旋律被调度且下一轮计时器已建立", audio?.oscillators?.length === 102 && harness.timers.size === 1);

harness.buttonListeners.click();
check("再次点击停止全部振荡器", harness.button.attributes["aria-pressed"] === "false" && audio.oscillators.every((oscillator) => oscillator.stopped.length >= 2));
harness.runTimers();
check("停止后挂起 AudioContext", audio.state === "suspended" && harness.button.dataset.audioState === "suspended");

harness.buttonListeners.click();
await flush();
harness.root.dataset.scene = "daily";
harness.windowListeners["homepage:scenechange"]({ detail: { scene: "daily" } });
harness.runTimers();
check("切回日常场景时停止并隐藏音乐按钮", harness.button.hidden === true && harness.button.attributes["aria-pressed"] === "false" && audio.state === "suspended");

harness.root.dataset.scene = "xmas";
harness.windowListeners["homepage:scenechange"]({ detail: { scene: "xmas" } });
harness.buttonListeners.click();
await flush();
harness.document.hidden = true;
harness.documentListeners.visibilitychange();
await flush();
check("标签页隐藏时暂停音频", audio.state === "suspended");
harness.document.hidden = false;
harness.documentListeners.visibilitychange();
await flush();
check("标签页恢复时继续播放并重建循环计时", audio.state === "running" && harness.button.attributes["aria-pressed"] === "true" && harness.timers.size === 1);

for (const [name, ok] of results) console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
process.exit(results.every(([, ok]) => ok) ? 0 : 1);
