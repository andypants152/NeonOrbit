import './style.css';

const MAX_DPR = 2.5;

const canvas = document.createElement('canvas');
canvas.id = 'game-canvas';
document.body.appendChild(canvas);

const ctx = canvas.getContext('2d');

let viewportWidth = 0;
let viewportHeight = 0;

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
};

const clearFrame = () => {
  ctx.clearRect(0, 0, viewportWidth, viewportHeight);
};

const drawCenterPoint = () => {
  const radius = 6;
  ctx.fillStyle = '#3e88ff';
  ctx.beginPath();
  ctx.arc(viewportWidth / 2, viewportHeight / 2, radius, 0, Math.PI * 2);
  ctx.fill();
};

const render = (deltaTime) => {
  void deltaTime; // placeholder until game logic uses timing
  clearFrame();
  drawCenterPoint();
};

let lastTime = performance.now();
const gameLoop = (timestamp) => {
  const deltaTime = (timestamp - lastTime) / 1000;
  lastTime = timestamp;

  render(deltaTime);
  requestAnimationFrame(gameLoop);
};

window.addEventListener('resize', resizeCanvas);

resizeCanvas();
requestAnimationFrame((timestamp) => {
  lastTime = timestamp;
  gameLoop(timestamp);
});
