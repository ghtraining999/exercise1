"use strict";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlayTitle");
const overlayText = document.getElementById("overlayText");
const startButton = document.getElementById("startButton");
const restartButton = document.getElementById("restartButton");
const pauseButton = document.getElementById("pauseButton");
const muteButton = document.getElementById("muteButton");
const statusText = document.getElementById("status");
const scoreText = document.getElementById("score");
const W = canvas.width;
const H = canvas.height;
const GROUND = 36;
const PIPE_WIDTH = 78;
const INITIAL_GAP = 210;
const MIN_GAP = 185;
const INITIAL_SPEED = 145;
const MAX_SPEED = 185;
const GRAVITY = 590;
const FLAP_VELOCITY = -235;
const PIPE_INTERVAL = 2.4;
let bird, pipes, spawnTimer, sceneryOffset, score, elapsed, flapTime, scoreFlash;
let state = "ready";
let frameId = null;
let lastTime = 0;
let muted = false;
let audioContext = null;

function prepareAudio() {
  if (muted) return;
  try {
    const AudioClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioClass) return;
    if (!audioContext) audioContext = new AudioClass();
    if (audioContext.state === "suspended") audioContext.resume().catch(() => {});
  } catch (_) { /* Audio may be blocked; the game still works. */ }
}

function tone(startHz, endHz, duration, type = "sine", volume = 0.055) {
  if (muted || !audioContext || audioContext.state !== "running") return;
  try {
    const now = audioContext.currentTime;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(startHz, now);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endHz), now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start(now);
    oscillator.stop(now + duration);
  } catch (_) { /* Never interrupt gameplay for sound. */ }
}

function reset() {
  bird = { x: 240, y: H * 0.45, vy: 0, radius: 17 };
  pipes = [];
  spawnTimer = 1.8;
  sceneryOffset = 0;
  score = 0;
  elapsed = 0;
  flapTime = 0;
  scoreFlash = 0;
  scoreText.textContent = "0";
}

function showOverlay(title, message, buttonLabel) {
  overlayTitle.textContent = title;
  overlayText.textContent = message;
  startButton.textContent = buttonLabel;
  overlay.classList.remove("hidden");
}

function startGame() {
  prepareAudio();
  reset();
  state = "playing";
  statusText.textContent = "FLYING";
  pauseButton.disabled = false;
  pauseButton.textContent = "Ⅱ PAUSE";
  overlay.classList.add("hidden");
  lastTime = performance.now();
  if (frameId === null) frameId = requestAnimationFrame(loop);
}

function gameOver() {
  if (state !== "playing") return;
  state = "over";
  statusText.textContent = "GAME OVER";
  pauseButton.disabled = true;
  tone(220, 55, 0.38, "sawtooth", 0.07);
  showOverlay("FLIGHT ENDED", `Final score: ${score}. You hit a pipe, ceiling, or ground. Try again!`, "PLAY AGAIN →");
}

function togglePause() {
  if (state === "playing") {
    state = "paused";
    statusText.textContent = "PAUSED";
    pauseButton.textContent = "▶ RESUME";
    showOverlay("PAUSED", `Current score: ${score}. Ready to continue?`, "RESUME →");
  } else if (state === "paused") {
    state = "playing";
    statusText.textContent = "FLYING";
    pauseButton.textContent = "Ⅱ PAUSE";
    overlay.classList.add("hidden");
    lastTime = performance.now();
    if (frameId === null) frameId = requestAnimationFrame(loop);
  }
}

function flap() {
  if (state !== "playing") return;
  prepareAudio();
  bird.vy = FLAP_VELOCITY;
  flapTime = 0.22;
  tone(470, 750, 0.085, "triangle", 0.035);
}

function pipeSpeed() { return Math.min(MAX_SPEED, INITIAL_SPEED + elapsed * 0.42); }
function pipeGap() { return Math.max(MIN_GAP, INITIAL_GAP - elapsed * 0.24); }

function spawnPipe() {
  const gap = pipeGap();
  const margin = 72;
  const minCenter = margin + gap / 2;
  const maxCenter = H - GROUND - margin - gap / 2;
  const center = minCenter + Math.random() * (maxCenter - minCenter);
  pipes.push({ x: W + 15, center, gap, scored: false });
}

function circleHitsRect(cx, cy, radius, x, y, width, height) {
  const closestX = Math.max(x, Math.min(cx, x + width));
  const closestY = Math.max(y, Math.min(cy, y + height));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy <= radius * radius;
}

function update(dt) {
  elapsed += dt;
  sceneryOffset = (sceneryOffset + (35 + pipeSpeed() * 0.14) * dt) % (W + 180);
  flapTime = Math.max(0, flapTime - dt);
  scoreFlash = Math.max(0, scoreFlash - dt);
  bird.vy = Math.min(360, bird.vy + GRAVITY * dt);
  bird.y += bird.vy * dt;
  if (bird.y - bird.radius <= 0 || bird.y + bird.radius >= H - GROUND) {
    gameOver();
    return;
  }

  spawnTimer -= dt;
  if (spawnTimer <= 0) {
    spawnPipe();
    spawnTimer += PIPE_INTERVAL;
  }
  for (let i = pipes.length - 1; i >= 0; i--) {
    const pipe = pipes[i];
    pipe.x -= pipeSpeed() * dt;
    const topHeight = pipe.center - pipe.gap / 2;
    const bottomY = pipe.center + pipe.gap / 2;
    if (circleHitsRect(bird.x, bird.y, bird.radius, pipe.x, 0, PIPE_WIDTH, topHeight) ||
        circleHitsRect(bird.x, bird.y, bird.radius, pipe.x, bottomY, PIPE_WIDTH, H - GROUND - bottomY)) {
      gameOver();
      return;
    }
    // A pipe pair scores exactly once, after its trailing edge passes the bird.
    if (!pipe.scored && pipe.x + PIPE_WIDTH < bird.x - bird.radius) {
      pipe.scored = true;
      score++;
      scoreFlash = 0.35;
      scoreText.textContent = String(score);
      tone(660, 990, 0.15, "sine", 0.065);
    }
    if (pipe.x + PIPE_WIDTH < 0) pipes.splice(i, 1);
  }
}

