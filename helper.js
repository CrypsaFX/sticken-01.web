/* =========================================================
   STICKFIST: Iron Ink Tournament v8
   - Articulated multi-joint skeletal rig (anti-kaku)
   - Smooth pose interpolation (lerp), anticipation & follow-through
   - Slash ink smears, hitstop, micro screen shake
   - Background loading login & arena PNG + subtle canvas overlay
   ========================================================= */
const HEROES = {
  ZED: {
    name: "ZED",
    role: "Blueprint • Teknis",
    color: "#2563eb",
    accent: "#60a5fa",
    band: "#1e3a8a",
    speed: 245,
    combos: [
      { name: "Garis Lurus", seq: ["L", "L", "H"], dmg: 22, ink: 0, type: "knockback" },
      { name: "Sudut Mati", seq: ["L", "D", "L"], dmg: 26, ink: 15, type: "blink" },
      { name: "Lingkaran Sempurna", seq: ["H", "S", "H"], dmg: 32, ink: 25, type: "spin" },
      { name: "Blueprint Overdrive", seq: ["L", "L", "D", "S"], dmg: 45, ink: 40, type: "burst" }
    ]
  },
  KURO: {
    name: "KURO",
    role: "Ink Fist • Brawler",
    color: "#18181b",
    accent: "#f59e0b",
    band: "#d97706",
    speed: 225,
    combos: [
      { name: "Tiga Tetes", seq: ["L", "L", "L"], dmg: 20, ink: 0, type: "hit" },
      { name: "Tinta Pecah", seq: ["L", "L", "H"], dmg: 28, ink: 10, type: "launch" },
      { name: "Tendangan Kuas", seq: ["D", "H"], dmg: 25, ink: 15, type: "knockback" }
    ]
  },
  SARI: {
    name: "SARI",
    role: "Silat • Agile",
    color: "#dc2626",
    accent: "#fbbf24",
    band: "#991b1b",
    speed: 268,
    combos: [
      { name: "Siku Cepat", seq: ["L", "L", "L", "D"], dmg: 22, ink: 0, type: "blink" },
      { name: "Pencak Langit", seq: ["L", "H", "S"], dmg: 34, ink: 20, type: "launch" },
      { name: "Bayangan Dojo", seq: ["D", "L", "H"], dmg: 27, ink: 15, type: "spin" }
    ]
  }
};

let selectedHero = "ZED";
let viewMode = "BOOT_LOADING";

const bootScreen = document.getElementById("boot-loading-screen");
const arenaLoadingScreen = document.getElementById("arena-loading-screen");
const appEl = document.getElementById("app");
const lobbyView = document.getElementById("lobby-view");
const arenaView = document.getElementById("arena-view");

const bootBgCanvas = document.getElementById("boot-bg-canvas");
const bootBgCtx = bootBgCanvas.getContext("2d", { alpha: true });
const arenaBgCanvas = document.getElementById("arena-bg-canvas");
const arenaBgCtx = arenaBgCanvas.getContext("2d", { alpha: true });
const lobbyCanvas = document.getElementById("lobby-canvas");
const lobbyCtx = lobbyCanvas.getContext("2d", { alpha: true });
const arenaCanvas = document.getElementById("arena-canvas");
const arenaCtx = arenaCanvas.getContext("2d", { alpha: true });

const DPR = Math.min(window.devicePixelRatio || 1, 1);

function fitCanvas(canvas, ctx, fw, fh) {
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(120, Math.floor(rect.width || fw));
  const h = Math.max(100, Math.floor(rect.height || fh));
  canvas.width = w * DPR;
  canvas.height = h * DPR;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}

function resizeCanvases() {
  fitCanvas(bootBgCanvas, bootBgCtx, 360, 640);
  fitCanvas(arenaBgCanvas, arenaBgCtx, 360, 640);
  if (!lobbyView.classList.contains("hidden")) fitCanvas(lobbyCanvas, lobbyCtx, 280, 220);
  if (!arenaView.classList.contains("hidden")) fitCanvas(arenaCanvas, arenaCtx, 320, 240);
}
window.addEventListener("resize", resizeCanvases);

