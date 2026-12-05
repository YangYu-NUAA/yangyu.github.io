/* ============================================================
   余洋个人主页 — ASCII 圣诞夜景（独立重实现）
   三层点云松树、字符网格、深度缓冲、绿金光照、装饰与粒子。
   ============================================================ */
(function () {
  "use strict";

  const canvas = document.getElementById("holidayOcean");
  const button = document.getElementById("sceneToggle");
  const captionStats = document.getElementById("xmasStats");
  const root = document.documentElement;
  const SCENE_KEY = "aust-homepage:scene";
  const TAU = Math.PI * 2;

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const random = (min, max) => min + Math.random() * (max - min);
  const noise = (x, y, z) => {
    const value = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
    return value - Math.floor(value);
  };

  const inSeason = () => {
    const now = new Date();
    return now.getMonth() === 11 || (now.getMonth() === 0 && now.getDate() <= 6);
  };
  const readScene = () => {
    try {
      const saved = localStorage.getItem(SCENE_KEY);
      if (saved === "daily" || saved === "xmas") return saved;
    } catch (_) {}
    return inSeason() ? "xmas" : "daily";
  };

  let scene = readScene();
  let engine = null;
  const label = () => root.lang === "zh-CN"
    ? { toXmas: "切换到圣诞场景：字符树、彩灯与礼物", toDaily: "切换到日常场景", xmas: "圣诞", daily: "日常" }
    : { toXmas: "Switch to Christmas: ASCII trees, lights and gifts", toDaily: "Switch to the everyday scene", xmas: "Christmas", daily: "Everyday" };

  function updateButton() {
    if (!button) return;
    button.hidden = false;
    const text = label();
    const xmas = scene === "xmas";
    button.setAttribute("aria-pressed", String(xmas));
    button.setAttribute("aria-label", xmas ? text.toDaily : text.toXmas);
    button.title = xmas ? text.toDaily : text.toXmas;
    const icon = button.querySelector(".scene-icon");
    const caption = button.querySelector(".scene-label");
    if (icon) icon.textContent = xmas ? "✦" : "🎄";
    if (caption) caption.textContent = xmas ? text.daily : text.xmas;
  }

  function applyScene(mode, persist) {
    scene = mode === "xmas" ? "xmas" : "daily";
    root.dataset.scene = scene;
    document.body.classList.toggle("xmas", scene === "xmas");
    if (persist) {
      try { localStorage.setItem(SCENE_KEY, scene); } catch (_) {}
    }
    updateButton();
    window.dispatchEvent(new CustomEvent("homepage:scenechange", { detail: { scene } }));
  }

  if (button) button.addEventListener("click", () => applyScene(scene === "xmas" ? "daily" : "xmas", true));
  window.addEventListener("storage", (event) => {
    if (event.key === SCENE_KEY && (event.newValue === "daily" || event.newValue === "xmas")) applyScene(event.newValue, false);
  });
  applyScene(scene, false);

  if (!canvas || !canvas.getContext) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const FOLIAGE_GLYPHS = ".:;+x*%8@";
  const TRUNK_GLYPHS = "#H|";
  const LIGHT_COLORS = [[255, 96, 80], [255, 209, 102], [120, 220, 255], [140, 255, 150], [255, 240, 220]];
  const LIGHT_GLYPHS = ["o", "*", "+"];
  const GIFT_COLORS = [
    { box: [214, 74, 64], ribbon: [255, 209, 102] },
    { box: [72, 116, 200], ribbon: [240, 244, 250] },
    { box: [58, 150, 96], ribbon: [255, 120, 100] },
  ];
  const LIGHT_VECTOR = (() => {
    const length = Math.hypot(-0.45, 0.78, -0.5);
    return { x: -0.45 / length, y: 0.78 / length, z: -0.5 / length };
  })();

  const FOLIAGE_PALETTE = (() => {
    const stops = [[20, 64, 40], [36, 104, 58], [70, 156, 84], [128, 196, 98], [212, 206, 110], [244, 214, 120]];
    const colors = [];
    for (let i = 0; i < 12; i++) {
      const position = (i / 11) * (stops.length - 1);
      const index = Math.floor(position);
      const next = Math.min(index + 1, stops.length - 1);
      const mix = position - index;
      const rgb = stops[index].map((channel, component) => Math.round(channel + (stops[next][component] - channel) * mix));
      colors.push(`rgba(${rgb[0]},${rgb[1]},${rgb[2]},${((0.42 + 0.55 * i / 11) * 0.48).toFixed(3)})`);
    }
    colors.push("rgba(122,92,64,0.32)", "rgba(146,110,78,0.42)", "rgba(96,72,50,0.28)");
    return colors;
  })();

  const CUBE_SAMPLES = (() => {
    const samples = [];
    const faces = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    const grid = [-1, -0.5, 0, 0.5, 1];
    for (const normal of faces) {
      const tangentA = normal[1] !== 0 || normal[2] !== 0 ? [1, 0, 0] : [0, 1, 0];
      const tangentB = normal[0] !== 0 || normal[2] !== 0 ? [0, 1, 0] : [0, 0, 1];
      for (const u of grid) {
        for (const v of grid) {
          samples.push({
            x: normal[0] + tangentA[0] * u + tangentB[0] * v,
            y: normal[1] + tangentA[1] * u + tangentB[1] * v,
            z: normal[2] + tangentA[2] * u + tangentB[2] * v,
            nx: normal[0], ny: normal[1], nz: normal[2],
            ribbon: Math.abs(u) < 0.3 || Math.abs(v) < 0.3,
          });
        }
      }
    }
    return samples;
  })();

  function makeTreeGeometry(foliageHeight, radius, trunkHeight, cellWidth) {
    const values = [];
    const tiers = [
      { base: trunkHeight, height: foliageHeight * 0.46, radius },
      { base: trunkHeight + foliageHeight * 0.27, height: foliageHeight * 0.46, radius: radius * 0.74 },
      { base: trunkHeight + foliageHeight * 0.54, height: foliageHeight * 0.46, radius: radius * 0.5 },
    ];
    const rings = 24;
    let salt = 1;
    for (const tier of tiers) {
      const slope = (tier.radius / tier.height) * 0.75;
      const normalLength = Math.hypot(1, slope);
      for (let ring = 0; ring <= rings; ring++) {
        const progress = ring / rings;
        const y = tier.base + progress * tier.height;
        const ringRadius = tier.radius * Math.pow(1 - progress, 0.92);
        const count = Math.max(8, Math.round((TAU * ringRadius) / (cellWidth * 0.5)));
        for (let sample = 0; sample < count; sample++) {
          const jitterA = noise(sample, ring, salt++);
          const jitterB = noise(sample + 7, ring + 3, salt);
          const angle = (sample / count) * TAU + (jitterA - 0.5) * 0.22;
          const r = ringRadius * (1 + (jitterB - 0.5) * 0.09);
          const cosine = Math.cos(angle);
          const sine = Math.sin(angle);
          values.push(
            cosine * r, y + (jitterA - 0.5) * 2.6, sine * r,
            cosine / normalLength, slope / normalLength, sine / normalLength,
            jitterB, 0,
          );
        }
      }
    }
    const trunkRadius = Math.max(6, radius * 0.07);
    const trunkSamples = Math.max(10, Math.round((TAU * trunkRadius) / (cellWidth * 0.6)));
    for (let ring = 0; ring <= 5; ring++) {
      const y = (ring / 5) * trunkHeight;
      for (let sample = 0; sample < trunkSamples; sample++) {
        const angle = (sample / trunkSamples) * TAU;
        const cosine = Math.cos(angle);
        const sine = Math.sin(angle);
        values.push(cosine * trunkRadius, y, sine * trunkRadius, cosine, 0, sine, noise(sample, ring, 99), 1);
      }
    }
    return { points: new Float32Array(values), tiers };
  }

  function radiusAt(tiers, y) {
    let radius = 0;
    for (const tier of tiers) {
      if (y < tier.base || y > tier.base + tier.height) continue;
      const progress = (y - tier.base) / tier.height;
      radius = Math.max(radius, tier.radius * Math.pow(1 - progress, 0.92));
    }
    return radius;
  }

  function makeLights(tiers, foliageHeight, trunkHeight, count) {
    const lights = [];
    for (let i = 0; i < count; i++) {
      const progress = (i + 0.5) / count;
      const y = trunkHeight + progress * foliageHeight * 0.96;
      const angle = i * 2.39996323;
      const radius = radiusAt(tiers, y) + 4;
      lights.push({
        x: Math.cos(angle) * radius, y, z: Math.sin(angle) * radius,
        color: i % LIGHT_COLORS.length,
        glyph: LIGHT_GLYPHS[i % LIGHT_GLYPHS.length],
        phase: random(0, TAU), frequency: random(0.7, 2.1), progress,
      });
    }
    return lights;
  }

  class ChristmasScene {
    constructor(target) {
      this.canvas = target;
      this.ctx = target.getContext("2d");
      this.width = 0;
      this.height = 0;
      this.dpr = 1;
      this.cellWidth = 12;
      this.cellHeight = 17;
      this.cols = 0;
      this.rows = 0;
      this.time = 6.5;
      this.wind = 0;
      this.flash = 0;
      this.raf = 0;
      this.lastFrame = 0;
      this.frameCount = 0;
      this.visible = true;
      this.trees = [];
      this.gifts = [];
      this.snow = [];
      this.sparkles = [];
      this.meteors = [];
      this.meteorTimer = random(0.8, 2);
      this.lightTotal = 0;
      this.fontFamily = '"Geist Mono Variable", ui-monospace, Menlo, Consolas, monospace';
      this.zbuffer = new Float32Array(0);
      this.glyphBuffer = new Uint8Array(0);
      this.colorBuffer = new Uint8Array(0);
      this.starKind = new Uint8Array(0);
      this.starPhase = new Float32Array(0);
      this.starFrequency = new Float32Array(0);
      this.starGlyph = new Uint8Array(0);
      this.buckets = Array.from({ length: FOLIAGE_PALETTE.length }, () => []);
      this.resize();
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      this.width = rect.width;
      this.height = rect.height;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.cellWidth = clamp(Math.round(this.width / 124), 8, 13);
      this.cellHeight = Math.round(this.cellWidth * 1.45);
      this.cols = Math.ceil(this.width / this.cellWidth);
      this.rows = Math.ceil(this.height / this.cellHeight);
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      const cells = this.cols * this.rows;
      this.zbuffer = new Float32Array(cells);
      this.glyphBuffer = new Uint8Array(cells);
      this.colorBuffer = new Uint8Array(cells);
      this.starKind = new Uint8Array(cells);
      this.starPhase = new Float32Array(cells);
      this.starFrequency = new Float32Array(cells);
      this.starGlyph = new Uint8Array(cells);
      for (let i = 0; i < cells; i++) {
        const column = i % this.cols;
        const row = Math.floor(i / this.cols);
        const value = noise(column, row, 7);
        this.starKind[i] = value < 0.008 ? 2 : value < 0.055 ? 1 : 0;
        this.starPhase[i] = noise(column, row, 23) * TAU;
        this.starFrequency[i] = 0.3 + noise(column, row, 37) * 1.2;
        this.starGlyph[i] = noise(column, row, 51) < 0.5 ? 0 : 1;
      }
      this.buildScene();
      this.render();
    }

    buildScene() {
      const width = this.width;
      const height = this.height;
      const base = clamp(Math.min(height * 0.52, width * 0.3), 200, 470);
      let specs;
      if (width >= 920) specs = [[-0.36, 130, 1.15, 0.22], [0.44, 210, 0.95, -0.18]];
      else if (width >= 640) specs = [[-0.32, 120, 0.95, 0.24], [0.34, 60, 0.75, -0.2]];
      else specs = [[0, 0, 1, 0.26]];
      this.trees = [];
      this.gifts = [];
      this.lightTotal = 0;
      specs.forEach(([offset, depth, scale, speed], treeIndex) => {
        const foliageHeight = base * scale;
        const radius = foliageHeight * 0.42;
        const trunkHeight = foliageHeight * 0.08;
        const geometry = makeTreeGeometry(foliageHeight, radius, trunkHeight, this.cellWidth);
        const lightCount = Math.round(50 * scale) + 8;
        const lights = makeLights(geometry.tiers, foliageHeight, trunkHeight, lightCount);
        this.lightTotal += lightCount;
        const tree = {
          offsetX: width * offset, offsetZ: depth, scale, speed,
          angle: random(0, TAU), foliageHeight, radius, trunkHeight,
          points: geometry.points, tiers: geometry.tiers, lights,
          starPhase: random(0, TAU), apples: [], wreath: [],
        };
        const appleCount = Math.round(10 * scale) + 4;
        for (let i = 0; i < appleCount; i++) {
          const progress = 0.08 + 0.84 * ((i + 0.3) / appleCount);
          const y = trunkHeight + progress * foliageHeight;
          const angle = i * 2.39996323 + 1.3;
          const r = radiusAt(geometry.tiers, y) + 5;
          tree.apples.push({ x: Math.cos(angle) * r, y, z: Math.sin(angle) * r });
        }
        const wreathY = trunkHeight + foliageHeight * 0.86;
        const wreathRadius = radiusAt(geometry.tiers, wreathY) * 1.05 + 6;
        for (let i = 0; i < 18; i++) {
          const angle = (i / 18) * TAU;
          tree.wreath.push({
            x: Math.cos(angle) * wreathRadius,
            y: wreathY + Math.sin(angle) * wreathRadius * Math.sin(0.4) * 0.5,
            z: Math.sin(angle) * wreathRadius * Math.cos(0.4),
            color: i % LIGHT_COLORS.length,
            glyph: LIGHT_GLYPHS[i % LIGHT_GLYPHS.length],
            phase: random(0, TAU),
          });
        }
        this.trees.push(tree);
        for (let i = 0; i < 2; i++) {
          const y = trunkHeight + (0.3 + 0.34 * i) * foliageHeight;
          const angle = random(0, TAU);
          const r = radiusAt(geometry.tiers, y) + 7;
          this.gifts.push({
            treeIndex, local: true,
            x: Math.cos(angle) * r, y, z: Math.sin(angle) * r,
            size: clamp(10 * scale, 7, 11), spin: random(0, TAU), spinSpeed: random(0.2, 0.45),
            style: (treeIndex + i + 1) % GIFT_COLORS.length,
          });
        }
        for (let i = 0; i < 3; i++) {
          this.gifts.push({
            treeIndex, local: false,
            orbitRadius: radius * (1.25 + 0.18 * i) + 12,
            orbitAngle: random(0, TAU), orbitSpeed: (i % 2 === 0 ? 1 : -1) * random(0.3, 0.6),
            height: trunkHeight + foliageHeight * (0.2 + 0.6 * ((i + 0.5) / 3)),
            size: clamp(16 * scale, 10, 18), spin: random(0, TAU), spinSpeed: random(0.6, 1.1),
            style: (treeIndex + i) % GIFT_COLORS.length,
          });
        }
        this.gifts.push({
          treeIndex, local: false,
          orbitRadius: radius * 0.95, orbitAngle: random(0, TAU),
          orbitSpeed: (treeIndex % 2 === 0 ? 1 : -1) * random(0.25, 0.4),
          height: 0, size: clamp(14 * scale, 9, 16), spin: random(0, TAU), spinSpeed: random(0.4, 0.7),
          style: (treeIndex + 2) % GIFT_COLORS.length,
        });
      });
      const snowCount = clamp(Math.round((width * height) / 9000), 70, 260);
      this.snow = Array.from({ length: snowCount }, () => {
        const depth = random(0.35, 1);
        const roll = Math.random();
        return {
          x: random(0, width), y: random(0, height), depth,
          speed: random(16, 40) * depth, drift: random(5, 16), phase: random(0, TAU),
          glyph: roll < 0.6 ? "." : roll < 0.8 ? "*" : roll < 0.92 ? "+" : "o",
          alpha: 0.2 + 0.55 * depth,
        };
      });
      this.sparkles = [];
      this.meteors = [];
    }

    start() {
      if (this.raf) return;
      this.lastFrame = performance.now();
      this.raf = requestAnimationFrame(this.frame);
    }

    stop() {
      if (this.raf) cancelAnimationFrame(this.raf);
      this.raf = 0;
      this.lastFrame = 0;
    }

    frame = (now) => {
      this.raf = requestAnimationFrame(this.frame);
      const delta = clamp((now - this.lastFrame) / 1000, 0, 0.05);
      this.lastFrame = now;
      this.step(delta);
      this.render();
    };

    step(delta) {
      this.time += delta;
      this.flash = Math.max(0, this.flash - delta * 1.1);
      for (const tree of this.trees) tree.angle += tree.speed * delta;
      for (const gift of this.gifts) {
        if (!gift.local) gift.orbitAngle += gift.orbitSpeed * delta;
        gift.spin += gift.spinSpeed * delta;
      }
      for (const flake of this.snow) {
        flake.y += flake.speed * delta;
        flake.x += (Math.sin(this.time * 0.6 + flake.phase) * flake.drift + this.wind * flake.depth) * delta;
        if (flake.y > this.height + 8) { flake.y = -8; flake.x = random(0, this.width); }
        if (flake.x > this.width + 8) flake.x = -8;
        else if (flake.x < -8) flake.x = this.width + 8;
      }
      for (let i = this.sparkles.length - 1; i >= 0; i--) {
        const particle = this.sparkles[i];
        particle.age += delta;
        if (particle.age >= particle.life) { this.sparkles.splice(i, 1); continue; }
        particle.vy += particle.gravity * delta;
        particle.x += particle.vx * delta;
        particle.y += particle.vy * delta;
      }
      this.meteorTimer -= delta;
      if (this.meteorTimer <= 0) {
        const count = Math.random() < 0.3 ? 2 : 1;
        for (let i = 0; i < count; i++) this.spawnMeteor();
        this.meteorTimer = random(2, 4.5);
      }
      for (let i = this.meteors.length - 1; i >= 0; i--) {
        const meteor = this.meteors[i];
        meteor.age += delta;
        meteor.x += meteor.vx * delta;
        meteor.y += meteor.vy * delta;
        meteor.emit -= delta;
        if (meteor.emit <= 0 && meteor.age < meteor.life * 0.9 && this.sparkles.length < 600) {
          meteor.emit += 0.018;
          const speed = Math.hypot(meteor.vx, meteor.vy) || 1;
          const ux = meteor.vx / speed;
          const uy = meteor.vy / speed;
          const warm = Math.random() < 0.5;
          this.sparkles.push({
            x: meteor.x + random(-3, 3), y: meteor.y + random(-3, 3),
            vx: -ux * random(10, 40) + random(-22, 22),
            vy: -uy * random(10, 40) + random(-18, 18),
            age: 0, life: random(1.2, 2), gravity: 25,
            glyph: Math.random() < 0.55 ? "*" : Math.random() < 0.8 ? "+" : Math.random() < 0.92 ? "." : "o",
            color: warm ? [255, 214, 130] : LIGHT_COLORS[(Math.random() * LIGHT_COLORS.length) | 0],
          });
        }
        if (meteor.age >= meteor.life || meteor.x < -200 || meteor.x > this.width + 200 || meteor.y > this.height + 200) this.meteors.splice(i, 1);
      }
    }

    spawnMeteor() {
      const direction = Math.random() < 0.5 ? 1 : -1;
      const angle = random(0.3, 0.6);
      const speed = random(300, 480);
      this.meteors.push({
        x: direction > 0 ? random(-0.05 * this.width, 0.5 * this.width) : random(0.5 * this.width, 1.05 * this.width),
        y: random(0.03 * this.height, 0.32 * this.height),
        vx: Math.cos(angle) * speed * direction, vy: Math.sin(angle) * speed,
        age: 0, life: random(1.5, 2.4), emit: 0,
      });
    }

    render() {
      if (!this.cols) return;
      const ctx = this.ctx;
      const time = this.time;
      const groundY = this.height * 0.9;
      const cameraDistance = 1400;
      const focalLength = 1250;
      const centerX = this.width / 2;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, this.width, this.height);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      this.drawStars(time);
      this.drawMeteors();
      this.drawGround(time, groundY, cameraDistance, focalLength, centerX);
      this.zbuffer.fill(Infinity);
      const treeFont = Math.round(this.cellHeight * 0.74);
      for (const tree of this.trees) this.rasterizeTree(tree, groundY, cameraDistance, focalLength, centerX);
      ctx.font = `600 ${treeFont}px ${this.fontFamily}`;
      this.drawTreeCells();
      this.drawGifts(time, groundY, cameraDistance, focalLength, centerX);
      this.drawLights(time, groundY, cameraDistance, focalLength, centerX, treeFont);
      this.drawApples(groundY, cameraDistance, focalLength, centerX, treeFont);
      this.drawWreaths(time, groundY, cameraDistance, focalLength, centerX, treeFont);
      this.drawTreeStars(time, groundY, cameraDistance, focalLength, centerX, treeFont);
      this.drawSnow();
      this.drawSparkles();
      if (captionStats && ++this.frameCount % 6 === 0 && this.trees.length) {
        const mainTree = this.trees.reduce((largest, tree) => tree.scale > largest.scale ? tree : largest, this.trees[0]);
        const degrees = ((mainTree.angle * 180 / Math.PI) % 360 + 360) % 360;
        captionStats.textContent = `rotation ${degrees.toFixed(2)}° + lights: ${this.lightTotal}`;
      }
    }

    drawStars(time) {
      const ctx = this.ctx;
      ctx.font = `600 ${Math.round(this.cellHeight * 0.6)}px ${this.fontFamily}`;
      for (let i = 0; i < this.starKind.length; i++) {
        const kind = this.starKind[i];
        if (!kind) continue;
        const twinkle = 0.5 + 0.5 * Math.sin(time * this.starFrequency[i] + this.starPhase[i]);
        const x = (i % this.cols) * this.cellWidth + this.cellWidth / 2;
        const y = Math.floor(i / this.cols) * this.cellHeight + this.cellHeight / 2;
        if (kind === 1) {
          ctx.fillStyle = `rgba(196,218,246,${(0.14 + 0.4 * twinkle).toFixed(3)})`;
          const size = twinkle > 0.75 ? 2 : 1;
          ctx.fillRect(Math.round(x - size / 2), Math.round(y - size / 2), size, size);
        } else {
          ctx.fillStyle = `rgba(222,236,252,${(0.2 + 0.55 * twinkle).toFixed(3)})`;
          ctx.fillText(this.starGlyph[i] ? "*" : "+", x, y);
        }
      }
    }

    drawMeteors() {
      const ctx = this.ctx;
      for (const meteor of this.meteors) {
        const alpha = Math.sin(Math.PI * clamp(meteor.age / meteor.life, 0, 1));
        const halo = ctx.createRadialGradient(meteor.x, meteor.y, 0, meteor.x, meteor.y, 13);
        halo.addColorStop(0, `rgba(255,220,130,${(alpha * 0.4).toFixed(3)})`);
        halo.addColorStop(1, "rgba(255,220,130,0)");
        ctx.fillStyle = halo;
        ctx.fillRect(meteor.x - 13, meteor.y - 13, 26, 26);
        ctx.font = `700 ${Math.round(this.cellHeight * 0.95)}px ${this.fontFamily}`;
        ctx.fillStyle = `rgba(255,236,170,${alpha.toFixed(3)})`;
        ctx.fillText("*", meteor.x, meteor.y);
      }
    }

    drawGround(time, groundY, cameraDistance, focalLength, centerX) {
      const ctx = this.ctx;
      for (const tree of this.trees) {
        const scale = focalLength / (cameraDistance + tree.offsetZ);
        const x = centerX + tree.offsetX * scale;
        const radius = tree.radius * scale * 1.7;
        const glow = ctx.createRadialGradient(x, groundY, 0, x, groundY, radius);
        glow.addColorStop(0, "rgba(120,200,130,0.07)");
        glow.addColorStop(1, "rgba(120,200,130,0)");
        ctx.fillStyle = glow;
        ctx.fillRect(x - radius, groundY - radius * 0.4, radius * 2, radius * 0.9);
      }
      ctx.font = `600 ${Math.round(this.cellHeight * 0.66)}px ${this.fontFamily}`;
      const firstRow = Math.max(0, Math.floor(groundY / this.cellHeight));
      const glyphs = ".-~:";
      for (let row = firstRow; row < this.rows; row++) {
        const depth = (row - firstRow) / Math.max(1, this.rows - firstRow);
        for (let column = 0; column < this.cols; column++) {
          const value = noise(column, row, 131);
          if (value > 0.3) continue;
          const alpha = 0.045 + 0.1 * depth + 0.03 * Math.sin(time * 0.8 + column * 0.3 + row);
          const green = noise(column, row, 137) < 0.4;
          ctx.fillStyle = green ? `rgba(96,158,116,${alpha.toFixed(3)})` : `rgba(122,152,190,${alpha.toFixed(3)})`;
          ctx.fillText(glyphs[(value * 40 | 0) % 4], column * this.cellWidth + this.cellWidth / 2, row * this.cellHeight + this.cellHeight / 2);
        }
      }
    }

    rasterizeTree(tree, groundY, cameraDistance, focalLength, centerX) {
      const points = tree.points;
      const cosine = Math.cos(tree.angle);
      const sine = Math.sin(tree.angle);
      const dim = 0.72 + 0.28 * tree.scale;
      for (let i = 0; i < points.length; i += 8) {
        const x = points[i];
        const y = points[i + 1];
        const z = points[i + 2];
        const rotatedX = x * cosine - z * sine;
        const rotatedZ = x * sine + z * cosine;
        const depth = cameraDistance + tree.offsetZ + rotatedZ;
        if (depth < 80) continue;
        const scale = focalLength / depth;
        const screenX = centerX + (tree.offsetX + rotatedX) * scale;
        const screenY = groundY - y * scale;
        const column = Math.floor(screenX / this.cellWidth);
        const row = Math.floor(screenY / this.cellHeight);
        if (column < 0 || row < 0 || column >= this.cols || row >= this.rows) continue;
        const index = row * this.cols + column;
        if (depth >= this.zbuffer[index]) continue;
        const normalX = points[i + 3] * cosine - points[i + 5] * sine;
        const normalZ = points[i + 3] * sine + points[i + 5] * cosine;
        const normalY = points[i + 4];
        const light = clamp(0.2 + 0.8 * Math.max(0, normalX * LIGHT_VECTOR.x + normalY * LIGHT_VECTOR.y + normalZ * LIGHT_VECTOR.z), 0, 1);
        const seed = points[i + 6];
        const trunk = points[i + 7] === 1;
        this.zbuffer[index] = depth;
        if (trunk) {
          this.glyphBuffer[index] = 9 + ((seed * 3) | 0);
          this.colorBuffer[index] = 12 + ((seed * 3) | 0);
        } else {
          const jitter = ((seed * 3) | 0) - 1;
          this.glyphBuffer[index] = clamp(Math.floor(light * 8.99) + jitter, 0, 8);
          this.colorBuffer[index] = clamp(Math.floor(light * dim * 11.99), 0, 11);
        }
      }
    }

    drawTreeCells() {
      const ctx = this.ctx;
      for (const bucket of this.buckets) bucket.length = 0;
      for (let i = 0; i < this.zbuffer.length; i++) {
        if (this.zbuffer[i] === Infinity) continue;
        this.buckets[this.colorBuffer[i]].push(i);
      }
      for (let color = 0; color < this.buckets.length; color++) {
        const bucket = this.buckets[color];
        if (!bucket.length) continue;
        ctx.fillStyle = FOLIAGE_PALETTE[color];
        for (const index of bucket) {
          const glyph = this.glyphBuffer[index];
          ctx.fillText(glyph >= 9 ? TRUNK_GLYPHS[glyph - 9] : FOLIAGE_GLYPHS[glyph],
            (index % this.cols) * this.cellWidth + this.cellWidth / 2,
            Math.floor(index / this.cols) * this.cellHeight + this.cellHeight / 2 + 1);
        }
      }
    }

    drawGifts(time, groundY, cameraDistance, focalLength, centerX) {
      const ctx = this.ctx;
      ctx.font = `600 ${Math.round(this.cellHeight * 0.7)}px ${this.fontFamily}`;
      const tilt = 0.32;
      const cosTilt = Math.cos(tilt);
      const sinTilt = Math.sin(tilt);
      for (const gift of this.gifts) {
        const tree = this.trees[gift.treeIndex];
        let worldX;
        let worldZ;
        let worldY;
        if (gift.local) {
          const cosine = Math.cos(tree.angle);
          const sine = Math.sin(tree.angle);
          worldX = tree.offsetX + gift.x * cosine - gift.z * sine;
          worldZ = tree.offsetZ + gift.x * sine + gift.z * cosine;
          worldY = gift.y;
        } else {
          worldX = tree.offsetX + Math.cos(gift.orbitAngle) * gift.orbitRadius;
          worldZ = tree.offsetZ + Math.sin(gift.orbitAngle) * gift.orbitRadius;
          worldY = gift.height + gift.size;
        }
        const cosine = Math.cos(gift.spin);
        const sine = Math.sin(gift.spin);
        const style = GIFT_COLORS[gift.style];
        for (const sample of CUBE_SAMPLES) {
          const px = sample.x * gift.size;
          const py = sample.y * gift.size;
          const pz = sample.z * gift.size;
          const x1 = px * cosine - pz * sine;
          const z1 = px * sine + pz * cosine;
          const y1 = py * cosTilt - z1 * sinTilt;
          const z2 = py * sinTilt + z1 * cosTilt;
          const depth = cameraDistance + worldZ + z2;
          if (depth < 80) continue;
          const scale = focalLength / depth;
          const screenX = centerX + (worldX + x1) * scale;
          const screenY = groundY - (worldY + y1) * scale;
          const column = Math.floor(screenX / this.cellWidth);
          const row = Math.floor(screenY / this.cellHeight);
          if (column < 0 || row < 0 || column >= this.cols || row >= this.rows) continue;
          if (depth >= this.zbuffer[row * this.cols + column] + 2) continue;
          const nx = sample.nx * cosine - sample.nz * sine;
          const nz0 = sample.nx * sine + sample.nz * cosine;
          const ny = sample.ny * cosTilt - nz0 * sinTilt;
          const nz = sample.ny * sinTilt + nz0 * cosTilt;
          const light = clamp(0.25 + 0.75 * Math.max(0, nx * LIGHT_VECTOR.x + ny * LIGHT_VECTOR.y + nz * LIGHT_VECTOR.z), 0, 1);
          const level = Math.min(2, Math.floor(light * 3));
          const boxAlpha = [0.34, 0.52, 0.7][level];
          const ribbonAlpha = [0.45, 0.64, 0.8][level];
          ctx.fillStyle = sample.ribbon
            ? `rgba(${style.ribbon[0]},${style.ribbon[1]},${style.ribbon[2]},${ribbonAlpha})`
            : `rgba(${style.box[0]},${style.box[1]},${style.box[2]},${boxAlpha})`;
          ctx.fillText(sample.ribbon ? "+" : level === 2 ? "8" : level === 1 ? "%" : "#", screenX, screenY);
        }
      }
    }

    drawLights(time, groundY, cameraDistance, focalLength, centerX, font) {
      const ctx = this.ctx;
      ctx.font = `600 ${Math.round(font * 0.85)}px ${this.fontFamily}`;
      for (const tree of this.trees) {
        const cosine = Math.cos(tree.angle);
        const sine = Math.sin(tree.angle);
        for (const light of tree.lights) {
          const rotatedX = light.x * cosine - light.z * sine;
          const rotatedZ = light.x * sine + light.z * cosine;
          const depth = cameraDistance + tree.offsetZ + rotatedZ;
          if (depth < 80) continue;
          const scale = focalLength / depth;
          const screenX = centerX + (tree.offsetX + rotatedX) * scale;
          const screenY = groundY - light.y * scale;
          const column = Math.floor(screenX / this.cellWidth);
          const row = Math.floor(screenY / this.cellHeight);
          if (column < 0 || row < 0 || column >= this.cols || row >= this.rows) continue;
          if (depth >= this.zbuffer[row * this.cols + column] + 8) continue;
          const twinkle = 0.5 + 0.5 * Math.sin(time * light.frequency + light.phase);
          const chase = 0.5 + 0.5 * Math.sin(time * 2.2 - light.progress * 10);
          const brightness = clamp(0.22 + 0.62 * twinkle + 0.24 * chase + this.flash * 0.9, 0, 1);
          if (brightness < 0.2) continue;
          const color = LIGHT_COLORS[light.color];
          ctx.fillStyle = `rgba(${color[0]},${color[1]},${color[2]},${(brightness * 0.22).toFixed(3)})`;
          ctx.fillRect(screenX - 2.5, screenY - 2.5, 5, 5);
          ctx.fillStyle = `rgba(${color[0]},${color[1]},${color[2]},${brightness.toFixed(3)})`;
          ctx.fillText(light.glyph, screenX, screenY);
        }
      }
    }

    drawApples(groundY, cameraDistance, focalLength, centerX, font) {
      const ctx = this.ctx;
      ctx.font = `700 ${Math.round(font * 0.82)}px ${this.fontFamily}`;
      for (const tree of this.trees) {
        const cosine = Math.cos(tree.angle);
        const sine = Math.sin(tree.angle);
        for (const apple of tree.apples) {
          const rotatedX = apple.x * cosine - apple.z * sine;
          const rotatedZ = apple.x * sine + apple.z * cosine;
          const depth = cameraDistance + tree.offsetZ + rotatedZ;
          if (depth < 80) continue;
          const scale = focalLength / depth;
          const screenX = centerX + (tree.offsetX + rotatedX) * scale;
          const screenY = groundY - apple.y * scale;
          const column = Math.floor(screenX / this.cellWidth);
          const row = Math.floor(screenY / this.cellHeight);
          if (column < 0 || row < 0 || column >= this.cols || row >= this.rows) continue;
          if (depth >= this.zbuffer[row * this.cols + column] + 8) continue;
          ctx.fillStyle = "rgba(126,204,128,0.85)";
          ctx.fillText("'", screenX + 1.5, screenY - font * 0.42);
          ctx.fillStyle = "rgba(228,72,60,0.92)";
          ctx.fillText("o", screenX, screenY);
          ctx.fillStyle = "rgba(255,196,180,0.85)";
          ctx.fillRect(screenX - 2.5, screenY - 2.5, 1.5, 1.5);
        }
      }
    }

    drawWreaths(time, groundY, cameraDistance, focalLength, centerX, font) {
      const ctx = this.ctx;
      ctx.font = `600 ${Math.round(font * 0.75)}px ${this.fontFamily}`;
      for (const tree of this.trees) {
        const cosine = Math.cos(tree.angle);
        const sine = Math.sin(tree.angle);
        for (const light of tree.wreath) {
          const rotatedX = light.x * cosine - light.z * sine;
          const rotatedZ = light.x * sine + light.z * cosine;
          const depth = cameraDistance + tree.offsetZ + rotatedZ;
          if (depth < 80) continue;
          const scale = focalLength / depth;
          const screenX = centerX + (tree.offsetX + rotatedX) * scale;
          const screenY = groundY - light.y * scale;
          const column = Math.floor(screenX / this.cellWidth);
          const row = Math.floor(screenY / this.cellHeight);
          if (column < 0 || row < 0 || column >= this.cols || row >= this.rows) continue;
          if (depth >= this.zbuffer[row * this.cols + column] + 8) continue;
          const brightness = 0.6 + 0.4 * Math.sin(time * 1.5 + light.phase);
          const color = LIGHT_COLORS[light.color];
          ctx.fillStyle = `rgba(${color[0]},${color[1]},${color[2]},${(brightness * 0.2).toFixed(3)})`;
          ctx.fillRect(screenX - 2, screenY - 2, 4, 4);
          ctx.fillStyle = `rgba(${color[0]},${color[1]},${color[2]},${brightness.toFixed(3)})`;
          ctx.fillText(light.glyph, screenX, screenY);
        }
      }
    }

    drawTreeStars(time, groundY, cameraDistance, focalLength, centerX, font) {
      const ctx = this.ctx;
      for (const tree of this.trees) {
        const depth = cameraDistance + tree.offsetZ;
        const scale = focalLength / depth;
        const screenX = centerX + tree.offsetX * scale;
        const screenY = groundY - (tree.trunkHeight + tree.foliageHeight + 20 * tree.scale) * scale;
        const pulse = 0.6 + 0.4 * Math.sin(time * 1.6 + tree.starPhase);
        const size = Math.round(font * (1.4 + 0.25 * pulse));
        ctx.font = `700 ${size}px ${this.fontFamily}`;
        const glow = Math.round(size * 0.45);
        ctx.fillStyle = `rgba(255,214,120,${(0.3 * pulse).toFixed(3)})`;
        ctx.fillRect(screenX - glow / 2, screenY - glow / 2, glow, glow);
        ctx.fillStyle = `rgba(255,224,150,${(0.6 + 0.4 * pulse).toFixed(3)})`;
        ctx.fillText("*", screenX, screenY);
        ctx.font = `600 ${Math.round(font * 0.8)}px ${this.fontFamily}`;
        ctx.fillStyle = `rgba(255,224,150,${(0.2 + 0.5 * pulse).toFixed(3)})`;
        const ray = font * (1 + 0.35 * pulse);
        ctx.fillText("-", screenX - ray, screenY);
        ctx.fillText("-", screenX + ray, screenY);
        ctx.fillText("|", screenX, screenY - ray * 0.8);
        ctx.fillText("|", screenX, screenY + ray * 0.8);
      }
    }

    drawSnow() {
      const ctx = this.ctx;
      ctx.font = `600 ${Math.round(this.cellHeight * 0.66)}px ${this.fontFamily}`;
      for (const flake of this.snow) {
        ctx.fillStyle = `rgba(216,232,250,${flake.alpha.toFixed(3)})`;
        ctx.fillText(flake.glyph, flake.x, flake.y);
      }
    }

    drawSparkles() {
      const ctx = this.ctx;
      ctx.font = `600 ${Math.round(this.cellHeight * 0.8)}px ${this.fontFamily}`;
      for (const particle of this.sparkles) {
        const fade = clamp((1 - particle.age / particle.life) * 1.6, 0, 1);
        ctx.fillStyle = `rgba(${particle.color[0]},${particle.color[1]},${particle.color[2]},${fade.toFixed(3)})`;
        ctx.fillText(particle.glyph, particle.x, particle.y);
      }
    }

    burst(x, y) {
      this.flash = 1;
      for (let i = 0; i < 32; i++) {
        const roll = Math.random();
        this.sparkles.push({
          x, y, vx: random(-110, 110), vy: random(-170, -30),
          age: 0, life: random(1.1, 2), gravity: 80,
          glyph: roll < 0.55 ? "*" : roll < 0.8 ? "+" : roll < 0.92 ? "." : "o",
          color: LIGHT_COLORS[i % LIGHT_COLORS.length],
        });
      }
    }
  }

  engine = new ChristmasScene(canvas);

  const syncActivity = () => {
    const active = root.dataset.scene === "xmas";
    if (active && !document.hidden) {
      engine.resize();
      engine.start();
    } else {
      engine.stop();
    }
  };

  window.addEventListener("resize", () => engine.resize());
  window.addEventListener("homepage:scenechange", syncActivity);
  document.addEventListener("visibilitychange", syncActivity);
  window.addEventListener("pointermove", (event) => {
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    if (x >= 0 && x <= rect.width) engine.wind = ((x / rect.width) - 0.5) * 16;
  }, { passive: true });
  window.addEventListener("pointerdown", (event) => {
    if (root.dataset.scene !== "xmas") return;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    if (x >= 0 && y >= 0 && x <= rect.width && y <= rect.height) engine.burst(x, y);
  }, { passive: true });

  syncActivity();
})();
