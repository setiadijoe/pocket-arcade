import { getSavedPlayerName } from "../shared/player-name.js";

const canvas = document.getElementById("game-canvas");
const scoreOutput = document.getElementById("score");
const highScoreOutput = document.getElementById("high-score");
const livesOutput = document.getElementById("lives");
const levelOutput = document.getElementById("level");
const powerUpStatus = document.getElementById("power-up-status");
const overlay = document.getElementById("screen-overlay");
const overlayTitle = document.getElementById("overlay-title");
const overlayMessage = document.getElementById("overlay-message");
const statusMessage = document.getElementById("game-status");
const startButton = document.getElementById("start-button");
const fireButton = document.getElementById("fire-button");
const topScoreName = document.getElementById("top-score-name");
const topScoreValue = document.getElementById("top-score-value");
const topScoreMessage = document.getElementById("top-score-message");
const viewHighScoresButton = document.getElementById("view-high-scores");
const highScoresDialog = document.getElementById("high-scores-dialog");
const highScoresList = document.getElementById("high-scores-list");
const loadMoreScoresButton = document.getElementById("load-more-scores");
const closeHighScoresButton = document.getElementById("close-high-scores");
const scoreSubmitDialog = document.getElementById("score-submit-dialog");
const scoreSubmitForm = document.getElementById("score-submit-form");
const scoreSubmitTitle = document.getElementById("score-submit-title");
const gameOverScore = document.getElementById("game-over-score");
const scoreSubmitError = document.getElementById("score-submit-error");
const cancelScoreSubmitButton = document.getElementById("cancel-score-submit");
const mainMenuButton = document.getElementById("main-menu");
const retryGameButton = document.getElementById("retry-game");

const INVADERS_GAME_ID = import.meta.env?.VITE_SPACE_INVADERS_TITLE_GAME_ID;
const API_BASE_URL = import.meta.env.DEV
  ? window.location.origin
  : import.meta.env.VITE_API_BASE_URL || "https://api-games.nunbun.sbs";

if (!(canvas instanceof HTMLCanvasElement)) throw new Error("Canvas tidak ditemukan.");
const context = canvas.getContext("2d");
if (!context) throw new Error("Canvas 2D tidak tersedia.");

const WORLD_WIDTH = 960;
const WORLD_HEIGHT = 600;
const ALIEN_FORMATIONS = [
  ["11111111111", "11111111111", "11111111111", "11111111111", "11111111111"],
  ["11100000111", "01110001110", "00111011100", "00011111000", "00001110000"],
  ["11100000111", "11110001111", "11110001111", "11100000111", "11000000011"],
  ["10101010101", "01010101010", "10101010101", "01010101010", "10101010101"],
  ["00000100000", "00011111000", "01111111110", "00011111000", "00000100000"],
  ["11110000000", "01111000000", "00111100000", "00011110000", "00001111000"],
  ["10001000100", "11011101100", "00111111000", "11011101100", "10001000100"],
  ["11000000011", "11100000111", "11110001111", "11100000111", "11000000011"],
  ["00000100000", "00011111000", "11111111111", "00011111000", "00000100000"],
  ["11111111111", "11011111011", "10111111101", "11011111011", "11111111111"]
];
const keys = new Set();
const fireInputs = new Set();
const FIRE_INTERVAL = 0.25;
let inputDirection = 0;
let previousTime = 0;
let highScoresCursor = "";
let highScoresLoaded = 0;
let highScoresLoading = false;
let highScoresHasMore = true;
let sessionHighScore = 0;

const game = {
  state: "ready",
  score: 0,
  lives: 3,
  level: 1,
  direction: 1,
  alienStep: 0,
  alienDropTimer: 0,
  alienFireTimer: 0.8,
  ufoTimer: 12,
  player: { x: WORLD_WIDTH / 2 - 24, y: 540, width: 48, height: 24, cooldown: 0 },
  playerBullets: [],
  alienBullets: [],
  powerUps: [],
  wingmen: false,
  invulnerability: 0,
  aliens: [],
  shields: [],
  ufo: null
};