// Particle & Slash Trail Pools (ringan untuk HP)
const MAX_PARTICLES = 40;
const particles = [];
const trails = [];

function spawnSparks(x, y, color, count = 8) {
  for (let i = 0; i < count; i++) {
    particles.push({
      x, y,
      vx: (Math.random() - 0.5) * 260,
      vy: (Math.random() - 0.85) * 220,
      life: 0.26 + Math.random() * 0.16,
      size: 3 + Math.random() * 4,
      color
    });
  }
  if (particles.length > MAX_PARTICLES) particles.splice(0, particles.length - MAX_PARTICLES);
}

function spawnSlashArc(x, y, facing, color, radius = 48, angleStart = -1.1, angleEnd = 0.7) {
  trails.push({ x, y, facing, color, radius, angleStart, angleEnd, life: 0.18, maxLife: 0.18 });
  if (trails.length > 8) trails.shift();
}

function updateAndDrawParticles(ctx, dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) { particles.splice(i, 1); continue; }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 460 * dt;
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x, p.y, p.size, p.size);
  }
}

function updateAndDrawTrails(ctx, dt) {
  for (let i = trails.length - 1; i >= 0; i--) {
    const t = trails[i];
    t.life -= dt;
    if (t.life <= 0) { trails.splice(i, 1); continue; }
    const alpha = t.life / t.maxLife;
    ctx.save();
    ctx.translate(t.x, t.y);
    ctx.scale(t.facing, 1);
    ctx.strokeStyle = t.color;
    ctx.globalAlpha = alpha * 0.85;
    ctx.lineWidth = 10 * alpha + 2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(0, 0, t.radius, t.angleStart, t.angleEnd);
    ctx.stroke();
    ctx.restore();
  }
}

// =========================================================
// ARTICULATED STICKMAN RIG (MULTI-JOINT + LERP)
// Semua sudut dalam radian, diinterpolasi halus tiap frame
// =========================================================
function createRig() {
  return {
    torso: 0.08,
    hipY: 0,
    lShoulder: 0.4, lElbow: -0.9,
    rShoulder: -0.5, rElbow: -1.1,
    lHip: 0.28, lKnee: 0.35,
    rHip: -0.32, rKnee: 0.28,
    squash: 1
  };
}

function lerpRig(cur, tgt, rate) {
  const k = Math.min(1, rate);
  for (const key in tgt) {
    cur[key] += (tgt[key] - cur[key]) * k;
  }
}

function getPose(state, t, speedRatio) {
  if (state === "L") {
    return { torso: 0.28, hipY: 3, lShoulder: -0.9, lElbow: -1.4, rShoulder: -1.45, rElbow: -0.05, lHip: 0.45, lKnee: 0.55, rHip: -0.52, rKnee: 0.15, squash: 0.96 };
  }
  if (state === "H") {
    return { torso: 0.42, hipY: 5, lShoulder: -1.2, lElbow: -0.5, rShoulder: -1.65, rElbow: -0.02, lHip: 0.65, lKnee: 0.72, rHip: -0.68, rKnee: 0.12, squash: 0.92 };
  }
  if (state === "S") {
    return { torso: -0.22, hipY: -6, lShoulder: -1.8, lElbow: -0.1, rShoulder: 0.85, rElbow: -0.7, lHip: 0.25, lKnee: 0.9, rHip: -1.55, rKnee: 0.1, squash: 1.06 };
  }
  if (state === "D") {
    return { torso: 0.62, hipY: 8, lShoulder: 0.95, lElbow: -0.35, rShoulder: 0.75, rElbow: -0.45, lHip: 0.75, lKnee: 0.95, rHip: -0.82, rKnee: 0.35, squash: 0.9 };
  }
  if (state === "HIT") {
    return { torso: -0.38, hipY: 4, lShoulder: 0.7, lElbow: -0.6, rShoulder: -0.2, rElbow: -0.9, lHip: 0.18, lKnee: 0.55, rHip: -0.45, rKnee: 0.42, squash: 0.93 };
  }
  if (speedRatio > 0.12) {
    const s = Math.sin(t * 2.4);
    const c = Math.cos(t * 2.4);
    return {
      torso: 0.28 + Math.abs(c) * 0.05,
      hipY: Math.abs(s) * -4,
      lShoulder: -s * 0.75, lElbow: -0.85 - Math.max(0, s) * 0.3,
      rShoulder: s * 0.75, rElbow: -0.85 - Math.max(0, -s) * 0.3,
      lHip: s * 0.68, lKnee: Math.max(0.12, -c * 0.72 + 0.3),
      rHip: -s * 0.68, rKnee: Math.max(0.12, c * 0.72 + 0.3),
      squash: 1
    };
  }
  // Idle breathing stance
  const b = Math.sin(t * 0.85);
  return {
    torso: 0.12 + b * 0.03,
    hipY: b * 2.4,
    lShoulder: 0.55 + b * 0.08, lElbow: -1.35,
    rShoulder: -0.65 - b * 0.08, rElbow: -1.45,
    lHip: 0.34, lKnee: 0.38 + b * 0.04,
    rHip: -0.38, rKnee: 0.28 - b * 0.04,
    squash: 1 - b * 0.015
  };
}

