import './style.css';

const MAX_DPR = 2.5;

const canvas = document.createElement('canvas');
canvas.id = 'game-canvas';
document.body.appendChild(canvas);

const ctx = canvas.getContext('2d');

let viewportWidth = 0;
let viewportHeight = 0;
let backgroundGradient = null;
let hasPointerInput = false;
let pointerJustPressed = false;
let enterWasPressed = false;
let score = 0;
let highScore = 0;
let restartReadyTime = 0;
let overheat = 0;
let runTime = 0;
let hazardSpawnTimer = 0;
let lastTapTime = 0;
let lastShotTime = 0;

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

export const inputState = {
  isPressed: false,
  pointer: { x: 0, y: 0 },
  enterPressed: false,
};

let pointerActive = false;
let spaceActive = false;

const updateIsPressed = () => {
  inputState.isPressed = pointerActive || spaceActive;
};

const resizeCanvas = () => {
  const { innerWidth: width, innerHeight: height } = window;
  const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);

  viewportWidth = width;
  viewportHeight = height;

  const base = Math.min(viewportWidth, viewportHeight);
  radiusBounds.min = clamp(base * 0.14, 60, 160);
  radiusBounds.max = clamp(base * 0.48, 180, 420);
  player.radius = clamp(player.radius, radiusBounds.min, radiusBounds.max);

  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); // ensure 1 CSS pixel = 1 unit in canvas space

  const centerX = viewportWidth / 2;
  const centerY = viewportHeight / 2;
  const maxRadius = Math.max(viewportWidth, viewportHeight) * 0.75;
  backgroundGradient = ctx.createRadialGradient(centerX, centerY, maxRadius * 0.08, centerX, centerY, maxRadius);
  backgroundGradient.addColorStop(0, 'rgba(31, 43, 61, 0.55)');
  backgroundGradient.addColorStop(1, 'rgba(5, 7, 12, 0.95)');

  if (!hasPointerInput) {
    inputState.pointer.x = viewportWidth / 2;
    inputState.pointer.y = viewportHeight / 2;
  } else {
    inputState.pointer.x = clamp(inputState.pointer.x, 0, viewportWidth);
    inputState.pointer.y = clamp(inputState.pointer.y, 0, viewportHeight);
  }
};

const getPointerPosition = (event) => {
  const rect = canvas.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  return { x, y };
};

const handlePointerMove = (event) => {
  if (event.pointerType === 'touch') {
    event.preventDefault();
  }
  const { x, y } = getPointerPosition(event);
  inputState.pointer.x = x;
  inputState.pointer.y = y;
  hasPointerInput = true;
};

canvas.addEventListener(
  'pointerdown',
  (event) => {
    if (event.pointerType === 'touch') {
      event.preventDefault();
    }
    handlePointerMove(event);
    pointerActive = true;
    pointerJustPressed = true;
    updateIsPressed();
    canvas.setPointerCapture(event.pointerId);
    checkDoubleTap();
  },
  { passive: false }
);

canvas.addEventListener(
  'pointermove',
  (event) => {
    handlePointerMove(event);
  },
  { passive: false }
);

const endPointer = (event) => {
  if (event.pointerType === 'touch') {
    event.preventDefault();
  }
  pointerActive = false;
  updateIsPressed();
  if (canvas.hasPointerCapture(event.pointerId)) {
    canvas.releasePointerCapture(event.pointerId);
  }
};

canvas.addEventListener('pointerup', endPointer, { passive: false });
canvas.addEventListener('pointercancel', endPointer, { passive: false });
canvas.addEventListener('pointerleave', endPointer, { passive: false });
canvas.addEventListener('contextmenu', (event) => {
  event.preventDefault();
});

window.addEventListener('keydown', (event) => {
  if (event.code === 'Space') {
    event.preventDefault();
    spaceActive = true;
    updateIsPressed();
  }
  if (event.code === 'Enter') {
    inputState.enterPressed = true;
  }
});