function makeScoresUrl(limit, cursor = "") {
  if (!INVADERS_GAME_ID) throw new Error("Set VITE_SPACE_INVADERS_TITLE_GAME_ID in .env");
  const url = new URL("/api/scores", API_BASE_URL);
  url.searchParams.set("title_game_id", INVADERS_GAME_ID);
  url.searchParams.set("limit", String(limit));
  if (cursor) url.searchParams.set("cursor", cursor);
  return url;
}

async function fetchScores(limit, cursor = "") {
  const response = await fetch(makeScoresUrl(limit, cursor));
  if (!response.ok) throw new Error(`Tidak dapat memuat skor (${response.status})`);
  const page = await response.json();
  if (!page || !Array.isArray(page.scores) || typeof page.nextCursor !== "string") {
    throw new Error("Server skor mengembalikan data yang tidak valid");
  }
  if (page.scores.some((entry) => !entry || typeof entry.name !== "string" || !Number.isSafeInteger(entry.score))) {
    throw new Error("Server skor mengembalikan data yang tidak valid");
  }
  return page;
}

async function loadTopScore() {
  try {
    const page = await fetchScores(1);
    const [top] = page.scores;
    topScoreMessage.textContent = "";
    if (!top) {
      topScoreName.textContent = "NO RECORDS";
      topScoreValue.textContent = "------";
      return;
    }
    topScoreName.textContent = top.name;
    topScoreValue.textContent = String(top.score).padStart(6, "0");
  } catch (error) {
    topScoreName.textContent = "UNAVAILABLE";
    topScoreValue.textContent = "------";
    topScoreMessage.textContent = `Skor tidak dapat dimuat: ${error.message}`;
  }
}

function appendHighScores(scores) {
  for (const [index, entry] of scores.entries()) {
    const row = document.createElement("li");
    const rank = document.createElement("span");
    const name = document.createElement("span");
    const value = document.createElement("span");
    rank.textContent = `${String(highScoresLoaded + index + 1).padStart(2, "0")}.`;
    name.textContent = entry.name;
    value.textContent = String(entry.score).padStart(6, "0");
    row.append(rank, name, value);
    highScoresList.append(row);
  }
  highScoresLoaded += scores.length;
}

async function loadHighScores(reset = false) {
  if (highScoresLoading || (!reset && !highScoresHasMore)) return;
  if (reset) {
    highScoresCursor = "";
    highScoresLoaded = 0;
    highScoresHasMore = true;
    highScoresList.replaceChildren();
    const message = document.createElement("li");
    message.textContent = "Memuat skor...";
    highScoresList.append(message);
  }
  highScoresLoading = true;
  loadMoreScoresButton.disabled = true;
  try {
    const page = await fetchScores(10, highScoresCursor);
    if (highScoresLoaded === 0) highScoresList.replaceChildren();
    appendHighScores(page.scores);
    if (highScoresLoaded === 0) {
      const message = document.createElement("li");
      message.textContent = "NO RECORDS";
      highScoresList.append(message);
    }
    highScoresCursor = page.nextCursor;
    highScoresHasMore = Boolean(page.nextCursor);
  } catch (error) {
    highScoresList.replaceChildren();
    const message = document.createElement("li");
    message.textContent = `Skor tidak dapat dimuat: ${error.message}`;
    highScoresList.append(message);
  } finally {
    highScoresLoading = false;
    loadMoreScoresButton.disabled = !highScoresHasMore;
    loadMoreScoresButton.hidden = !highScoresHasMore;
  }
}

function createAliens() {
  const aliens = [];
  const columns = 11;
  const formation = ALIEN_FORMATIONS[game.level - 1];
  const rows = formation.length;
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      if (formation[row][column] !== "1") continue;
      aliens.push({
        x: 215 + column * 48,
        y: 105 + row * 42,
        width: 34,
        height: 24,
        row,
        alive: true,
        type: row === 0 ? "top" : row < 3 ? "middle" : "bottom"
      });
    }
  }
  game.aliens = aliens;
  game.direction = 1;
  game.alienStep = 0;
}

