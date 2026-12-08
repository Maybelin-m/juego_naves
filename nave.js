const { init, GameLoop, Sprite, initKeys, keyPressed } = kontra;
const { canvas, context } = init('gameCanvas');
initKeys();

const W = canvas.width;
const H = canvas.height;
const SIZE = 40;      // tamaño de los enemigos
const SHIP_W = 48;    // tamaño de la nave
const MAX_LEVEL = 2;
const SHIP_SPEED = 5;
const LINE_Y = H - 20; // línea límite: borde inferior de la nave
const hudElement = document.getElementById('hud');

// ---------- Sprites SVG generados por código ----------
// Convierte un texto SVG en una imagen que el canvas puede dibujar
function svgToImage(svg) {
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.src = url;
  });
}

// Nave del jugador (48x48)
function shipSVG() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">
    <ellipse cx="24" cy="43" rx="4" ry="5" fill="#ff9800"/>
    <ellipse cx="24" cy="42" rx="2" ry="3" fill="#ffeb3b"/>
    <path d="M24,4 L31,18 L46,33 L46,42 L31,36 L24,40 L17,36 L2,42 L2,33 L17,18 Z" fill="#1e88e5"/>
    <path d="M24,2 L31,30 L24,39 L17,30 Z" fill="#e3f2fd"/>
    <ellipse cx="24" cy="19" rx="3.5" ry="7" fill="#00bcd4"/>
    <circle cx="5" cy="37" r="2" fill="#ff5252"/>
    <circle cx="43" cy="37" r="2" fill="#ff5252"/>
  </svg>`;
}

// Enemigo de 1 vida: platillo verde (40x40)
function saucerSVG() {
  // Las luces se generan con un arreglo y map()
  const lights = [8, 20, 32]
    .map(x => `<circle cx="${x}" cy="${x === 20 ? 27 : 25}" r="2" fill="#ffeb3b"/>`)
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40">
    <path d="M11,21 A9,9 0 0,1 29,21 Z" fill="#c6ff7a"/>
    <ellipse cx="20" cy="25" rx="18" ry="8" fill="#43a047"/>
    <ellipse cx="20" cy="29" rx="10" ry="4" fill="#2e7d32"/>
    ${lights}
  </svg>`;
}