window.addEventListener('keyup', (event) => {
  if (event.code === 'Space') {
    event.preventDefault();
    spaceActive = false;
    updateIsPressed();
  }
  if (event.code === 'Enter') {
    inputState.enterPressed = false;
  }
});

document.addEventListener(
  'gesturestart',
  (event) => {
    event.preventDefault();
  },
  { passive: false }
);

const clearFrame = (backgroundAlpha = 1) => {
  if (backgroundAlpha >= 1) {
    ctx.clearRect(0, 0, viewportWidth, viewportHeight);
  }
  ctx.globalAlpha = backgroundAlpha;
  ctx.fillStyle = '#0b0e14';
  ctx.fillRect(0, 0, viewportWidth, viewportHeight);

  ctx.fillStyle = backgroundGradient || '#0b0e14';
  ctx.globalAlpha = Math.min(1, backgroundAlpha * 0.9);
  ctx.fillRect(0, 0, viewportWidth, viewportHeight);
  ctx.globalAlpha = 1;
};

const drawCenterPoint = (centerX = viewportWidth / 2, centerY = viewportHeight / 2) => {
  const radius = 6;
  ctx.fillStyle = '#3e88ff';
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
  ctx.fill();
};

const GameState = {
  TITLE: 'title',
  PLAYING: 'playing',
  PAUSED: 'paused',
  GAMEOVER: 'gameover',
};

let gameState = GameState.TITLE;
let justEnteredPlaying = false;

const player = {
  angle: 0,
  angularVelocity: 1.6, // radians per second
  radius: 160,
  radialVelocity: -20,
};

const PLAYER_DRAW_RADIUS = 10;
const radiusBounds = { min: 80, max: 260 };
const trail = [];
const MAX_TRAIL_POINTS = 28;
const projectiles = [];
const muzzleFlashes = [];

let shakeMagnitude = 0;
const SHAKE_DECAY = 9; // per second
const hazards = [];
const flash = { alpha: 0 };
const GAMEOVER_RESTART_DELAY = 3; // seconds
const HAZARD_WARNING_DURATION = 0.8; // seconds
const MIN_SPAWN_RADIUS_GAP = 60;
const MIN_SPAWN_ANGLE_GAP = (20 * Math.PI) / 180;
const INITIAL_HAZARD_COUNT = 0;
const MAX_HAZARDS = 10;
const DOUBLE_TAP_WINDOW_MS = 260;
const SHOT_COOLDOWN = 1 / 6; // seconds per shot
const PROJECTILE_SPEED = 700;
const PROJECTILE_LIFETIME = 1.2;
const PROJECTILE_RADIUS = 3.2;
const MUZZLE_FLASH_LIFETIME = 0.12;

const randomRange = (min, max) => Math.random() * (max - min) + min;
const formatScore = (value) => Math.floor(value).toString();
const HIGH_SCORE_KEY = 'neonOrbitHighScore';

const loadHighScore = () => {
  try {
    const stored = localStorage.getItem(HIGH_SCORE_KEY);
    highScore = stored ? Number(stored) || 0 : 0;
  } catch (error) {
    console.warn('Unable to load high score', error);
    highScore = 0;
  }
};

const saveHighScore = () => {
  try {
    localStorage.setItem(HIGH_SCORE_KEY, String(Math.floor(highScore)));
  } catch (error) {
    console.warn('Unable to save high score', error);
  }
};

loadHighScore();

const triggerShake = (strength = 5) => {
  shakeMagnitude = Math.min(shakeMagnitude + strength, 12);
};

const triggerFlash = (strength = 0.7) => {
  flash.alpha = Math.min(1, flash.alpha + strength);
};

const tryFireShot = () => {
  if (gameState !== GameState.PLAYING) return;
  const now = performance.now() / 1000;
  if (now - lastShotTime < SHOT_COOLDOWN) return;

  lastShotTime = now;
  const centerX = viewportWidth / 2;
  const centerY = viewportHeight / 2;
  const dirX = Math.cos(player.angle);
  const dirY = Math.sin(player.angle);
  const speed = PROJECTILE_SPEED;
  const proj = {
    x: centerX + dirX * player.radius,
    y: centerY + dirY * player.radius,
    vx: dirX * speed,
    vy: dirY * speed,
    life: PROJECTILE_LIFETIME,
  };
  projectiles.push(proj);
  muzzleFlashes.push({
    x: proj.x,
    y: proj.y,
    life: MUZZLE_FLASH_LIFETIME,
    maxLife: MUZZLE_FLASH_LIFETIME,
  });
};