function createShields() {
  game.shields = [];
  for (let bunker = 0; bunker < 4; bunker += 1) {
    const left = 140 + bunker * 220;
    for (let row = 0; row < 5; row += 1) {
      for (let column = 0; column < 10; column += 1) {
        const arch = row >= 3 && (column < 3 || column > 6);
        if (!arch) game.shields.push({ x: left + column * 8, y: 450 + row * 8, width: 8, height: 8, health: 3 });
      }
    }
  }
}

function resetLevel() {
  createAliens();
  createShields();
  game.playerBullets = [];
  game.alienBullets = [];
  game.powerUps = [];
  game.ufo = null;
  game.player.x = WORLD_WIDTH / 2 - game.player.width / 2;
  game.player.cooldown = 0;
  overlay.hidden = true;
}

function newGame() {
  fireInputs.clear();
  game.state = "ready";
  game.score = 0;
  game.lives = 3;
  game.level = 1;
  game.wingmen = false;
  game.invulnerability = 0;
  resetLevel();
  updateInterface();
}

function startGame() {
  if (game.state === "gameover" || game.state === "victory") newGame();
  if (game.state === "paused") {
    game.state = "playing";
  } else if (game.state === "ready") {
    game.state = "playing";
  }
  overlay.hidden = true;
  statusMessage.textContent = "Permainan dimulai.";
  updateInterface();
}

function pauseGame() {
  if (game.state === "playing") {
    game.state = "paused";
    overlay.hidden = false;
    overlayTitle.textContent = "PAUSE";
    overlayMessage.textContent = "TEKAN SPASI UNTUK LANJUT";
  } else if (game.state === "paused") {
    startGame();
  }
}

function fire() {
  const maxBullets = game.wingmen ? 18 : 6;
  if (game.state !== "playing" || game.player.cooldown > 0 || game.playerBullets.length >= maxBullets) return;
  const shooters = [{ x: game.player.x, width: game.player.width, y: game.player.y }];
  if (game.wingmen) {
    const center = game.player.x + game.player.width / 2;
    shooters.push(
      { x: center - 44 - 14, width: 28, y: game.player.y + 4 },
      { x: center + 44 - 14, width: 28, y: game.player.y + 4 }
    );
  }
  for (const shooter of shooters) {
    game.playerBullets.push({
      x: shooter.x + shooter.width / 2 - 2,
      y: shooter.y - 10,
      width: 4,
      height: 14
    });
  }
  game.player.cooldown = FIRE_INTERVAL;
}

function beginFiring(source) {
  if (game.state === "ready" || game.state === "paused") startGame();
  if (game.state !== "playing") return;
  fireInputs.add(source);
  fire();
}

function updateInterface() {
  scoreOutput.textContent = String(game.score).padStart(6, "0");
  highScoreOutput.textContent = String(Math.max(sessionHighScore, game.score)).padStart(6, "0");
  livesOutput.textContent = String(game.lives);
  levelOutput.textContent = `${String(game.level).padStart(2, "0")} / 10`;
  if (game.score > sessionHighScore) {
    sessionHighScore = game.score;
    highScoreOutput.textContent = String(sessionHighScore).padStart(6, "0");
  }
  const activePowerUps = [];
  if (game.wingmen) activePowerUps.push("2 PESAWAT PENDAMPING");
  if (game.invulnerability > 0) activePowerUps.push(`SHIELD ${Math.ceil(game.invulnerability)}s`);
  powerUpStatus.textContent = activePowerUps.join("  /  ");
  powerUpStatus.hidden = activePowerUps.length === 0;
}