// Enemigo de 2 vidas: bicho morado (40x40)
function crabSVG() {
  // Patas y antenas: cada una es [x1, y1, x2, y2]
  const limbs = [
    [14, 10, 10, 3], [26, 10, 30, 3],     // antenas
    [9, 28, 4, 36], [31, 28, 36, 36],     // patas laterales
    [15, 32, 13, 38], [25, 32, 27, 38]    // patas de abajo
  ].map(([x1, y1, x2, y2]) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`).join('');
  // Los dos ojos se generan con una función que recibe la posición x
  const eye = x => `<circle cx="${x}" cy="18" r="4" fill="#fff"/><circle cx="${x}" cy="19" r="2" fill="#111"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40">
    <g stroke="#6a1b9a" stroke-width="2" stroke-linecap="round">${limbs}</g>
    <circle cx="5" cy="19" r="4" fill="#ce93d8"/><circle cx="35" cy="19" r="4" fill="#ce93d8"/>
    <ellipse cx="20" cy="21" rx="13" ry="11" fill="#ab47bc"/>
    ${eye(14)}${eye(26)}
    <path d="M14,26 Q20,30 26,26" stroke="#4a148c" stroke-width="2" fill="none"/>
  </svg>`;
}

// Enemigo de 3 vidas: jefe rojo (40x40)
function bossSVG() {
  // Dientes en zigzag: se calculan con un ciclo for
  let teeth = 'M12,28';
  for (let i = 1; i <= 4; i++) {
    teeth += ` L${12 + i * 4},${i % 2 ? 32 : 28}`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40">
    <path d="M8,10 L4,1 L14,6 Z M32,10 L36,1 L26,6 Z" fill="#7f0000"/>
    <path d="M20,38 L5,28 L2,13 L12,4 L28,4 L38,13 L35,28 Z" fill="#e53935" stroke="#7f0000" stroke-width="1.5"/>
    <path d="M7,14 L17,18 L8,21 Z" fill="#ffeb3b"/>
    <path d="M33,14 L23,18 L32,21 Z" fill="#ffeb3b"/>
    <circle cx="11" cy="18" r="1.5" fill="#111"/><circle cx="29" cy="18" r="1.5" fill="#111"/>
    <path d="${teeth}" stroke="#fff" stroke-width="2" fill="none" stroke-linejoin="round"/>
  </svg>`;
}

// ---------- Estado ----------
let score, lives, level, state; // 'PLAYING' | 'CLEARED' | 'WIN' | 'GAMEOVER'
let ship, enemies, shots, enemyShots;
let toSpawn, spawnTimer, cooldown, invuln, timer;
let enemyImgs; // índice = vida (1, 2 o 3)

function updateHUD() {
  hudElement.textContent = `PUNTOS: ${score} | VIDAS: ${lives} | NIVEL: ${level}`;
}

function hit(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x &&
         a.y < b.y + b.height && a.y + a.height > b.y;
}

function startLevel() {
  enemies = [];
  shots = [];
  enemyShots = [];
  toSpawn = level === 1 ? 10 : 16;
  spawnTimer = 0;
  state = 'PLAYING';
  updateHUD();
}

function newGame() {
  score = 0;
  lives = 3;
  level = 1;
  cooldown = 0;
  invuln = 0;
  ship.x = W / 2 - SHIP_W / 2;
  startLevel();
}

function spawnEnemy() {
  // Más niveles = más probabilidad de enemigos resistentes (vida 2 o 3)
  // Nivel 1: enemigos de 1 o 2 vidas. Nivel 2: aparecen también los de 3.
  const r = Math.random();
  const hp = level === 1 ? (r < 0.7 ? 1 : 2) : (r < 0.4 ? 1 : r < 0.75 ? 2 : 3);
  const baseX = 50 + Math.random() * (W - 100 - SIZE);
  enemies.push(Sprite({
    x: baseX, baseX, y: -SIZE,
    image: enemyImgs[hp],
    hp, flash: 0, t: Math.random() * 6,
    speed: 0.8 + level * 0.2,
    update() {
      this.t += 0.04;
      this.y += this.speed;
      this.x = this.baseX + Math.sin(this.t) * 40;
      if (this.flash > 0) this.flash--;
      this.opacity = this.flash > 0 ? 0.35 : 1;
    }
  }));
}

function bullet(x, y, dy, color) {
  return Sprite({ x: x - 2, y, width: 4, height: 14, color, dy });
}

function hurtShip() {
  lives--;
  invuln = 90; // 1.5 s de invulnerabilidad
  updateHUD();
  if (lives <= 0) state = 'GAMEOVER';
}

function drawOverlay(title, subtitle, color) {
  context.fillStyle = 'rgba(0,0,0,0.75)';
  context.fillRect(0, 0, W, H);
  context.textAlign = 'center';
  context.fillStyle = color;
  context.font = 'bold 34px "Courier New", monospace';
  context.fillText(title, W / 2, H / 2 - 15);
  context.fillStyle = '#fff';
  context.font = '18px "Courier New", monospace';
  context.fillText(subtitle, W / 2, H / 2 + 25);
}

// ---------- Inicio ----------
Promise.all([shipSVG(), saucerSVG(), crabSVG(), bossSVG()].map(svgToImage)).then(([shipImg, e1, e2, e3]) => {
  enemyImgs = [null, e1, e2, e3];
  ship = Sprite({ x: W / 2 - 24, y: H - 48 - 20, image: shipImg });
  newGame();

  GameLoop({
    update() {
      if (state === 'CLEARED') {
        if (--timer <= 0) { level++; startLevel(); }
        return;
      }
      if (state !== 'PLAYING') {
        if (keyPressed('enter')) newGame();
        return;
      }

      // Nave
      if (keyPressed('arrowleft')) ship.x -= SHIP_SPEED;
      if (keyPressed('arrowright')) ship.x += SHIP_SPEED;
      ship.x = Math.max(0, Math.min(W - SHIP_W, ship.x));
      if (cooldown > 0) cooldown--;
      if (invuln > 0) invuln--;
      if (keyPressed('space') && cooldown === 0) {
        shots.push(bullet(ship.x + SHIP_W / 2, ship.y, -8, '#ffeb3b'));
        cooldown = 14;
      }

      // Aparición de enemigos
      spawnTimer++;
      if (toSpawn > 0 && spawnTimer >= Math.max(25, 70 - level * 8)) {
        spawnEnemy();
        toSpawn--;
        spawnTimer = 0;
      }

      // Movimiento
      shots.forEach(s => s.update());
      enemyShots.forEach(s => s.update());
      enemies.forEach(e => {
        e.update();
        if (e.y > 0 && Math.random() < 0.003 + level * 0.0015) {
          enemyShots.push(bullet(e.x + SIZE / 2, e.y + SIZE, 4 + level * 0.4, '#ff5252'));
        }
      });

      // Disparo del jugador vs enemigos
      for (const s of shots) {
        for (const e of enemies) {
          if (e.hp > 0 && s.y > -20 && hit(s, e)) {
            e.hp--;
            s.dead = true;
            if (e.hp <= 0) { e.dead = true; score += 10 * level; }
            else e.flash = 8;
            break;
          }
        }
      }
      updateHUD();

      // Enemigos y disparos enemigos vs nave
      if (invuln === 0) {
        if (enemyShots.some(s => hit(s, ship))) {
          enemyShots = enemyShots.filter(s => !hit(s, ship));
          hurtShip();
        } else {
          const crash = enemies.find(e => hit(e, ship));
          if (crash) { crash.dead = true; hurtShip(); }
        }
      }

      // Enemigos que cruzan la línea límite: se eliminan y cuestan una vida
      enemies.forEach(e => {
        if (!e.dead && e.y + SIZE >= LINE_Y) {
          e.dead = true;
          if (state === 'PLAYING') hurtShip();
        }
      });

      // Limpieza
      shots = shots.filter(s => !s.dead && s.y > -20);
      enemyShots = enemyShots.filter(s => s.y < H + 20);
      enemies = enemies.filter(e => !e.dead);

      // ¿Nivel terminado?
      if (state === 'PLAYING' && toSpawn === 0 && enemies.length === 0) {
        if (level >= MAX_LEVEL) state = 'WIN';
        else { state = 'CLEARED'; timer = 120; }
      }
    },
    render() {
      // Línea límite punteada
      context.strokeStyle = 'rgba(255, 82, 82, 0.6)';
      context.lineWidth = 2;
      context.setLineDash([8, 6]);
      context.beginPath();
      context.moveTo(0, LINE_Y);
      context.lineTo(W, LINE_Y);
      context.stroke();
      context.setLineDash([]);

      shots.forEach(s => s.render());
      enemyShots.forEach(s => s.render());
      enemies.forEach(e => e.render());
      if (state !== 'GAMEOVER' && !(invuln > 0 && invuln % 10 < 5)) ship.render();

      if (state === 'CLEARED') drawOverlay(`NIVEL ${level} COMPLETADO`, `Prepárate para el nivel ${level + 1}`, '#4fc3f7');
      else if (state === 'WIN') drawOverlay('¡VICTORIA!', `Puntos finales: ${score} - Pulsa ENTER`, '#4caf50');
      else if (state === 'GAMEOVER') drawOverlay('GAME OVER', `Puntos finales: ${score} - Pulsa ENTER`, '#f44336');
    }
  }).start();
});