function drawCloud(x, y, scale) {
  ctx.fillStyle = "#ffffff88";
  ctx.beginPath();
  ctx.ellipse(x, y, 52 * scale, 17 * scale, 0, 0, Math.PI * 2);
  ctx.ellipse(x - 20 * scale, y - 12 * scale, 24 * scale, 19 * scale, 0, 0, Math.PI * 2);
  ctx.ellipse(x + 14 * scale, y - 15 * scale, 30 * scale, 23 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawPipe(x, y, height, isTop) {
  if (height <= 0) return;
  ctx.fillStyle = "#2b9f87";
  ctx.fillRect(x, y, PIPE_WIDTH, height);
  ctx.fillStyle = "#5fe0ad";
  ctx.fillRect(x + 9, y, 13, height);
  ctx.fillStyle = "#177665";
  ctx.fillRect(x + PIPE_WIDTH - 12, y, 12, height);
  const lipY = isTop ? y + height - 19 : y;
  ctx.fillStyle = "#38ba94";
  ctx.fillRect(x - 6, lipY, PIPE_WIDTH + 12, 19);
  ctx.fillStyle = "#8ff5ca";
  ctx.fillRect(x - 6, lipY, PIPE_WIDTH + 12, 4);
}

function drawBird() {
  ctx.save();
  ctx.translate(bird.x, bird.y);
  ctx.rotate(Math.max(-0.35, Math.min(0.65, bird.vy / 550)));
  ctx.fillStyle = "#ffcf62";
  ctx.beginPath(); ctx.arc(0, 0, bird.radius, 0, Math.PI * 2); ctx.fill();
  // The wing lifts briefly after a flap, then settles into a gentle flutter.
  const wingLift = flapTime > 0 ? -10 * (flapTime / 0.22) : Math.sin(elapsed * 11) * 3;
  ctx.fillStyle = "#f2a54c";
  ctx.beginPath(); ctx.ellipse(-5, 5 + wingLift, 10, 6, -0.3, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.beginPath(); ctx.arc(7, -7, 6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#26334a";
  ctx.beginPath(); ctx.arc(9, -7, 2.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#ff865d";
  ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(27, 4); ctx.lineTo(14, 8); ctx.closePath(); ctx.fill();
  ctx.restore();
}

function draw() {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#68bde5");
  sky.addColorStop(1, "#b8eef3");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  const wrap = (start, factor) => ((start - sceneryOffset * factor + W + 180) % (W + 180)) - 90;
  drawCloud(wrap(120, 0.7), 95, 1.1);
  drawCloud(wrap(580, 0.7), 180, 0.8);
  drawCloud(wrap(880, 0.7), 75, 0.65);
  for (const pipe of pipes) {
    const topHeight = pipe.center - pipe.gap / 2;
    const bottomY = pipe.center + pipe.gap / 2;
    drawPipe(pipe.x, 0, topHeight, true);
    drawPipe(pipe.x, bottomY, H - GROUND - bottomY, false);
  }
  ctx.fillStyle = "#63bf85";
  ctx.fillRect(0, H - GROUND, W, GROUND);
  ctx.fillStyle = "#3c996b";
  ctx.fillRect(0, H - GROUND, W, 6);
  for (let x = -40 + (sceneryOffset * 2) % 40; x < W; x += 40) {
    ctx.fillStyle = "#8bdf9c";
    ctx.fillRect(x, H - GROUND + 12, 20, 5);
  }
  drawBird();
  if (scoreFlash > 0) {
    ctx.globalAlpha = scoreFlash / 0.35;
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 28px system-ui";
    ctx.textAlign = "center";
    ctx.fillText("+1", bird.x, bird.y - 42);
    ctx.globalAlpha = 1;
  }
}

function loop(now) {
  frameId = null;
  const dt = Math.min((now - lastTime) / 1000, 0.04);
  lastTime = now;
  if (state === "playing") update(dt);
  draw();
  if (state === "playing") frameId = requestAnimationFrame(loop);
}

window.addEventListener("keydown", event => {
  const key = event.key.toLowerCase();
  if ((state === "playing" || state === "paused") &&
      [" ", "arrowup", "arrowdown", "arrowleft", "arrowright", "p"].includes(key)) event.preventDefault();
  if (key === "p" && !event.repeat) { togglePause(); return; }
  if (event.code === "Space" && !event.repeat) flap();
});
canvas.addEventListener("pointerdown", event => {
  if (event.pointerType === "touch") event.preventDefault();
  flap();
});
startButton.addEventListener("click", () => {
  if (state === "paused") togglePause();
  else startGame();
});
restartButton.addEventListener("click", startGame);
pauseButton.addEventListener("click", togglePause);
muteButton.addEventListener("click", () => {
  muted = !muted;
  muteButton.textContent = muted ? "♪ MUTED" : "♪ SOUND ON";
  muteButton.setAttribute("aria-pressed", String(muted));
  if (!muted) prepareAudio();
});
window.addEventListener("blur", () => { if (state === "playing") togglePause(); });
reset();
draw();