function overlaps(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

function hitShield(projectile) {
  for (let index = game.shields.length - 1; index >= 0; index -= 1) {
    const shield = game.shields[index];
    if (overlaps(projectile, shield)) {
      shield.health -= 1;
      if (shield.health <= 0) game.shields.splice(index, 1);
      return true;
    }
  }
  return false;
}

function loseLife() {
  game.lives -= 1;
  if (game.lives <= 0) {
    game.state = "gameover";
    fireInputs.clear();
    overlay.hidden = false;
    overlayTitle.textContent = "GAME OVER";
    overlayMessage.textContent = `SKOR ${String(game.score).padStart(6, "0")}`;
    openScoreSubmitDialog();
  } else {
    game.player.x = WORLD_WIDTH / 2 - game.player.width / 2;
    game.playerBullets = [];
    game.alienBullets = [];
  }
  updateInterface();
}

function openScoreSubmitDialog(title = "GAME OVER") {
  scoreSubmitTitle.textContent = title;
  gameOverScore.textContent = String(game.score).padStart(6, "0");
  scoreSubmitError.hidden = true;
  scoreSubmitError.textContent = "";
  if (!scoreSubmitDialog.open) scoreSubmitDialog.showModal();
}

function spawnPowerUp(source) {
  const types = ["life", "wingmen", "shield"];
  game.powerUps.push({
    type: types[Math.floor(Math.random() * types.length)],
    x: source.x + source.width / 2 - 13,
    y: source.y + source.height,
    width: 26,
    height: 20
  });
}

function collectPowerUp(powerUp) {
  if (powerUp.type === "life") {
    game.lives += 1;
    statusMessage.textContent = "POWER-UP: NYAWA TAMBAHAN";
  } else if (powerUp.type === "wingmen") {
    game.wingmen = true;
    statusMessage.textContent = "POWER-UP: 2 PESAWAT PENDAMPING AKTIF";
  } else {
    game.invulnerability = 20;
    statusMessage.textContent = "POWER-UP: KEBAL TEMBAKAN 20 DETIK";
  }
  updateInterface();
}

async function submitScore(event) {
  event.preventDefault();
  const name = getSavedPlayerName().trim();
  if (!name) {
    scoreSubmitError.textContent = "Nama pemain tidak tersedia.";
    scoreSubmitError.hidden = false;
    return;
  }
  for (const button of scoreSubmitForm.querySelectorAll("button")) button.disabled = true;
  try {
    if (!INVADERS_GAME_ID) throw new Error("Set VITE_SPACE_INVADERS_TITLE_GAME_ID di .env");
    const response = await fetch(new URL("/api/scores", API_BASE_URL), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, score: game.score, game_id: INVADERS_GAME_ID })
    });
    const result = await response.json().catch(() => null);
    if (!response.ok) throw new Error(result?.error || `Tidak dapat menyimpan skor (${response.status})`);
    scoreSubmitDialog.close();
    void loadTopScore();
  } catch (error) {
    scoreSubmitError.textContent = `Skor tidak dapat disimpan: ${error.message}`;
    scoreSubmitError.hidden = false;
  } finally {
    for (const button of scoreSubmitForm.querySelectorAll("button")) button.disabled = false;
  }
}

