import './style.css';

const MAX_DPR = 2.5;

const canvas = document.createElement('canvas');
canvas.id = 'game-canvas';
document.body.appendChild(canvas);

const ctx = canvas.getContext('2d');

let viewportWidth = 0;
let viewportHeight = 0;
let hasPointerInput = false;
let pointerJustPressed = false;
let enterWasPressed = false;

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

  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); // ensure 1 CSS pixel = 1 unit in canvas space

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

const clearFrame = () => {
  ctx.clearRect(0, 0, viewportWidth, viewportHeight);
  ctx.fillStyle = '#0b0e14';
  ctx.fillRect(0, 0, viewportWidth, viewportHeight);
};

const drawCenterPoint = () => {
  const radius = 6;
  ctx.fillStyle = '#3e88ff';
  ctx.beginPath();
  ctx.arc(viewportWidth / 2, viewportHeight / 2, radius, 0, Math.PI * 2);
  ctx.fill();
};

const GameState = {
  TITLE: 'title',
  PLAYING: 'playing',
  PAUSED: 'paused',
  GAMEOVER: 'gameover',
};

let gameState = GameState.TITLE;

const consumeStartInput = () => {
  const pointerStart = pointerJustPressed;
  pointerJustPressed = false;

  const enterJustPressed = inputState.enterPressed && !enterWasPressed;
  enterWasPressed = inputState.enterPressed;

  return pointerStart || enterJustPressed;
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
  ]);
};

const renderPlaying = () => {
  drawCenterPoint();
};

const renderPaused = () => {
  drawStackedText([{ text: 'Paused', font: '700 28px "Segoe UI", "Helvetica Neue", Arial, sans-serif' }]);
};

const renderGameOver = () => {
  drawStackedText([{ text: 'Game Over', font: '700 28px "Segoe UI", "Helvetica Neue", Arial, sans-serif' }]);
};

const render = (deltaTime) => {
  void deltaTime; // placeholder until game logic uses timing
  clearFrame();

  switch (gameState) {
    case GameState.TITLE:
      renderTitle();
      break;
    case GameState.PLAYING:
      renderPlaying();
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
};

const updateState = () => {
  if (gameState === GameState.TITLE && consumeStartInput()) {
    gameState = GameState.PLAYING;
  }
};

let lastTime = performance.now();
const gameLoop = (timestamp) => {
  const deltaTime = (timestamp - lastTime) / 1000;
  lastTime = timestamp;

  updateState();
  render(deltaTime);
  requestAnimationFrame(gameLoop);
};

window.addEventListener('resize', resizeCanvas);

resizeCanvas();
requestAnimationFrame((timestamp) => {
  lastTime = timestamp;
  gameLoop(timestamp);
});
