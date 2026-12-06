/* ============================================================
   余洋个人主页 — 可开关的低音量圣诞音乐
   使用 Web Audio 实时合成公有领域旋律 Jingle Bells；
   不加载外部音频文件，默认关闭，仅在用户点击后播放。
   ============================================================ */
(function () {
  "use strict";

  const button = document.getElementById("musicToggle");
  if (!button) return;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;

  const root = document.documentElement;
  const noteFrequencies = {
    C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, C5: 523.25,
  };
  const beat = 0.34;
  const melody = [
    ["E4", 1], ["E4", 1], ["E4", 2],
    ["E4", 1], ["E4", 1], ["E4", 2],
    ["E4", 1], ["G4", 1], ["C4", 1.5], ["D4", 0.5], ["E4", 4],
    ["F4", 1], ["F4", 1], ["F4", 1.5], ["F4", 0.5],
    ["F4", 1], ["E4", 1], ["E4", 1], ["E4", 0.5], ["E4", 0.5],
    ["E4", 1], ["D4", 1], ["D4", 1], ["E4", 1], ["D4", 2], ["G4", 2],
    ["E4", 1], ["E4", 1], ["E4", 2],
    ["E4", 1], ["E4", 1], ["E4", 2],
    ["E4", 1], ["G4", 1], ["C4", 1.5], ["D4", 0.5], ["E4", 4],
    ["F4", 1], ["F4", 1], ["F4", 1.5], ["F4", 0.5],
    ["F4", 1], ["E4", 1], ["E4", 1], ["E4", 0.5], ["E4", 0.5],
    ["G4", 1], ["G4", 1], ["F4", 1], ["D4", 1], ["C4", 4],
  ];

  let context = null;
  let master = null;
  let loopTimer = null;
  let playing = false;
  const oscillators = new Set();

  function buildGraph() {
    context = new AudioContextClass();
    master = context.createGain();
    master.gain.value = 0;

    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 2200;
    filter.Q.value = 0.4;
    master.connect(filter);
    filter.connect(context.destination);

    const delay = context.createDelay(0.5);
    delay.delayTime.value = 0.18;
    const feedback = context.createGain();
    feedback.gain.value = 0.14;
    const wet = context.createGain();
    wet.gain.value = 0.16;
    master.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(wet);
    wet.connect(context.destination);
  }

  function addTone(frequency, start, duration) {
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = "triangle";
    oscillator.frequency.setValueAtTime(frequency, start);
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.linearRampToValueAtTime(0.16, start + 0.018);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration * 0.96);
    oscillator.connect(envelope);
    envelope.connect(master);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.04);
    oscillators.add(oscillator);
    oscillator.addEventListener("ended", () => {
      oscillators.delete(oscillator);
      oscillator.disconnect();
      envelope.disconnect();
    }, { once: true });

    const harmonic = context.createOscillator();
    const harmonicGain = context.createGain();
    harmonic.type = "sine";
    harmonic.frequency.setValueAtTime(frequency * 2, start);
    harmonicGain.gain.setValueAtTime(0.0001, start);
    harmonicGain.gain.linearRampToValueAtTime(0.028, start + 0.012);
    harmonicGain.gain.exponentialRampToValueAtTime(0.0001, start + duration * 0.72);
    harmonic.connect(harmonicGain);
    harmonicGain.connect(master);
    harmonic.start(start);
    harmonic.stop(start + duration * 0.8 + 0.03);
    oscillators.add(harmonic);
    harmonic.addEventListener("ended", () => {
      oscillators.delete(harmonic);
      harmonic.disconnect();
      harmonicGain.disconnect();
    }, { once: true });
  }

  function scheduleLoop() {
    if (!playing || !context) return;
    const start = context.currentTime + 0.08;
    let cursor = start;
    for (const [note, length] of melody) {
      const duration = length * beat;
      addTone(noteFrequencies[note], cursor, duration);
      cursor += duration;
    }
    const loopLength = cursor - start;
    loopTimer = window.setTimeout(scheduleLoop, Math.max(500, (loopLength - 0.12) * 1000));
  }

  function updateButton() {
    const xmas = root.dataset.scene === "xmas";
    button.hidden = !xmas;
    button.setAttribute("aria-pressed", String(playing));
    const chinese = root.lang === "zh-CN";
    const label = chinese
      ? (playing ? "关闭圣诞背景音乐" : "播放低音量圣诞背景音乐")
      : (playing ? "Stop Christmas background music" : "Play low-volume Christmas background music");
    button.title = label;
    button.setAttribute("aria-label", label);
    button.classList.toggle("playing", playing);
    if (context) button.dataset.audioState = context.state;
  }

  async function startMusic() {
    if (playing) return;
    if (!context) buildGraph();
    await context.resume();
    playing = true;
    const now = context.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(0.0001, now);
    master.gain.linearRampToValueAtTime(0.045, now + 0.8);
    scheduleLoop();
    updateButton();
  }

  function stopMusic() {
    playing = false;
    if (loopTimer) window.clearTimeout(loopTimer);
    loopTimer = null;
    for (const oscillator of oscillators) {
      try { oscillator.stop(); } catch (_) {}
    }
    oscillators.clear();
    if (context && master) {
      const now = context.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(0.0001, now + 0.25);
      window.setTimeout(() => {
        if (!playing && context && context.state === "running") {
          context.suspend().then(() => { button.dataset.audioState = context.state; }).catch(() => {});
        }
      }, 300);
    }
    updateButton();
  }

  button.addEventListener("click", () => {
    if (playing) stopMusic();
    else startMusic().catch(() => {
      playing = false;
      updateButton();
    });
  });

  window.addEventListener("homepage:scenechange", (event) => {
    if (event.detail.scene !== "xmas" && playing) stopMusic();
    updateButton();
  });

  document.addEventListener("visibilitychange", () => {
    if (!context || !playing) return;
    if (document.hidden) context.suspend();
    else context.resume();
  });

  updateButton();
})();