function update(delta) {
  if (game.state !== "playing") return;
  const dt = Math.min(delta, 0.032);
  game.player.cooldown = Math.max(0, game.player.cooldown - dt);
  game.invulnerability = Math.max(0, game.invulnerability - dt);
  if (fireInputs.size > 0 && game.player.cooldown === 0) fire();
  const movementMargin = game.wingmen ? 34 : 30;
  game.player.x = Math.max(
    movementMargin,
    Math.min(WORLD_WIDTH - movementMargin - game.player.width, game.player.x + inputDirection * 300 * dt)
  );

  for (const bullet of game.playerBullets) bullet.y -= 520 * dt;
  game.playerBullets = game.playerBullets.filter((bullet) => bullet.y + bullet.height > 0);

  for (const bullet of game.alienBullets) bullet.y += (180 + game.level * 12) * dt;
  game.alienBullets = game.alienBullets.filter((bullet) => bullet.y < WORLD_HEIGHT);
  for (const powerUp of game.powerUps) powerUp.y += 95 * dt;
  for (let index = game.powerUps.length - 1; index >= 0; index -= 1) {
    const powerUp = game.powerUps[index];
    if (overlaps(powerUp, game.player)) {
      game.powerUps.splice(index, 1);
      collectPowerUp(powerUp);
    } else if (powerUp.y > WORLD_HEIGHT) {
      game.powerUps.splice(index, 1);
    }
  }

  game.alienDropTimer -= dt;
  const alive = game.aliens.filter((alien) => alien.alive);
  if (alive.length === 0) {
    if (game.level === ALIEN_FORMATIONS.length) {
      game.state = "victory";
      fireInputs.clear();
      overlay.hidden = false;
      overlayTitle.textContent = "KAMU MENANG!";
      overlayMessage.textContent = "SEMUA 10 LEVEL TUNTAS";
      statusMessage.textContent = "Semua 10 level selesai. Skor akhir siap disimpan.";
      updateInterface();
      openScoreSubmitDialog("SEMUA LEVEL TUNTAS");
      return;
    }
    game.level += 1;
    resetLevel();
    updateInterface();
    return;
  }
  if (game.alienDropTimer <= 0) {
    const left = Math.min(...alive.map((alien) => alien.x));
    const right = Math.max(...alive.map((alien) => alien.x + alien.width));
    if ((game.direction > 0 && right >= WORLD_WIDTH - 45) || (game.direction < 0 && left <= 45)) {
      game.direction *= -1;
      for (const alien of alive) alien.y += 18;
    } else {
      const speed = 18 + (55 - alive.length) * 0.9 + game.level * 3;
      for (const alien of alive) alien.x += game.direction * speed * dt;
    }
    game.alienDropTimer = 0.035;
  }

  game.alienFireTimer -= dt;
  if (game.alienFireTimer <= 0 && alive.length) {
    const shooters = alive.filter((alien) => !alive.some((other) => other.x === alien.x && other.y > alien.y));
    const shooter = shooters[Math.floor(Math.random() * shooters.length)];
    if (shooter) game.alienBullets.push({ x: shooter.x + shooter.width / 2 - 3, y: shooter.y + shooter.height, width: 6, height: 16 });
    game.alienFireTimer = Math.max(0.22, 0.95 - game.level * 0.06) * (0.7 + Math.random() * 0.6);
  }

  game.ufoTimer -= dt;
  if (!game.ufo && game.ufoTimer <= 0) {
    game.ufo = { x: -70, y: 72, width: 58, height: 24, direction: 1 };
  }
  if (game.ufo) {
    game.ufo.x += 110 * dt;
    if (game.ufo.x > WORLD_WIDTH + 70) {
      game.ufo = null;
      game.ufoTimer = 10 + Math.random() * 8;
    }
  }

  for (let bi = game.playerBullets.length - 1; bi >= 0; bi -= 1) {
    const bullet = game.playerBullets[bi];
    let removed = false;
    if (hitShield(bullet)) { game.playerBullets.splice(bi, 1); removed = true; }
    if (!removed && game.ufo && overlaps(bullet, game.ufo)) {
      game.playerBullets.splice(bi, 1);
      spawnPowerUp(game.ufo);
      game.ufo = null;
      game.score += 100 + game.level * 10;
      game.ufoTimer = 10 + Math.random() * 8;
      removed = true;
    }
    if (!removed) {
      for (const alien of game.aliens) {
        if (alien.alive && overlaps(bullet, alien)) {
          alien.alive = false;
          game.playerBullets.splice(bi, 1);
          game.score += alien.type === "top" ? 30 : alien.type === "middle" ? 20 : 10;
          break;
        }
      }
    }
  }

  for (let bi = game.alienBullets.length - 1; bi >= 0; bi -= 1) {
    const bullet = game.alienBullets[bi];
    if (hitShield(bullet)) { game.alienBullets.splice(bi, 1); continue; }
    if (overlaps(bullet, game.player)) {
      game.alienBullets.splice(bi, 1);
      if (game.invulnerability <= 0) loseLife();
      if (game.state === "gameover") return;
    }
  }

  for (const alien of alive) {
    if (alien.y + alien.height >= game.player.y) {
      game.lives = 0;
      loseLife();
      return;
    }
  }
  updateInterface();
}