function drawLimb(ctx, x0, y0, a1, len1, a2, len2, width, col) {
  const jx = x0 + Math.sin(a1) * len1;
  const jy = y0 + Math.cos(a1) * len1;
  const ex = jx + Math.sin(a1 + a2) * len2;
  const ey = jy + Math.cos(a1 + a2) * len2;
  ctx.strokeStyle = col;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(jx, jy);
  ctx.lineTo(ex, ey);
  ctx.stroke();
  return { ex, ey };
}

function drawArticulatedStickman(ctx, x, y, rig, color, bandColor, facing, flash, bobClock) {
  ctx.save();
  ctx.translate(x, y);

  // Soft ground shadow
  ctx.fillStyle = "rgba(24,24,24,0.16)";
  ctx.beginPath();
  ctx.ellipse(0, 22, 22, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.scale(facing, 1);
  ctx.scale(2 - rig.squash, rig.squash);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const bodyCol = flash ? "#f59e0b" : color;
  const backCol = flash ? "#fbbf24" : "#374151";

  const hipX = 0;
  const hipY = -12 + rig.hipY;
  const torsoLen = 28;
  const shX = hipX + Math.sin(rig.torso) * torsoLen;
  const shY = hipY - Math.cos(rig.torso) * torsoLen;
  const headX = shX + Math.sin(rig.torso * 0.6) * 14;
  const headY = shY - Math.cos(rig.torso * 0.6) * 14;

  // Back leg & back arm
  drawLimb(ctx, hipX, hipY, rig.rHip, 17, rig.rKnee, 17, 5.2, backCol);
  drawLimb(ctx, shX, shY, rig.lShoulder + 1.57, 15, rig.lElbow, 14, 4.6, backCol);

  // Torso
  ctx.strokeStyle = bodyCol;
  ctx.lineWidth = 6.2;
  ctx.beginPath();
  ctx.moveTo(hipX, hipY);
  ctx.lineTo(shX, shY);
  ctx.stroke();

  // Head
  ctx.fillStyle = "#fbf8f1";
  ctx.strokeStyle = bodyCol;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(headX, headY, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Flowing headband tail
  const wave = Math.sin(bobClock * 2.2) * 5;
  ctx.strokeStyle = flash ? "#fff" : bandColor;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(headX - 8, headY - 3);
  ctx.lineTo(headX - 20, headY - 1 + wave * 0.4);
  ctx.lineTo(headX - 30, headY + 5 + wave);
  ctx.stroke();

  // Front leg & front arm
  drawLimb(ctx, hipX, hipY, rig.lHip, 17, rig.lKnee, 17, 5.6, bodyCol);
  drawLimb(ctx, shX, shY, rig.rShoulder + 1.57, 15, rig.rElbow, 14, 5, bodyCol);

  ctx.restore();
}

// Overlay animasi tipis di atas PNG loading background
function drawBootOverlay(ctx, w, h, clock) {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "rgba(24, 24, 24, 0.25)";
  for (let i = 0; i < 6; i++) {
    const px = ((i * 197 + clock * 26) % (w + 40)) - 20;
    const py = h * 0.2 + Math.sin(clock * 0.6 + i) * (h * 0.25);
    ctx.fillRect(px, py, 4, 4);
  }
}

function drawArenaOverlay(ctx, w, h, clock) {
  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = "rgba(245, 158, 11, 0.26)";
  ctx.lineWidth = 2;
  const off = (clock * 85) % 80;
  for (let x = -80 + off; x < w + 80; x += 80) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x - 90, h);
    ctx.stroke();
  }
}