const checkDoubleTap = () => {
  const nowMs = performance.now();
  if (nowMs - lastTapTime <= DOUBLE_TAP_WINDOW_MS) {
    tryFireShot();
    lastTapTime = 0;
  } else {
    lastTapTime = nowMs;
  }
};

const spawnHazard = () => {
  if (hazards.length >= MAX_HAZARDS) return false;

  const tries = 12;
  const radiusSpan = radiusBounds.max - radiusBounds.min;
  for (let attempt = 0; attempt < tries; attempt += 1) {
    const radius = randomRange(radiusBounds.min + 30, radiusBounds.max - 20);
    if (Math.abs(radius - player.radius) < MIN_SPAWN_RADIUS_GAP) continue;

    const angle = randomRange(0, Math.PI * 2);
    const angleDiff = Math.abs(Math.atan2(Math.sin(angle - player.angle), Math.cos(angle - player.angle)));
    if (angleDiff < MIN_SPAWN_ANGLE_GAP) continue;

    const arcLength = randomRange(0.35, 0.8);
    const angularVelocity = randomRange(-1.6, 1.6);
    const thickness = randomRange(10, 18);
    const radialVelocity = randomRange(-12, 12);
    hazards.push({
      radius,
      arcLength,
      angularVelocity,
      angle,
      thickness,
      radialVelocity,
      phase: 'warning',
      phaseTime: 0,
      warningDuration: HAZARD_WARNING_DURATION,
    });
    return true;
  }
  return false;
};

const enterGameOver = () => {
  gameState = GameState.GAMEOVER;
  restartReadyTime = performance.now() + GAMEOVER_RESTART_DELAY * 1000;
  pointerJustPressed = false;
  enterWasPressed = inputState.enterPressed;

  if (score > highScore) {
    highScore = score;
    saveHighScore();
  }
  triggerShake(12);
  triggerFlash(0.9);
};

const sampleShake = (deltaTime) => {
  if (shakeMagnitude <= 0.01) {
    return { x: 0, y: 0 };
  }
  shakeMagnitude *= Math.exp(-SHAKE_DECAY * deltaTime);
  const angle = Math.random() * Math.PI * 2;
  const magnitude = shakeMagnitude;
  return {
    x: Math.cos(angle) * magnitude,
    y: Math.sin(angle) * magnitude,
  };
};

const consumeStartInput = () => {
  const pointerStart = pointerJustPressed;
  pointerJustPressed = false;

  const enterJustPressed = inputState.enterPressed && !enterWasPressed;
  enterWasPressed = inputState.enterPressed;

  return pointerStart || enterJustPressed;
};

const resetRun = () => {
  player.angle = 0;
  player.radius = clamp((radiusBounds.min + radiusBounds.max) / 2, radiusBounds.min, radiusBounds.max);
  player.radialVelocity = -20;
  trail.length = 0;
  hazards.length = 0;
  projectiles.length = 0;
  muzzleFlashes.length = 0;
  flash.alpha = 0;
  shakeMagnitude = 0;
  score = 0;
  restartReadyTime = 0;
  overheat = 0;
  runTime = 0;
  hazardSpawnTimer = 0;

  for (let i = 0; i < INITIAL_HAZARD_COUNT; i += 1) {
    spawnHazard();
  }
};

const drawStackedText = (lines) => {
  ctx.fillStyle = '#e7ecf4';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const centerX = viewportWidth / 2;
  const centerY = viewportHeight / 2;
  const lineSpacing = 44;
  const totalHeight = lineSpacing * (lines.length - 1);
  const startY = centerY - totalHeight / 2;

  lines.forEach((line, index) => {
    const y = startY + index * lineSpacing;
    ctx.font = line.font;
    ctx.fillText(line.text, centerX, y);
  });
};