function drawAlien(alien) {
  context.fillStyle = alien.type === "top" ? "#da6042" : alien.type === "middle" ? "#536b43" : "#253626";
  const x = alien.x;
  const y = alien.y;
  context.fillRect(x + 7, y, 20, 5);
  context.fillRect(x + 3, y + 5, 28, 10);
  context.fillRect(x, y + 10, 34, 8);
  context.fillRect(x + 5, y + 18, 8, 6);
  context.fillRect(x + 21, y + 18, 8, 6);
  context.fillStyle = "#bacd92";
  context.fillRect(x + 9, y + 8, 4, 4);
  context.fillRect(x + 21, y + 8, 4, 4);
}

function draw() {
  context.clearRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
  context.fillStyle = "#bacd92";
  context.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
  context.strokeStyle = "rgba(37,54,38,.08)";
  context.lineWidth = 1;
  for (let x = 32; x < WORLD_WIDTH; x += 32) {
    context.beginPath(); context.moveTo(x, 0); context.lineTo(x, WORLD_HEIGHT); context.stroke();
  }

  for (const alien of game.aliens) if (alien.alive) drawAlien(alien);
  for (const shield of game.shields) {
    context.fillStyle = shield.health === 3 ? "#536b43" : shield.health === 2 ? "#657d4d" : "#78915b";
    context.fillRect(shield.x, shield.y, shield.width, shield.height);
  }

  const shipColor = game.invulnerability > 0 && Math.floor(game.invulnerability * 8) % 2
    ? "#408f82"
    : "#253626";
  const drawPlayerShip = (x, y, width, height) => {
    context.fillStyle = shipColor;
    context.beginPath();
    context.moveTo(x + width / 2 - width * 0.17, y);
    context.lineTo(x + width / 2 + width * 0.17, y);
    context.lineTo(x + width - width * 0.08, y + height);
    context.lineTo(x + width * 0.08, y + height);
    context.closePath();
    context.fill();
  };
  drawPlayerShip(game.player.x, game.player.y, game.player.width, game.player.height);
  if (game.wingmen) {
    const center = game.player.x + game.player.width / 2;
    drawPlayerShip(center - 44 - 14, game.player.y + 4, 28, 18);
    drawPlayerShip(center + 44 - 14, game.player.y + 4, 28, 18);
  }
  if (game.invulnerability > 0) {
    context.strokeStyle = "#408f82";
    context.lineWidth = 3;
    context.beginPath();
    context.ellipse(
      game.player.x + game.player.width / 2,
      game.player.y + game.player.height / 2,
      game.player.width / 2 + 9,
      game.player.height / 2 + 8,
      0,
      0,
      Math.PI * 2
    );
    context.stroke();
  }

  context.fillStyle = "#fff1bd";
  for (const bullet of game.playerBullets) context.fillRect(bullet.x, bullet.y, bullet.width, bullet.height);
  context.fillStyle = "#da6042";
  for (const bullet of game.alienBullets) context.fillRect(bullet.x, bullet.y, bullet.width, bullet.height);
  const powerUpColors = { life: "#da6042", wingmen: "#536da8", shield: "#408f82" };
  const powerUpLabels = { life: "+1", wingmen: "+2", shield: "20" };
  for (const powerUp of game.powerUps) {
    context.fillStyle = powerUpColors[powerUp.type];
    context.fillRect(powerUp.x, powerUp.y, powerUp.width, powerUp.height);
    context.fillStyle = "#fffaf1";
    context.font = "bold 11px monospace";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(powerUpLabels[powerUp.type], powerUp.x + powerUp.width / 2, powerUp.y + powerUp.height / 2);
  }

  if (game.ufo) {
    context.fillStyle = "#da6042";
    context.fillRect(game.ufo.x + 8, game.ufo.y, 42, 8);
    context.fillRect(game.ufo.x, game.ufo.y + 8, 58, 12);
    context.fillStyle = "#bacd92";
    context.fillRect(game.ufo.x + 22, game.ufo.y + 11, 14, 5);
  }

  context.fillStyle = "#253626";
  context.fillRect(0, WORLD_HEIGHT - 12, WORLD_WIDTH, 3);
}