// Loading flows
function runBootLoading() {
  viewMode = "BOOT_LOADING";
  bootScreen.classList.remove("hidden");
  appEl.classList.add("hidden");
  let pct = 0;
  const timer = setInterval(() => {
    pct = Math.min(100, pct + 20);
    document.getElementById("boot-progress-bar").style.width = pct + "%";
    document.getElementById("boot-progress-pct").textContent = pct + "%";
    if (pct >= 100) {
      clearInterval(timer);
      setTimeout(() => {
        bootScreen.classList.add("hidden");
        appEl.classList.remove("hidden");
        backToLobby();
      }, 180);
    }
  }, 115);
}

let pendingArenaMode = "FIGHT";
function enterArenaWithLoading(mode) {
  pendingArenaMode = mode;
  viewMode = "ARENA_LOADING";
  const hero = HEROES[selectedHero];
  document.getElementById("arena-loading-mode").textContent =
    mode === "TRAINING" ? "MEMASUKI TRAINING ROOM" : "MEMASUKI ARENA RANKED";
  document.getElementById("vs-p1-label").textContent = hero.name;
  document.getElementById("vs-p1-label").style.background = hero.color;
  document.getElementById("arena-status-text").textContent =
    `Menyiapkan jurus ${hero.name} (${hero.role})...`;
  document.getElementById("arena-progress-bar").style.width = "0%";
  document.getElementById("arena-progress-pct").textContent = "0%";

  arenaLoadingScreen.classList.remove("hidden");
  resizeCanvases();

  let pct = 0;
  const timer = setInterval(() => {
    pct = Math.min(100, pct + 25);
    document.getElementById("arena-progress-bar").style.width = pct + "%";
    document.getElementById("arena-progress-pct").textContent = pct + "%";
    if (pct >= 100) {
      clearInterval(timer);
      setTimeout(() => {
        arenaLoadingScreen.classList.add("hidden");
        resetFight(pendingArenaMode);
      }, 160);
    }
  }, 95);
}

function updateComboUI() {
  const hero = HEROES[selectedHero];
  document.getElementById("header-hero-name").textContent = hero.name;
  document.getElementById("combo-hero-title").textContent = hero.name;
  document.getElementById("p1-name").textContent = `${hero.name} (P1)`;
  document.getElementById("lobby-combo-list").innerHTML = hero.combos
    .map(c => `<li><strong>${c.name}</strong>: ${c.seq.join("-")} (${c.dmg} DMG)</li>`)
    .join("");
}

function setHero(heroKey) {
  if (!HEROES[heroKey]) return;
  selectedHero = heroKey;
  document.querySelectorAll(".menu-btn[data-hero]").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.hero === heroKey);
  });
  updateComboUI();
}

document.querySelectorAll(".menu-btn[data-hero]").forEach(btn => {
  btn.addEventListener("click", () => setHero(btn.dataset.hero));
});

document.getElementById("lobby-stage")?.addEventListener("click", () => {
  const keys = Object.keys(HEROES);
  const next = keys[(keys.indexOf(selectedHero) + 1) % keys.length];
  setHero(next);
  spawnSparks((lobbyCanvas.width / DPR) * 0.5, (lobbyCanvas.height / DPR) * 0.52, HEROES[next].color, 12);
});