const renderTitle = () => {
  drawStackedText([
    { text: 'NEON ORBIT', font: '700 36px "Segoe UI", "Helvetica Neue", Arial, sans-serif' },
    { text: 'Tap or press Enter to start', font: '400 18px "Segoe UI", "Helvetica Neue", Arial, sans-serif' },
    { text: `High Score: ${formatScore(highScore)}`, font: '400 16px "Segoe UI", "Helvetica Neue", Arial, sans-serif' },
  ]);
};

const renderTrail = (shakeOffset) => {
  if (trail.length < 2) return;

  ctx.save();
  ctx.lineCap = 'round';
  for (let i = trail.length - 1; i > 0; i -= 1) {
    const p1 = trail[i];
    const p0 = trail[i - 1];
    const t = i / trail.length;
    ctx.strokeStyle = `rgba(92, 244, 255, ${t * 0.28})`;
    ctx.lineWidth = 2 + t * 3;
    ctx.beginPath();
    ctx.moveTo(p0.x + shakeOffset.x, p0.y + shakeOffset.y);
    ctx.lineTo(p1.x + shakeOffset.x, p1.y + shakeOffset.y);
    ctx.stroke();
  }
  ctx.restore();
};

const renderPlaying = (shakeOffset) => {
  const baseCenterX = viewportWidth / 2;
  const baseCenterY = viewportHeight / 2;
  const playerWorldX = baseCenterX + Math.cos(player.angle) * player.radius;
  const playerWorldY = baseCenterY + Math.sin(player.angle) * player.radius;

  trail.push({ x: playerWorldX, y: playerWorldY });
  if (trail.length > MAX_TRAIL_POINTS) {
    trail.shift();
  }

  const centerX = baseCenterX + shakeOffset.x;
  const centerY = baseCenterY + shakeOffset.y;
  const x = playerWorldX + shakeOffset.x;
  const y = playerWorldY + shakeOffset.y;

  // core point
  drawCenterPoint(centerX, centerY);

  // orbit line (subtle)
  ctx.strokeStyle = 'rgba(62, 136, 255, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(centerX, centerY, player.radius, 0, Math.PI * 2);
  ctx.stroke();

  renderTrail(shakeOffset);
  renderHazards(centerX, centerY, shakeOffset);
  renderProjectiles(shakeOffset);

  // player
  ctx.save();
  ctx.fillStyle = '#5cf4ff';
  ctx.shadowColor = '#5cf4ff';
  ctx.shadowBlur = 22;
  ctx.beginPath();
  ctx.arc(x, y, PLAYER_DRAW_RADIUS, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // score HUD
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#e7ecf4';
  ctx.font = '600 18px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
  ctx.fillText(`Score: ${formatScore(score)}`, 16 + shakeOffset.x, 16 + shakeOffset.y);
  ctx.font = '400 14px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
  ctx.fillText(`High: ${formatScore(highScore)}`, 16 + shakeOffset.x, 38 + shakeOffset.y);

  // overheat bar
  const barX = 16 + shakeOffset.x;
  const barY = 60 + shakeOffset.y;
  const barWidth = 120;
  const barHeight = 8;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.fillRect(barX, barY, barWidth, barHeight);
  ctx.fillStyle = 'rgba(255, 96, 122, 0.85)';
  ctx.fillRect(barX, barY, barWidth * clamp(overheat, 0, 1), barHeight);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
  ctx.strokeRect(barX, barY, barWidth, barHeight);
  ctx.restore();
};

const renderPaused = () => {
  drawStackedText([{ text: 'Paused', font: '700 28px "Segoe UI", "Helvetica Neue", Arial, sans-serif' }]);
};

const renderGameOver = () => {
  const remainingMs = restartReadyTime - performance.now();
  const countdown = Math.max(0, Math.ceil(remainingMs / 1000));
  const prompt = countdown > 0 ? `Tap to restart in ${countdown}...` : 'Tap or press Enter to restart';

  drawStackedText([
    { text: 'Game Over', font: '700 28px "Segoe UI", "Helvetica Neue", Arial, sans-serif' },
    { text: `Score: ${formatScore(score)}`, font: '600 18px "Segoe UI", "Helvetica Neue", Arial, sans-serif' },
    { text: `High Score: ${formatScore(highScore)}`, font: '400 16px "Segoe UI", "Helvetica Neue", Arial, sans-serif' },
    { text: prompt, font: '400 16px "Segoe UI", "Helvetica Neue", Arial, sans-serif' },
  ]);
};

const renderHazards = (centerX, centerY, shakeOffset) => {
  if (!hazards.length) return;
  ctx.save();
  ctx.lineCap = 'round';
  hazards.forEach((hazard) => {
    const isWarning = hazard.phase === 'warning';
    ctx.lineWidth = isWarning ? Math.max(8, hazard.thickness * 0.8) : hazard.thickness;
    ctx.strokeStyle = isWarning ? 'rgba(255, 160, 196, 0.35)' : 'rgba(255, 96, 122, 0.8)';
    ctx.beginPath();
    ctx.arc(
      centerX + shakeOffset.x,
      centerY + shakeOffset.y,
      hazard.radius,
      hazard.angle,
      hazard.angle + hazard.arcLength
    );
    ctx.stroke();
  });
  ctx.restore();
};

const renderProjectiles = (shakeOffset) => {
  if (!projectiles.length && !muzzleFlashes.length) return;
  ctx.save();
  ctx.lineCap = 'round';

  // muzzle flashes
  muzzleFlashes.forEach((flashFx) => {
    const t = clamp(flashFx.life / flashFx.maxLife, 0, 1);
    ctx.fillStyle = `rgba(255, 255, 255, ${0.4 * t})`;
    ctx.beginPath();
    ctx.arc(flashFx.x + shakeOffset.x, flashFx.y + shakeOffset.y, 6 * t, 0, Math.PI * 2);
    ctx.fill();
  });

  // projectiles
  projectiles.forEach((p) => {
    ctx.fillStyle = '#a6f6ff';
    ctx.shadowColor = '#a6f6ff';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(p.x + shakeOffset.x, p.y + shakeOffset.y, PROJECTILE_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  });

  ctx.restore();
};

const render = (deltaTime) => {
  const backgroundAlpha = gameState === GameState.PLAYING ? (justEnteredPlaying ? 1 : 0.18) : 1;
  if (justEnteredPlaying) {
    justEnteredPlaying = false;
    trail.length = 0;
    projectiles.length = 0;
    muzzleFlashes.length = 0;
  }

  clearFrame(backgroundAlpha);

  const shakeOffset = gameState === GameState.PLAYING ? sampleShake(deltaTime) : { x: 0, y: 0 };

  switch (gameState) {
    case GameState.TITLE:
      renderTitle();
      break;
    case GameState.PLAYING:
      renderPlaying(shakeOffset);
      break;
    case GameState.PAUSED:
      renderPaused();
      break;
    case GameState.GAMEOVER:
      renderGameOver();
      break;
    default:
      break;
  }

  if (flash.alpha > 0.01) {
    ctx.save();
    ctx.globalAlpha = flash.alpha;
    ctx.fillStyle = '#d4f1ff';
    ctx.fillRect(0, 0, viewportWidth, viewportHeight);
    ctx.restore();
    flash.alpha = Math.max(0, flash.alpha - deltaTime * 2.5);
  }
};

const updateState = () => {
  if (gameState === GameState.TITLE && consumeStartInput()) {
    gameState = GameState.PLAYING;
    justEnteredPlaying = true;
    resetRun();
  } else if (gameState === GameState.GAMEOVER) {
    const canRestart = performance.now() >= restartReadyTime;
    if (canRestart && consumeStartInput()) {
      gameState = GameState.PLAYING;
      justEnteredPlaying = true;
      resetRun();
    } else {
      // keep edge tracking fresh while waiting
      enterWasPressed = inputState.enterPressed;
      pointerJustPressed = false;
    }
  }
};

const updateScore = (deltaTime) => {
  if (gameState !== GameState.PLAYING) return;
  const span = radiusBounds.max - radiusBounds.min || 1;
  const radiusNorm = clamp((player.radius - radiusBounds.min) / span, 0, 1);

  const innerPenalty = 0.2;
  const riskGate = clamp((radiusNorm - innerPenalty) / (1 - innerPenalty), 0, 1);

  const radialSpeedRisk = Math.abs(player.radialVelocity) / 140;
  const angularSpeedRisk = Math.abs(player.angularVelocity) / 2.2;
  const radiusRisk = radiusNorm * 1.4;

  const risk = riskGate * (radiusRisk * 0.6 + (radialSpeedRisk + angularSpeedRisk) * 0.5);
  const rate = 10; // base rate multiplier
  score += Math.max(0, risk) * rate * deltaTime;
};

const updateProjectiles = (deltaTime) => {
  if (gameState !== GameState.PLAYING) {
    projectiles.length = 0;
    muzzleFlashes.length = 0;
    return;
  }

  // fade muzzle flashes
  for (let i = muzzleFlashes.length - 1; i >= 0; i -= 1) {
    muzzleFlashes[i].life -= deltaTime;
    if (muzzleFlashes[i].life <= 0) {
      muzzleFlashes.splice(i, 1);
    }
  }

  const centerX = viewportWidth / 2;
  const centerY = viewportHeight / 2;
  const margin = 40;

  for (let i = projectiles.length - 1; i >= 0; i -= 1) {
    const p = projectiles[i];
    p.life -= deltaTime;
    p.x += p.vx * deltaTime;
    p.y += p.vy * deltaTime;

    const offscreen =
      p.life <= 0 ||
      p.x < -margin ||
      p.x > viewportWidth + margin ||
      p.y < -margin ||
      p.y > viewportHeight + margin;

    let hit = false;
    if (!offscreen) {
      const projAngle = Math.atan2(p.y - centerY, p.x - centerX);
      const projRadius = Math.hypot(p.x - centerX, p.y - centerY);
      for (let h = hazards.length - 1; h >= 0; h -= 1) {
        const hazard = hazards[h];
        if (hazard.phase !== 'active') continue;
        const radialHit = Math.abs(projRadius - hazard.radius) <= hazard.thickness + PROJECTILE_RADIUS;
        const angularDiff = Math.atan2(Math.sin(projAngle - hazard.angle), Math.cos(projAngle - hazard.angle));
        const withinArc = Math.abs(angularDiff) <= hazard.arcLength / 2 + (PROJECTILE_RADIUS / hazard.radius) * 1.3;
        if (radialHit && withinArc) {
          hazards.splice(h, 1);
          triggerShake(3);
          overheat = clamp(overheat - 0.08, 0, 1);
          score += 25;
          hit = true;
          break;
        }
      }
    }

    if (offscreen || hit) {
      projectiles.splice(i, 1);
    }
  }
};

const updatePlayer = (deltaTime) => {
  if (gameState !== GameState.PLAYING) {
    return;
  }

  const outwardAccel = 220;
  const inwardAccel = 120;
  const radialDamping = 0.9;

  if (inputState.isPressed) {
    player.radialVelocity += outwardAccel * deltaTime;
  } else {
    player.radialVelocity -= inwardAccel * deltaTime;
  }

  player.radialVelocity *= Math.pow(radialDamping, deltaTime * 60); // gentle damping

  player.radius += player.radialVelocity * deltaTime;
  if (player.radius < radiusBounds.min) {
    player.radius = radiusBounds.min;
    const impact = Math.abs(player.radialVelocity);
    player.radialVelocity = Math.max(0, player.radialVelocity);
    if (impact > 10) {
      triggerShake(clamp(impact / 20, 2, 6));
    }
  } else if (player.radius > radiusBounds.max) {
    player.radius = radiusBounds.max;
    const impact = Math.abs(player.radialVelocity);
    player.radialVelocity = Math.min(0, player.radialVelocity);
    if (impact > 10) {
      triggerShake(clamp(impact / 20, 2, 6));
    }
  }

  player.angle += player.angularVelocity * deltaTime;
};

const updateOverheat = (deltaTime) => {
  if (gameState !== GameState.PLAYING) return;

  const span = radiusBounds.max - radiusBounds.min || 1;
  const radiusNorm = clamp((player.radius - radiusBounds.min) / span, 0, 1);

  const innerZone = 0.25;
  const outerZone = 0.85;
  let delta = -0.05; // passive cooling

  if (radiusNorm < innerZone) {
    const pressure = 1 - radiusNorm / innerZone; // 0..1 as you approach min
    delta += pressure * 0.8;
  } else if (radiusNorm > outerZone) {
    const pressure = (radiusNorm - outerZone) / (1 - outerZone); // 0..1 near max
    delta += pressure * 0.65;
  } else if (radiusNorm > 0.45 && radiusNorm < 0.75) {
    delta -= 0.04; // extra cooling in the safer middle band
  }

  overheat += delta * deltaTime;
  overheat = clamp(overheat, 0, 1);
  if (overheat >= 1) {
    enterGameOver();
  }
};

const updateHazards = (deltaTime) => {
  if (gameState !== GameState.PLAYING) return;

  const centerX = viewportWidth / 2;
  const centerY = viewportHeight / 2;

  for (const hazard of hazards) {
    hazard.phaseTime += deltaTime;
    if (hazard.phase === 'warning' && hazard.phaseTime >= hazard.warningDuration) {
      hazard.phase = 'active';
      hazard.phaseTime = 0;
    }

    hazard.angle += hazard.angularVelocity * deltaTime;
    hazard.angle = (hazard.angle + Math.PI * 2) % (Math.PI * 2);

    hazard.radius += hazard.radialVelocity * deltaTime;
    const innerLimit = radiusBounds.min + 20;
    const outerLimit = radiusBounds.max - 15;
    if (hazard.radius < innerLimit) {
      hazard.radius = innerLimit;
      hazard.radialVelocity = Math.abs(hazard.radialVelocity);
    } else if (hazard.radius > outerLimit) {
      hazard.radius = outerLimit;
      hazard.radialVelocity = -Math.abs(hazard.radialVelocity);
    }

    if (hazard.phase !== 'active') continue;

    const radialHit = Math.abs(player.radius - hazard.radius) <= hazard.thickness + PLAYER_DRAW_RADIUS;
    const angularDiff = Math.atan2(Math.sin(player.angle - hazard.angle), Math.cos(player.angle - hazard.angle));
    const withinArc = Math.abs(angularDiff) <= hazard.arcLength / 2 + (PLAYER_DRAW_RADIUS / hazard.radius) * 1.2;

    if (radialHit && withinArc) {
      enterGameOver();
      break;
    }
  }

  hazardSpawnTimer += deltaTime;
  const spawnInterval = Math.max(1.1, 2.6 - runTime * 0.05);
  if (hazardSpawnTimer >= spawnInterval) {
    if (spawnHazard()) {
      hazardSpawnTimer = 0;
    } else {
      hazardSpawnTimer = spawnInterval * 0.5; // retry soon if blocked
    }
  }
};

let lastTime = performance.now();
const gameLoop = (timestamp) => {
  const deltaTime = (timestamp - lastTime) / 1000;
  lastTime = timestamp;

  updateState();
  if (gameState === GameState.PLAYING) {
    runTime += deltaTime;
  }
  updatePlayer(deltaTime);
  updateOverheat(deltaTime);
  updateHazards(deltaTime);
  updateProjectiles(deltaTime);
  updateScore(deltaTime);
  render(deltaTime);
  requestAnimationFrame(gameLoop);
};

window.addEventListener('resize', resizeCanvas);

resizeCanvas();
requestAnimationFrame((timestamp) => {
  lastTime = timestamp;
  gameLoop(timestamp);
});