function frame(time) {
  const delta = previousTime ? (time - previousTime) / 1000 : 0;
  previousTime = time;
  update(delta);
  draw();
  requestAnimationFrame(frame);
}

function updateDirection() {
  inputDirection = keys.has("ArrowRight") || keys.has("KeyD") ? 1
    : keys.has("ArrowLeft") || keys.has("KeyA") ? -1 : 0;
}

window.addEventListener("keydown", (event) => {
  if (["ArrowLeft", "ArrowRight", "Space", "KeyA", "KeyD"].includes(event.code)) event.preventDefault();
  keys.add(event.code);
  updateDirection();
  if (event.code === "Space" && !event.repeat) {
    beginFiring("keyboard");
  }
  if (event.code === "KeyP" && !event.repeat) pauseGame();
});
window.addEventListener("keyup", (event) => {
  keys.delete(event.code);
  if (event.code === "Space") fireInputs.delete("keyboard");
  updateDirection();
});
window.addEventListener("blur", () => {
  keys.clear();
  fireInputs.clear();
  inputDirection = 0;
  if (game.state === "playing") pauseGame();
});

for (const button of document.querySelectorAll("[data-direction]")) {
  const direction = Number(button.dataset.direction);
  const down = (event) => { event.preventDefault(); inputDirection = direction; button.setPointerCapture?.(event.pointerId); };
  const up = () => { inputDirection = 0; };
  button.addEventListener("pointerdown", down);
  button.addEventListener("pointerup", up);
  button.addEventListener("pointercancel", up);
  button.addEventListener("lostpointercapture", up);
}

fireButton.addEventListener("pointerdown", (event) => {
  event.preventDefault();
  fireButton.setPointerCapture(event.pointerId);
  beginFiring("button");
});
const stopButtonFiring = () => fireInputs.delete("button");
fireButton.addEventListener("pointerup", stopButtonFiring);
fireButton.addEventListener("pointercancel", stopButtonFiring);
fireButton.addEventListener("lostpointercapture", stopButtonFiring);
startButton.addEventListener("click", () => startGame());
canvas.addEventListener("pointermove", (event) => {
  if (game.state !== "playing") return;
  const rect = canvas.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * WORLD_WIDTH;
  const margin = game.wingmen ? 34 : 30;
  game.player.x = Math.max(
  margin,
  Math.min(WORLD_WIDTH - margin - game.player.width, x - game.player.width / 2)
  );
});
canvas.addEventListener("pointerdown", () => {
  if (game.state === "ready" || game.state === "paused") startGame();
  else fire();
});

scoreSubmitForm.addEventListener("submit", submitScore);
cancelScoreSubmitButton.addEventListener("click", () => scoreSubmitDialog.close());
mainMenuButton.addEventListener("click", () => { scoreSubmitDialog.close(); window.location.assign("/"); });
retryGameButton.addEventListener("click", () => { scoreSubmitDialog.close(); newGame(); startGame(); });
viewHighScoresButton.addEventListener("click", () => { highScoresDialog.showModal(); void loadHighScores(true); });
closeHighScoresButton.addEventListener("click", () => highScoresDialog.close());
loadMoreScoresButton.addEventListener("click", () => loadHighScores());

newGame();
void loadTopScore();
overlay.hidden = false;
overlayTitle.textContent = "READY?";
overlayMessage.textContent = "TEKAN SPASI UNTUK MULAI";
requestAnimationFrame(frame);