const lobbyRig = createRig();
const fighter = {
  x: 120, y: 0, vx: 0, hp: 100, maxHp: 100, ink: 50, maxInk: 100,
  facing: 1, attackTimer: 0, state: "IDLE", rig: createRig()
};
const enemy = {
  x: 340, y: 0, vx: 0, hp: 100, maxHp: 100,
  hitFlash: 0, hitTimer: 0, aiTimer: 0.75, state: "IDLE", rig: createRig()
};

let moveDir = 0;
let inputQueue = [];
let lastInputMs = 0;
let hitstop = 0;
let shakeTime = 0;

function resetFight(mode) {
  viewMode = mode;
  document.getElementById("mode-label").textContent = mode;
  lobbyView.classList.add("hidden");
  arenaView.classList.remove("hidden");
  resizeCanvases();

  const w = arenaCanvas.width / DPR;
  const h = arenaCanvas.height / DPR;
  const floorY = h - 38;

  fighter.x = Math.max(70, w * 0.25);
  fighter.y = floorY; fighter.vx = 0; fighter.hp = 100; fighter.ink = 50;
  fighter.facing = 1; fighter.attackTimer = 0; fighter.state = "IDLE";
  enemy.x = Math.min(w - 70, w * 0.72);
  enemy.y = floorY; enemy.vx = 0; enemy.hp = 100;
  enemy.hitFlash = 0; enemy.hitTimer = 0; enemy.state = "IDLE";
  inputQueue = [];
  syncHud();
  document.getElementById("combo-banner").textContent = `MODE ${mode} • ${selectedHero}`;
}

function backToLobby() {
  viewMode = "LOBBY"; moveDir = 0;
  document.getElementById("mode-label").textContent = "LOBBY";
  arenaLoadingScreen.classList.add("hidden");
  arenaView.classList.add("hidden");
  lobbyView.classList.remove("hidden");
  resizeCanvases();
}

document.getElementById("btn-start-ranked")?.addEventListener("click", () => enterArenaWithLoading("FIGHT"));
document.getElementById("btn-find-match")?.addEventListener("click", () => enterArenaWithLoading("FIGHT"));
document.getElementById("btn-start-training")?.addEventListener("click", () => enterArenaWithLoading("TRAINING"));
document.getElementById("btn-back-lobby")?.addEventListener("click", backToLobby);

function syncHud() {
  document.getElementById("p1-hp-text").textContent = `${Math.max(0, Math.ceil(fighter.hp))} HP`;
  document.getElementById("p2-hp-text").textContent = `${Math.max(0, Math.ceil(enemy.hp))} HP`;
  document.getElementById("p1-hp-bar").style.width = `${Math.max(0, (fighter.hp / fighter.maxHp) * 100)}%`;
  document.getElementById("p2-hp-bar").style.width = `${Math.max(0, (enemy.hp / enemy.maxHp) * 100)}%`;
  document.getElementById("p1-ink-bar").style.width = `${Math.max(0, (fighter.ink / fighter.maxInk) * 100)}%`;
}

function triggerAttack(act) {
  if (viewMode !== "FIGHT" && viewMode !== "TRAINING") return;
  const now = performance.now();
  if (now - lastInputMs > 500) inputQueue = [];
  inputQueue.push(act);
  lastInputMs = now;
  if (inputQueue.length > 4) inputQueue.shift();

  const hero = HEROES[selectedHero];
  let matched = null;
  for (const c of hero.combos) {
    const tail = inputQueue.slice(-c.seq.length);
    if (tail.length === c.seq.length && tail.every((k, idx) => k === c.seq[idx])) {
      matched = c; inputQueue = []; break;
    }
  }

  fighter.attackTimer = matched ? 0.28 : 0.2;
  fighter.state = act;
  spawnSlashArc(fighter.x + fighter.facing * 10, fighter.y - 34, fighter.facing, matched ? hero.accent : hero.color, matched ? 56 : 40);

  if (act === "D") {
    fighter.vx = fighter.facing * 390;
    if (matched && matched.type === "blink") {
      fighter.x = enemy.x - fighter.facing * 52;
    }
  }

  const reach = matched ? 110 : 78;
  const dist = Math.abs(enemy.x - fighter.x);

  if (matched) {
    if (fighter.ink >= matched.ink) {
      fighter.ink -= matched.ink;
      if (dist <= reach + 24) {
        enemy.hp = Math.max(0, enemy.hp - matched.dmg);
        enemy.vx = fighter.facing * (matched.type === "knockback" ? 290 : 165);
        enemy.hitFlash = 0.18; enemy.hitTimer = 0.28;
        hitstop = 0.045; shakeTime = 0.14;
        spawnSparks(enemy.x, enemy.y - 34, hero.accent, 16);
      }
      document.getElementById("combo-banner").textContent = `COMBO: ${matched.name} (-${matched.dmg})`;
    } else {
      document.getElementById("combo-banner").textContent = `INK KURANG (${matched.ink})`;
    }
  } else {
    const baseDmg = act === "H" ? 12 : act === "S" ? 15 : 7;
    if (dist <= reach) {
      enemy.hp = Math.max(0, enemy.hp - baseDmg);
      enemy.vx = fighter.facing * 105;
      enemy.hitFlash = 0.12; enemy.hitTimer = 0.18;
      hitstop = 0.025; shakeTime = 0.07;
      fighter.ink = Math.min(fighter.maxInk, fighter.ink + 6);
      spawnSparks(enemy.x, enemy.y - 34, hero.color, 8);
    }
    document.getElementById("combo-banner").textContent = `SEQ: ${inputQueue.join("-")}`;
  }

  if (enemy.hp <= 0) {
    enemy.hp = 100;
    document.getElementById("combo-banner").textContent = "KO! RONDE BARU";
  }
  syncHud();
}

const btnLeft = document.getElementById("btn-left");
const btnRight = document.getElementById("btn-right");
btnLeft.addEventListener("pointerdown", () => { moveDir = -1; fighter.facing = -1; });
btnLeft.addEventListener("pointerup", () => { if (moveDir === -1) moveDir = 0; });
btnLeft.addEventListener("pointerleave", () => { if (moveDir === -1) moveDir = 0; });
btnRight.addEventListener("pointerdown", () => { moveDir = 1; fighter.facing = 1; });
btnRight.addEventListener("pointerup", () => { if (moveDir === 1) moveDir = 0; });
btnRight.addEventListener("pointerleave", () => { if (moveDir === 1) moveDir = 0; });
document.querySelectorAll(".atk-btn").forEach(btn => btn.addEventListener("pointerdown", () => triggerAttack(btn.dataset.act)));

window.addEventListener("keydown", e => {
  if (viewMode !== "FIGHT" && viewMode !== "TRAINING") return;
  if (e.key === "ArrowLeft" || e.key === "a") { moveDir = -1; fighter.facing = -1; }
  if (e.key === "ArrowRight" || e.key === "d") { moveDir = 1; fighter.facing = 1; }
  if (e.key === "j" || e.key === "z") triggerAttack("L");
  if (e.key === "k" || e.key === "x") triggerAttack("H");
  if (e.key === "l" || e.key === "c") triggerAttack("S");
  if (e.key === "Shift" || e.key === " ") triggerAttack("D");
});
window.addEventListener("keyup", e => {
  if ((e.key === "ArrowLeft" || e.key === "a") && moveDir === -1) moveDir = 0;
  if ((e.key === "ArrowRight" || e.key === "d") && moveDir === 1) moveDir = 0;
});

let lastTime = performance.now();
let animClock = 0;

function tick(now) {
  const rawDt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  animClock += rawDt * 4.5;

  if (viewMode === "BOOT_LOADING") {
    drawBootOverlay(bootBgCtx, bootBgCanvas.width / DPR, bootBgCanvas.height / DPR, animClock);
  } else if (viewMode === "ARENA_LOADING") {
    drawArenaOverlay(arenaBgCtx, arenaBgCanvas.width / DPR, arenaBgCanvas.height / DPR, animClock);
  } else if (viewMode === "LOBBY") {
    const w = lobbyCanvas.width / DPR;
    const h = lobbyCanvas.height / DPR;
    lobbyCtx.clearRect(0, 0, w, h);
    const hero = HEROES[selectedHero];
    lerpRig(lobbyRig, getPose("IDLE", animClock, 0), rawDt * 10);
    drawArticulatedStickman(lobbyCtx, w * 0.5, h * 0.68, lobbyRig, hero.color, hero.band, 1, false, animClock);
    updateAndDrawParticles(lobbyCtx, rawDt);
  } else if (viewMode === "FIGHT" || viewMode === "TRAINING") {
    if (hitstop > 0) {
      hitstop = Math.max(0, hitstop - rawDt);
      requestAnimationFrame(tick);
      return;
    }
    const dt = rawDt;
    const w = arenaCanvas.width / DPR;
    const h = arenaCanvas.height / DPR;
    const floorY = h - 38;
    fighter.y = floorY; enemy.y = floorY;

    const hero = HEROES[selectedHero];
    fighter.vx += (moveDir * hero.speed - fighter.vx) * Math.min(1, dt * 15);
    fighter.x = Math.max(36, Math.min(w - 36, fighter.x + fighter.vx * dt));
    if (fighter.attackTimer > 0) {
      fighter.attackTimer = Math.max(0, fighter.attackTimer - dt);
    } else {
      fighter.state = "IDLE";
    }

    if (viewMode === "FIGHT") {
      enemy.aiTimer -= dt;
      if (enemy.aiTimer <= 0) {
        enemy.aiTimer = 0.85;
        const dx = fighter.x - enemy.x;
        enemy.vx = Math.sign(dx) * 95;
        if (Math.abs(dx) < 70 && enemy.hitTimer <= 0) {
          fighter.hp = Math.max(0, fighter.hp - 6);
          enemy.state = "L";
          spawnSparks(fighter.x, fighter.y - 34, "#dc2626", 6);
          shakeTime = 0.08;
          if (fighter.hp <= 0) {
            fighter.hp = 100;
            document.getElementById("combo-banner").textContent = "TERKENA KO! COBA LAGI";
          }
          syncHud();
        }
      }
    }

    enemy.vx *= Math.pow(0.05, dt);
    enemy.x = Math.max(36, Math.min(w - 36, enemy.x + enemy.vx * dt));
    if (enemy.hitFlash > 0) enemy.hitFlash = Math.max(0, enemy.hitFlash - dt);
    if (enemy.hitTimer > 0) {
      enemy.hitTimer = Math.max(0, enemy.hitTimer - dt);
      enemy.state = "HIT";
    } else if (enemy.state === "HIT") {
      enemy.state = "IDLE";
    }

    fighter.ink = Math.min(fighter.maxInk, fighter.ink + dt * 4);
    syncHud();

    // Update smooth articulated poses
    lerpRig(fighter.rig, getPose(fighter.state, animClock, Math.abs(fighter.vx) / hero.speed), dt * 16);
    lerpRig(enemy.rig, getPose(enemy.state, animClock + 1.4, Math.abs(enemy.vx) / 140), dt * 14);

    arenaCtx.save();
    if (shakeTime > 0) {
      shakeTime = Math.max(0, shakeTime - dt);
      arenaCtx.translate((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 5);
    }
    arenaCtx.clearRect(-10, -10, w + 20, h + 20);

    // Arena floor line
    arenaCtx.strokeStyle = "#181818";
    arenaCtx.lineWidth = 3;
    arenaCtx.beginPath();
    arenaCtx.moveTo(16, floorY + 22);
    arenaCtx.lineTo(w - 16, floorY + 22);
    arenaCtx.stroke();

    drawArticulatedStickman(arenaCtx, fighter.x, fighter.y, fighter.rig, hero.color, hero.band, fighter.facing, false, animClock);
    drawArticulatedStickman(arenaCtx, enemy.x, enemy.y, enemy.rig, "#4b5563", "#dc2626", fighter.x < enemy.x ? -1 : 1, enemy.hitFlash > 0, animClock + 1.2);
    updateAndDrawTrails(arenaCtx, dt);
    updateAndDrawParticles(arenaCtx, dt);
    arenaCtx.restore();
  }

  requestAnimationFrame(tick);
}

updateComboUI();
resizeCanvases();
runBootLoading();
requestAnimationFrame(tick);
