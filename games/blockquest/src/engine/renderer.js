import { WIDTH, HEIGHT, TILE, COLS, ROWS, tileAt, obstacles, portal, FORGE_SITE, isForgeOpen, isTrailOpen, currentArea, setArea, activeObstacles } from '../world/island.js';
import { FOREST_SIGN, TENT, TRAIL, WORLD_COLS, DUNGEON_COL, DUNGEON_X } from '../world/forest.js';
import { activeLights, heldWeapon, syncTrail, shrouded, drillQuestion, drillActive, runeProgress } from './game.js';
import { ITEMS, BELT_SIZE, itemColor, DOOR } from './backpack.js';
import { PHASE_STATS, PHASE_LABEL } from './forest.js';
import { colorOf, STING_RANGE } from './artifact.js';
import { attackPose } from './attack.js';

// Сдвиг камеры по горизонтали: в уроке 06 мир шире экрана. Всё, что рисуется «в мире», сдвинуто на viewX.
let viewX = 0;
const hash = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
const rect = (ctx, color, x, y, w, h) => { ctx.fillStyle = color; ctx.fillRect(Math.round(x), Math.round(y), w, h); };
function shadow(ctx, x, y, w, h = 8) {
  ctx.fillStyle = '#122e3048'; ctx.beginPath(); ctx.ellipse(x, y + 3, w, h, 0, 0, Math.PI * 2); ctx.fill();
}

function tree(ctx, o) {
  const { x, y } = o;
  const pine = hash(x, y) > 0.48;
  shadow(ctx, x + 3, y, 23);
  rect(ctx, '#523f36', x - 5, y - 27, 10, 30);
  rect(ctx, '#8d6e48', x - 4, y - 24, 3, 25);
  if (pine) {
    for (let i = 0; i < 3; i++) {
      const w = 48 - i * 12; const top = y - 29 - i * 17;
      rect(ctx, '#214c41', x - w / 2, top, w, 18);
      rect(ctx, '#28634a', x - w / 2 + 4, top - 6, w - 8, 20);
      rect(ctx, '#3a8056', x - w / 2 + 8, top - 8, w - 16, 8);
      rect(ctx, '#52935d', x - w / 2 + 8, top - 8, 6, 5);
    }
  } else {
    rect(ctx, '#1e4e3c', x - 24, y - 48, 48, 26);
    rect(ctx, '#2c6847', x - 29, y - 60, 54, 25);
    rect(ctx, '#33794b', x - 23, y - 73, 45, 34);
    rect(ctx, '#478c51', x - 17, y - 78, 32, 17);
    rect(ctx, '#62a461', x - 15, y - 75, 15, 6);
    rect(ctx, '#539457', x - 24, y - 59, 14, 8);
    rect(ctx, '#3f8250', x + 9, y - 52, 12, 12);
    rect(ctx, '#94b973', x - 12, y - 74, 5, 3);
  }
}

function rock(ctx, o) {
  const { x, y } = o;
  shadow(ctx, x, y + 1, 17, 5);
  rect(ctx, '#485b5e', x - 16, y - 12, 32, 13);
  rect(ctx, '#748584', x - 13, y - 22, 23, 19);
  rect(ctx, '#9aa6a0', x - 9, y - 25, 16, 8);
  rect(ctx, '#586b6b', x + 4, y - 16, 10, 13);
  rect(ctx, '#acb6a8', x - 9, y - 23, 9, 3);
  rect(ctx, '#91ad65', x - 13, y - 5, 9, 4);
}

export function drawCrystal(ctx, x, y, time, id = 0, small = false) {
  const bob = Math.sin(time * 3 + id) * 3;
  const cy = y - 15 + bob;
  shadow(ctx, x, y + 1, 9, 3);
  const gradient = ctx.createRadialGradient(x, cy, 0, x, cy, 25);
  gradient.addColorStop(0, '#6effd432'); gradient.addColorStop(1, '#6effd400');
  ctx.fillStyle = gradient; ctx.fillRect(x - 25, cy - 25, 50, 50);
  ctx.beginPath(); ctx.moveTo(x, cy - 12); ctx.lineTo(x + 8, cy - 3); ctx.lineTo(x + 6, cy + 7);
  ctx.lineTo(x, cy + 13); ctx.lineTo(x - 7, cy + 5); ctx.lineTo(x - 8, cy - 3); ctx.closePath();
  ctx.fillStyle = '#367a7a'; ctx.fill();
  ctx.beginPath(); ctx.moveTo(x, cy - 10); ctx.lineTo(x + 6, cy - 2); ctx.lineTo(x, cy + 10); ctx.closePath();
  ctx.fillStyle = '#66e7cf'; ctx.fill();
  ctx.beginPath(); ctx.moveTo(x, cy - 10); ctx.lineTo(x - 6, cy - 2); ctx.lineTo(x, cy + 10); ctx.closePath();
  ctx.fillStyle = '#bcffe3'; ctx.fill();
  rect(ctx, '#f1fff2', x - 2, cy - 8, 2, 6);
  if (!small && Math.sin(time * 2 + id * 2) > 0.8) {
    rect(ctx, '#edffda', x + 13, cy - 14, 2, 6); rect(ctx, '#edffda', x + 11, cy - 12, 6, 2);
  }
}

// Оружие в руке: меч поднят вперёд, топор и молот лежат на плече. Удар — замах назад, быстрый взмах вперёд, возврат.
const WEAPON_REST = { sword: 0.45, axe: -0.75, hammer: -0.8 };
function swingAngle(weapon, s) {
  const rest = WEAPON_REST[weapon];
  if (s <= 0) return rest;
  if (s < 0.22) return rest + (-1.15 - rest) * (s / 0.22);
  if (s < 0.55) return -1.15 + 3.2 * ((s - 0.22) / 0.33);
  return 2.05 + (rest - 2.05) * ((s - 0.55) / 0.45);
}
function drawWeapon(ctx, p, weapon, swing, time) {
  const reach = swing > 0 ? Math.sin(Math.min(1, Math.max(0, (swing - 0.22) / 0.33)) * Math.PI) * 7 : 0;
  const bob = p.moving && swing === 0 ? Math.sin(time * 17) * 0.06 : 0;
  ctx.save();
  ctx.translate(Math.round(p.x) + p.facing * (11 + reach), Math.round(p.y) - 16);
  ctx.scale(p.facing, 1); ctx.rotate(swingAngle(weapon, swing) + bob);
  rect(ctx, '#3b2a20', -2, -1, 5, 9); rect(ctx, '#8a6a3a', -1, 0, 3, 7);
  if (weapon === 'sword') {
    rect(ctx, '#2b3340', -7, -4, 14, 4); rect(ctx, '#c9a35c', -6, -3, 12, 2);
    rect(ctx, '#2b3340', -2, -25, 5, 22); rect(ctx, '#dfe6ee', -1, -24, 3, 20); rect(ctx, '#ffffff', 0, -23, 1, 16);
  } else if (weapon === 'axe') {
    rect(ctx, '#3b2a20', -2, -23, 5, 24); rect(ctx, '#8a6a3a', -1, -22, 3, 22);
    rect(ctx, '#2b3340', 0, -24, 13, 14); rect(ctx, '#c7ced6', 1, -23, 11, 12); rect(ctx, '#f0f4f7', 9, -22, 2, 10); rect(ctx, '#9aa4ad', 1, -16, 11, 2);
  } else {
    rect(ctx, '#3b2a20', -2, -25, 5, 27); rect(ctx, '#8a6a3a', -1, -24, 3, 25);
    rect(ctx, '#2b3340', -10, -31, 20, 13); rect(ctx, '#9fb1c4', -9, -30, 18, 11); rect(ctx, '#7d8d9e', -9, -22, 18, 3); rect(ctx, '#d8f1ff', -7, -29, 5, 3);
  }
  ctx.restore();
}

function drawPlayer(ctx, p, time, dash, weapon = null, swing = 0) {
  const x = Math.round(p.x), y = Math.round(p.y);
  const step = p.moving ? Math.sin(time * 17) * 2 : 0;
  shadow(ctx, x, y, 12, 4);
  ctx.strokeStyle = '#e1f4a4'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.ellipse(x, y + 1, 14, 6, 0, 0, Math.PI * 2); ctx.stroke();
  if (p.invincible > 0 && Math.floor(time * 15) % 2 === 0) ctx.globalAlpha = 0.45;
  if (dash > 0) {
    rect(ctx, '#d1ffac55', x - p.facing * 21 - 8, y - 22, 16, 20);
    rect(ctx, '#d1ffac33', x - p.facing * 35 - 8, y - 20, 16, 16);
  }
  // Шарф, ботинки, рюкзак и шляпа — авторский спрайт исследователя.
  rect(ctx, '#d56950', x - 11 - p.facing * 3, y - 26, 14, 19);
  rect(ctx, '#293b39', x - 7, y - 8 + step, 6, 10);
  rect(ctx, '#293b39', x + 2, y - 8 - step, 6, 10);
  rect(ctx, '#d9c48a', x - 9, y - 22, 19, 15);
  rect(ctx, '#738568', x - 9, y - 9, 19, 4);
  rect(ctx, '#ffe2af', x - 11, y - 21 - step, 4, 9);
  rect(ctx, '#ffe2af', x + 8, y - 21 + step, 4, 9);
  rect(ctx, '#593e35', x - 8, y - 35, 17, 14);
  rect(ctx, '#efc997', x - 6, y - 33, 14, 12);
  rect(ctx, '#263e37', x + (p.facing > 0 ? 3 : -4), y - 29, 3, 3);
  rect(ctx, '#b4c088', x - 10, y - 39, 21, 9);
  rect(ctx, '#e5daa6', x - 7, y - 42, 15, 7);
  rect(ctx, '#667954', x - 14, y - 33, 29, 4);
  rect(ctx, '#ed9670', x - 6, y - 23, 13, 4);
  if (weapon) drawWeapon(ctx, p, weapon, swing, time);
  ctx.globalAlpha = 1;
  if (p.shield) {
    const glow = 0.7 + Math.sin(time * 3) * 0.15;
    ctx.save();
    ctx.fillStyle = '#70d8ff20'; ctx.strokeStyle = `rgba(138,226,255,${glow})`; ctx.lineWidth = 2;
    ctx.shadowColor = '#6fd8ff'; ctx.shadowBlur = 12;
    ctx.beginPath(); ctx.ellipse(x, y - 20, 26, 31, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.shadowBlur = 0; ctx.strokeStyle = '#d7f8ff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x - 17, y - 27); ctx.lineTo(x - 14, y - 37); ctx.lineTo(x - 8, y - 42); ctx.stroke();
    ctx.restore();
  }
}

// Слизень плюхнулся о героя: короткое сплющивание вместо прыжка за кадр.
function squashed(ctx, m, draw) {
  const k = (m.squash ?? 0) / 0.3;
  if (k <= 0) return draw();
  ctx.save(); ctx.translate(m.x, m.y); ctx.scale(1 + k * 0.3, 1 - k * 0.25); ctx.translate(-m.x, -m.y); draw(); ctx.restore();
}
function slime(ctx, m, time) {
  const { x, y } = m;
  const bounce = Math.sin(time * 5 + m.phase) * 2;
  shadow(ctx, x, y + 2, 14, 5);
  const dark = m.stun ? '#61727c' : '#675597';
  const light = m.stun ? '#9aadb2' : '#a18ac9';
  rect(ctx, dark, x - 14, y - 14 - bounce, 28, 15 + Math.round(bounce));
  rect(ctx, light, x - 11, y - 22 - bounce, 22, 17);
  rect(ctx, m.stun ? '#c1d0ca' : '#c5ade6', x - 7, y - 25 - bounce, 14, 8);
  rect(ctx, '#f2ead9', x - 8, y - 14 - bounce, 5, 5);
  rect(ctx, '#f2ead9', x + 4, y - 14 - bounce, 5, 5);
  rect(ctx, '#382e4d', x - 6, y - 13 - bounce, 2, 3);
  rect(ctx, '#382e4d', x + 5, y - 13 - bounce, 2, 3);
  if (m.chasing && !m.stun) {
    rect(ctx, '#ffc396', x - 1, y - 41, 3, 7); rect(ctx, '#ffc396', x - 1, y - 32, 3, 3);
  }
  if (m.stun) {
    const sx = x + Math.cos(time * 5) * 14;
    rect(ctx, '#f6e2a3', sx - 2, y - 35, 5, 3);
    rect(ctx, '#f6e2a3', x - (sx - x) - 2, y - 32, 5, 3);
  }
}

function beetle(ctx, m, time) {
  const { x, y } = m;
  const bounce = Math.sin(time * 8 + m.phase) * 1.5;
  shadow(ctx, x, y + 2, 16, 5);
  const shell = m.stun ? '#778b83' : '#a34f3d';
  const shine = m.stun ? '#b8c7b2' : '#e68b53';
  // A wide shell and small legs make the faster enemy easy to recognize.
  rect(ctx, '#342e36', x - 15, y - 8 + bounce, 5, 4);
  rect(ctx, '#342e36', x + 10, y - 8 + bounce, 5, 4);
  rect(ctx, '#342e36', x - 13, y - 2 + bounce, 5, 4);
  rect(ctx, '#342e36', x + 8, y - 2 + bounce, 5, 4);
  rect(ctx, shell, x - 12, y - 17 - bounce, 24, 16);
  rect(ctx, shine, x - 8, y - 20 - bounce, 16, 8);
  rect(ctx, '#583638', x - 2, y - 16 - bounce, 2, 14);
  rect(ctx, '#f3e6bd', x - 8, y - 16 - bounce, 4, 4);
  rect(ctx, '#f3e6bd', x + 4, y - 16 - bounce, 4, 4);
  rect(ctx, '#302c36', x - 7, y - 15 - bounce, 2, 3);
  rect(ctx, '#302c36', x + 5, y - 15 - bounce, 2, 3);
  rect(ctx, '#342e36', x - 7, y - 23 - bounce, 2, 6);
  rect(ctx, '#342e36', x + 5, y - 23 - bounce, 2, 6);
  if (m.chasing && !m.stun) {
    rect(ctx, '#ffc396', x - 1, y - 37, 3, 6);
    rect(ctx, '#ffc396', x - 1, y - 29, 3, 3);
  }
  if (m.stun) {
    rect(ctx, '#f6e2a3', x - 2, y - 33, 4, 3);
    rect(ctx, '#f6e2a3', x + 10, y - 29, 4, 3);
  }
}

// Цвет хранителя выбирает ученик: [камень, блик, тень].
const GUARDIAN_PALETTES = {
  stone: ['#55597a', '#7e83a8', '#363952'], red: ['#8a3f3f', '#c0605a', '#552626'], blue: ['#3d5f9a', '#6d8fd0', '#263c66'],
  green: ['#3f7a4f', '#6db07a', '#28503a'], gold: ['#9a7a2f', '#d4b15a', '#5e4a1c'], purple: ['#6a3f8a', '#9a6dc0', '#3f2656'],
};

// Хранитель — каменный страж с золотым кристаллом. Размер ученика масштабирует весь спрайт.
// Замах: подпрыгивает и поднимает кулаки над головой, кристалл разгорается; удар — плюхается и сплющивается.
function guardian(ctx, g, time) {
  const pose = attackPose(g);
  const hop = pose.phase === 'windup' ? pose.lift * 9 : 0, squash = pose.phase === 'strike' ? 1 : pose.rest;
  const bounce = (pose.phase ? 0 : Math.sin(time * 3 + g.phase) * 1.5) + hop;
  shadow(ctx, g.x, g.y + 2, 16 * g.size * (1 - hop / 30), 5 * g.size);
  ctx.save();
  ctx.translate(Math.round(g.x), Math.round(g.y)); ctx.scale(g.size * (1 + squash * 0.12), g.size * (1 - squash * 0.12));
  if (g.rage && !g.stun) {
    const aura = ctx.createRadialGradient(0, -22, 2, 0, -22, 40);
    aura.addColorStop(0, `rgba(255,90,70,${0.28 + Math.sin(time * 9) * 0.08})`); aura.addColorStop(1, 'rgba(255,90,70,0)');
    ctx.fillStyle = aura; ctx.fillRect(-40, -62, 80, 80);
  }
  const palette = GUARDIAN_PALETTES[g.color] || GUARDIAN_PALETTES.stone;
  const stone = g.stun ? '#6f7a7e' : g.rage ? '#7a4652' : palette[0], light = g.stun ? '#a3adae' : g.rage ? '#b0646c' : palette[1], dark = g.rage ? '#4a2a33' : palette[2];
  const sway = pose.phase ? 0 : Math.sin(time * 4) * 2, arm = -pose.lift * 16 + squash * 5;
  rect(ctx, dark, -10, -9, 8, 10); rect(ctx, dark, 3, -9, 8, 10);
  rect(ctx, stone, -14, -30 - bounce, 28, 22);
  rect(ctx, light, -12, -32 - bounce, 24, 6);
  rect(ctx, stone, -21, -28 - bounce + sway + arm, 7, 15); rect(ctx, stone, 14, -28 - bounce - sway + arm, 7, 15);
  rect(ctx, light, -21, -28 - bounce + sway + arm, 7, 3); rect(ctx, light, 14, -28 - bounce - sway + arm, 7, 3);
  rect(ctx, stone, -9, -44 - bounce, 18, 13);
  rect(ctx, light, -9, -46 - bounce, 18, 4);
  const charging = pose.phase === 'windup' && Math.floor(time * 14) % 2 === 0;
  const eyes = g.stun ? '#c9d2cd' : charging ? '#ffffff' : g.rage ? '#ff4a3d' : g.chasing ? '#ffa071' : '#ffe9a8';
  rect(ctx, eyes, -6, -39 - bounce, 4, 3); rect(ctx, eyes, 3, -39 - bounce, 4, 3);
  ctx.beginPath(); ctx.moveTo(0, -27 - bounce); ctx.lineTo(5, -21 - bounce); ctx.lineTo(0, -14 - bounce); ctx.lineTo(-5, -21 - bounce); ctx.closePath();
  ctx.fillStyle = g.stun ? '#d6d0b0' : pose.lift > 0.5 ? '#fff3b0' : '#ffd36e'; ctx.fill();
  rect(ctx, '#fff6cf', -1, -24 - bounce, 2, 4);
  if (g.flash > 0) { ctx.globalAlpha = g.flash * 3; rect(ctx, '#fff3d6', -21, -46 - bounce, 42, 47); ctx.globalAlpha = 1; }
  if (g.stun) { const sx = Math.cos(time * 5) * 12; rect(ctx, '#f6e2a3', sx - 2, -54, 5, 3); rect(ctx, '#f6e2a3', -sx - 2, -51, 5, 3); }
  ctx.restore();
}

// Имя и полоса здоровья рисуются поверх деревьев, чтобы ученик всегда видел результат своего кода.
function wrapWords(ctx, text, width) {
  const lines = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const last = lines.at(-1);
    if (last !== undefined && ctx.measureText(`${last} ${word}`).width <= width) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines.slice(0, 3);
}
// Фраза хранителя появляется в облачке, когда герой подходит к логову.
function speechBubble(ctx, g, top) {
  ctx.font = 'bold 11px monospace'; ctx.textAlign = 'center';
  const lines = wrapWords(ctx, g.says, 190);
  const width = Math.max(...lines.map(line => ctx.measureText(line).width)) + 16, height = lines.length * 13 + 9;
  const x = Math.min(WIDTH - width / 2 - 4, Math.max(width / 2 + 4, g.x)), bottom = top - 20;
  ctx.fillStyle = '#f7f1dcee'; ctx.fillRect(Math.round(x - width / 2), Math.round(bottom - height), Math.round(width), height);
  ctx.beginPath(); ctx.moveTo(g.x - 5, bottom); ctx.lineTo(g.x + 5, bottom); ctx.lineTo(g.x, bottom + 6); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#2b2620';
  lines.forEach((line, i) => ctx.fillText(line, x, bottom - height + 15 + i * 13));
}

function guardianLabel(ctx, g, player) {
  const top = g.y - 48 * g.size - 10;
  const width = 56, filled = g.maxHealth ? Math.round(width * g.health / g.maxHealth) : 0;
  rect(ctx, '#1b2228cc', g.x - width / 2 - 2, top - 2, width + 4, 8);
  rect(ctx, '#3d2b2b', g.x - width / 2, top, width, 4);
  rect(ctx, g.rage ? '#ff5a4a' : '#ffb86b', g.x - width / 2, top, filled, 4);
  ctx.font = 'bold 11px monospace'; ctx.textAlign = 'center';
  ctx.fillStyle = '#1b2228'; ctx.fillText(g.name, g.x + 1, top - 5);
  ctx.fillStyle = '#ffe9b8'; ctx.fillText(g.name, g.x, top - 6);
  if (g.says && Math.hypot(player.x - g.x, player.y - g.y) < 180) speechBubble(ctx, g, top);
}

function drawSecret(ctx, secret, time) {
  const { x } = secret, cy = secret.y - 18 + Math.sin(time * 3) * 3;
  shadow(ctx, x, secret.y + 1, 11, 4);
  const glow = ctx.createRadialGradient(x, cy, 0, x, cy, 34);
  glow.addColorStop(0, '#ffe08a55'); glow.addColorStop(1, '#ffe08a00');
  ctx.fillStyle = glow; ctx.fillRect(x - 34, cy - 34, 68, 68);
  ctx.beginPath(); ctx.moveTo(x, cy - 15); ctx.lineTo(x + 10, cy - 3); ctx.lineTo(x, cy + 15); ctx.lineTo(x - 10, cy - 3); ctx.closePath();
  ctx.fillStyle = '#c98a2c'; ctx.fill();
  ctx.beginPath(); ctx.moveTo(x, cy - 12); ctx.lineTo(x + 7, cy - 3); ctx.lineTo(x, cy + 12); ctx.closePath();
  ctx.fillStyle = '#ffd36e'; ctx.fill();
  rect(ctx, '#fff6cf', x - 3, cy - 8, 2, 7);
}

// Полоса здоровья появляется у раненого слизня или жука в уроке 02.
function monsterHealthBar(ctx, m) {
  if (!m.maxHealth || m.health >= m.maxHealth) return;
  rect(ctx, '#1b2228cc', m.x - 13, m.y - 34, 26, 5);
  rect(ctx, '#ff9b7a', m.x - 12, m.y - 33, Math.round(24 * m.health / m.maxHealth), 3);
}

function drawPortal(ctx, active, time) {
  const { x, y } = portal;
  shadow(ctx, x, y + 5, 32, 10);
  rect(ctx, '#657a71', x - 33, y - 2, 66, 8);
  rect(ctx, '#a4af90', x - 28, y - 5, 56, 5);
  if (active) {
    const g = ctx.createRadialGradient(x, y - 28, 1, x, y - 28, 65);
    g.addColorStop(0, '#a1ffcc66'); g.addColorStop(1, '#7dffcf00');
    ctx.fillStyle = g; ctx.fillRect(x - 65, y - 93, 130, 130);
    rect(ctx, '#7ce0b8aa', x - 17, y - 54, 34, 51);
    rect(ctx, '#b5ffd066', x - 13, y - 53, 26, 49);
    for (let i = 0; i < 5; i++) rect(ctx, '#e0ffd4', x - 12 + i * 6, y - 7 - ((time * 25 + i * 11) % 43), 2, 4);
  } else rect(ctx, '#23444766', x - 17, y - 54, 34, 51);
  for (const side of [-1, 1]) {
    rect(ctx, '#4e6661', x + side * 24 - 7, y - 54, 14, 51);
    rect(ctx, '#839282', x + side * 24 - 7, y - 54, 5, 48);
    for (let i = 0; i < 3; i++) rect(ctx, '#364f4c', x + side * 24 - 7, y - 44 + i * 15, 14, 2);
    rect(ctx, '#91ab75', x + side * 24 - 7, y - 54, 14, 4);
  }
  rect(ctx, '#74877b', x - 26, y - 63, 52, 13);
  rect(ctx, '#b0b998', x - 22, y - 66, 44, 6);
  rect(ctx, active ? '#b9ffc9' : '#86a298', x - 4, y - 62, 8, 8);
  ctx.fillStyle = active ? '#d5ffbd' : '#e1e3ba'; ctx.textAlign = 'center'; ctx.font = 'bold 9px monospace';
  ctx.fillText(active ? 'ПОРТАЛ ОТКРЫТ' : 'ЛАГЕРЬ', x, y + 27);
}

// Урок 03: кузница на северном берегу. Горн дышит, из трубы идёт дым, на стене — стойка с выкованным.
function drawHut(ctx, game, time) {
  const { x, y } = FORGE_SITE.hut, sad = game.smith.mood === 'sad';
  shadow(ctx, x, y + 2, 46, 7);
  const glow = ctx.createRadialGradient(x - 20, y + 4, 2, x - 20, y + 4, 60);
  const forging = game.forging?.started;
  const warmth = sad ? 0.1 + Math.abs(Math.sin(time * 18)) * 0.12 : forging ? 0.3 + Math.sin(time * 12) * 0.08 : 0.14 + Math.sin(time * 3) * 0.05;
  glow.addColorStop(0, `rgba(255,${sad ? 90 : 170},70,${warmth})`); glow.addColorStop(1, 'rgba(255,160,70,0)');
  ctx.fillStyle = glow; ctx.fillRect(x - 80, y - 56, 120, 70);
  rect(ctx, '#5a4030', x - 38, y - 52, 76, 52);
  for (let i = 0; i < 5; i++) rect(ctx, '#6d4d3a', x - 36, y - 48 + i * 10, 72, 2);
  rect(ctx, '#6d7474', x - 40, y - 10, 80, 10); rect(ctx, '#8a9494', x - 38, y - 9, 20, 3); rect(ctx, '#8a9494', x + 6, y - 6, 16, 3);
  const roof = [[92, -52], [78, -60], [62, -68], [44, -76], [24, -84]];
  for (const [w, top] of roof) { rect(ctx, '#8a3b2f', x - w / 2, y + top, w, 9); rect(ctx, '#a84c3b', x - w / 2 + 2, y + top, w - 4, 3); }
  rect(ctx, '#4f4a4a', x + 20, y - 96, 12, 28); rect(ctx, '#6a6464', x + 18, y - 98, 16, 4);
  for (let i = 0; i < 4; i++) {
    const t = (time * 0.45 + i * 0.29) % 1;
    ctx.globalAlpha = (1 - t) * 0.55;
    rect(ctx, sad ? '#3d3a3a' : '#d9d9d2', x + 23 + Math.sin(t * 7 + i) * 7 - t * 3, y - 104 - t * 40, 6 + t * 8, 5 + t * 5);
  }
  ctx.globalAlpha = 1;
  rect(ctx, '#2a1c14', x - 10, y - 32, 20, 32); rect(ctx, '#3a2a20', x - 8, y - 30, 16, 30); rect(ctx, '#c9a35c', x + 3, y - 16, 2, 3);
  // Окно горна: оранжевое дыхание, при ошибке в файле — красное мигание.
  rect(ctx, '#2a1c14', x - 32, y - 40, 20, 18);
  const fire = sad ? (Math.floor(time * 12) % 2 ? '#ff5a3a' : '#7a2a1a') : forging ? (Math.floor(time * 10) % 2 ? '#fff0b0' : '#ffb24a') : Math.sin(time * 3) > 0 ? '#ffa54a' : '#ff8c3a';
  rect(ctx, fire, x - 30, y - 38, 16, 14); rect(ctx, '#ffe08a', x - 27, y - 33 + Math.sin(time * 9) * 2, 5, 4);
  rect(ctx, '#2a1c14', x - 23, y - 38, 2, 14); rect(ctx, '#2a1c14', x - 30, y - 32, 16, 2);
  // Стойка на стене: каждый готовый рецепт вешает на неё предмет.
  rect(ctx, '#3f2d20', x + 12, y - 46, 26, 34); rect(ctx, '#5c4330', x + 14, y - 44, 22, 30);
  const r = game.rack;
  if (r.sword) { rect(ctx, '#dfe6ee', x + 16, y - 42, 2, 11); rect(ctx, '#c9a35c', x + 14, y - 32, 6, 2); }
  if (r.axe) { rect(ctx, '#8a6a3a', x + 23, y - 43, 2, 13); rect(ctx, '#c7ced6', x + 25, y - 43, 5, 6); }
  if (r.hammer) { rect(ctx, '#8a6a3a', x + 32, y - 42, 2, 12); rect(ctx, '#9fb1c4', x + 29, y - 44, 8, 5); }
  if (r.shield) { rect(ctx, '#c9a35c', x + 15, y - 27, 7, 9); rect(ctx, '#f0dcb2', x + 17, y - 25, 3, 5); }
  if (r.spark) { const s = Math.sin(time * 8) > 0 ? 1 : 0; rect(ctx, '#ffe08a', x + 25, y - 24 - s, 3, 3); rect(ctx, '#fff6cf', x + 23, y - 23, 7, 1); }
  if (r.lightning) { rect(ctx, '#9fe8ff', x + 33, y - 28, 2, 4); rect(ctx, '#9fe8ff', x + 31, y - 25, 4, 2); rect(ctx, '#9fe8ff', x + 32, y - 23, 2, 5); }
}
function drawAnvil(ctx, forging, time) {
  const { x, y } = FORGE_SITE.anvil;
  shadow(ctx, x, y + 1, 14, 4);
  rect(ctx, '#4a4f55', x - 9, y - 8, 18, 8); rect(ctx, '#3b4045', x - 12, y - 2, 24, 3);
  rect(ctx, '#6f7a84', x - 13, y - 18, 26, 10); rect(ctx, '#8a95a0', x - 21, y - 16, 10, 6); rect(ctx, '#aab4bd', x - 13, y - 18, 26, 2);
  if (!forging?.started) return;
  // Раскалённая заготовка на наковальне: белая в начале, остывает к закалке.
  const heat = Math.max(0, 1 - forging.time / forging.duration), flicker = Math.sin(time * 22) * 0.08;
  const glow = ctx.createRadialGradient(x, y - 20, 2, x, y - 20, 34);
  glow.addColorStop(0, `rgba(255,160,70,${0.35 * heat + flicker})`); glow.addColorStop(1, 'rgba(255,160,70,0)');
  ctx.fillStyle = glow; ctx.fillRect(x - 34, y - 54, 68, 68);
  const metal = heat > 0.66 ? '#fff0b0' : heat > 0.33 ? '#ff9a3a' : heat > 0.1 ? '#c0503a' : '#8d98a3';
  rect(ctx, '#3b2a20', x - 11, y - 23, 22, 7); rect(ctx, metal, x - 10, y - 22, 20, 5);
  if (heat > 0.33) rect(ctx, '#ffffff', x - 7, y - 21, 6, 1);
}
// Кузнец бьёт по наковальне: в покое изредка, после сохранения файла — сразу, со снопом искр.
function drawSmith(ctx, s, time) {
  const x = Math.round(s.x), y = Math.round(s.y);
  const bounce = s.mood === 'happy' ? Math.abs(Math.sin(time * 10)) * 3 : 0, shake = s.mood === 'sad' ? Math.sin(time * 14) * 2 : 0;
  shadow(ctx, x, y, 13, 4);
  rect(ctx, '#2d2a2a', x - 8, y - 8, 6, 8); rect(ctx, '#2d2a2a', x + 2, y - 8, 6, 8);
  rect(ctx, '#4a3d3d', x - 9, y - 16 - bounce, 18, 9);
  rect(ctx, '#8a4a3a', x - 11, y - 30 - bounce, 22, 16); rect(ctx, '#7a5c3a', x - 7, y - 26 - bounce, 14, 18); rect(ctx, '#8f6c45', x - 5, y - 22 - bounce, 10, 2);
  rect(ctx, '#efc997', x + 9, y - 28 - bounce, 4, 9);
  rect(ctx, '#efc997', x - 7 + shake, y - 42 - bounce, 14, 12); rect(ctx, '#3a3a3a', x - 8 + shake, y - 45 - bounce, 16, 5); rect(ctx, '#c9452f', x - 8 + shake, y - 41 - bounce, 16, 2);
  rect(ctx, '#6b4a35', x - 6 + shake, y - 33 - bounce, 12, 5); rect(ctx, '#263e37', x - 4 + shake, y - 38 - bounce, 2, 2); rect(ctx, '#263e37', x + 2 + shake, y - 38 - bounce, 2, 2);
  const idle = Math.max(0, Math.sin(time * 1.9)) ** 8;
  const swing = s.strike > 0 ? Math.sin((1 - s.strike / 0.45) * Math.PI) : idle;
  ctx.save(); ctx.translate(x - 9, y - 26 - bounce); ctx.rotate(-2.3 + swing * 1.9);
  rect(ctx, '#efc997', -2, -2, 5, 5); rect(ctx, '#8a6a3a', 0, -2, 24, 4); rect(ctx, '#9aa4ad', 20, -7, 9, 14); rect(ctx, '#c7ced6', 21, -6, 3, 12);
  ctx.restore();
}
// Манекен: качается от удара; над ним появляется ответ функции onHit и строки проверки заказов.
function drawDummy(ctx, d, time) {
  const x = Math.round(d.x), y = Math.round(d.y);
  shadow(ctx, x, y + 1, 11, 4);
  ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(time * 26) * d.wobble * 0.5);
  rect(ctx, '#6b4a35', -2, -18, 4, 18); rect(ctx, '#7d5a40', -8, -4, 16, 4);
  rect(ctx, '#cdb37a', -11, -42, 22, 26); rect(ctx, '#b89d64', -11, -42, 22, 3); rect(ctx, '#a88e5a', -9, -31, 18, 1); rect(ctx, '#a88e5a', -9, -22, 18, 1);
  rect(ctx, '#b34a3a', -6, -34, 12, 12); rect(ctx, '#f1e6c8', -3, -31, 6, 6); rect(ctx, '#b34a3a', -1, -29, 2, 2);
  rect(ctx, '#6b4a35', -16, -39, 32, 3);
  rect(ctx, '#d8c08a', -7, -56, 14, 14); rect(ctx, '#b89d64', -7, -56, 14, 3); rect(ctx, '#5a4a30', -4, -50, 2, 2); rect(ctx, '#5a4a30', 2, -50, 2, 2); rect(ctx, '#5a4a30', -2, -46, 4, 1);
  ctx.restore();
}
function drawBoard(ctx, game) {
  const { x, y } = FORGE_SITE.board, r = game.rack;
  shadow(ctx, x, y + 1, 14, 4);
  rect(ctx, '#6b4a35', x - 12, y - 28, 4, 28); rect(ctx, '#6b4a35', x + 8, y - 28, 4, 28);
  rect(ctx, '#8a6a46', x - 17, y - 38, 34, 24); rect(ctx, '#efe6c8', x - 14, y - 35, 28, 18);
  ctx.fillStyle = '#2b2620'; ctx.font = 'bold 8px monospace'; ctx.textAlign = 'center';
  ctx.fillText('ЗАКАЗЫ', x, y - 27); ctx.font = 'bold 9px monospace'; ctx.fillText(`${r.ordersDone ?? 0}/${r.ordersTotal ?? 4}`, x, y - 19);
}
function drawSign(ctx) {
  const { x, y } = FORGE_SITE.sign;
  shadow(ctx, x, y + 1, 8, 3);
  rect(ctx, '#6b4a35', x - 2, y - 24, 4, 24); rect(ctx, '#a07a4a', x - 24, y - 34, 48, 13); rect(ctx, '#c49a62', x - 22, y - 32, 44, 2);
  ctx.fillStyle = '#2b2620'; ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center'; ctx.fillText('КУЗНИЦА ↑', x, y - 24);
}
// Паук у ворот: тёмное тело с красной меткой, восемь лап, четыре горящих глаза.
// Перед рывком приседает и вспыхивает глазами; перед укусом встаёт на дыбы, поднимая передние лапы и раскрыв клыки.
function drawSpider(ctx, s, time) {
  const pose = attackPose(s), f = s.facing;
  const crouch = s.crouch > 0, rear = pose.phase === 'windup' ? pose.lift : 0, bite = pose.phase === 'strike' ? 1 - pose.k : 0;
  const x = Math.round(s.x), y = Math.round(s.y), moving = s.chasing || s.lunge > 0 || pose.phase === 'recover';
  shadow(ctx, x, y + 2, 17, 5);
  ctx.save(); ctx.translate(x + f * bite * 9, y);
  if (s.lunge > 0) ctx.scale(1.25, 0.9); else if (crouch) ctx.scale(1.18, 0.78);
  ctx.rotate(-f * rear * 0.22);
  ctx.strokeStyle = s.stun ? '#6b6378' : '#2e2438'; ctx.lineWidth = 2; ctx.lineCap = 'round';
  for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {
    const wiggle = Math.sin(time * (moving ? 14 : 3) + i * 1.3 + side) * (moving ? 3 : 1);
    const front = side === f && i < 2 ? rear : 0;
    ctx.beginPath(); ctx.moveTo(side * 7, -12 + i * 2);
    ctx.lineTo(side * (17 + i + front * 4), -22 + i * 5 + wiggle - front * 12); ctx.lineTo(side * (24 - i * 2 + front * 6), -1 + i * 2 + wiggle * 0.4 - front * 20); ctx.stroke();
  }
  const dark = s.stun ? '#5a5366' : '#2e2438', mid = s.stun ? '#7d7589' : '#3a2c48', light = s.stun ? '#9a92a6' : '#52407a';
  rect(ctx, dark, -13, -24, 26, 17); rect(ctx, mid, -11, -23, 22, 13); rect(ctx, light, -8, -22, 16, 5);
  rect(ctx, '#c9452f', -3, -20, 6, 9); rect(ctx, '#ff6b5a', -1, -19, 2, 3);
  rect(ctx, dark, f * 2 - 7, -11, 14, 10); rect(ctx, mid, f * 2 - 5, -10, 10, 4);
  const angry = (crouch || rear > 0) && Math.floor(time * 16) % 2 === 0;
  const eye = s.stun ? '#c9d2cd' : angry ? '#ffd0c8' : '#ff4a3d';
  rect(ctx, eye, f * 6 - 1, -9, 2, 2); rect(ctx, eye, f * 3 - 1, -9, 2, 2); rect(ctx, eye, f * 6 - 1, -6, 2, 2); rect(ctx, eye, f * 3 - 1, -6, 2, 2);
  // Клыки: раскрыты на дыбах, сомкнуты в укусе.
  const open = Math.round(rear * 3);
  rect(ctx, '#e9e2f0', f * 7 - 1 + f * open, -2, 2, 3 + open); rect(ctx, '#e9e2f0', f * 3 - 1 - f * open, -2, 2, 3 + open);
  if (s.flash > 0) { ctx.globalAlpha = s.flash * 3; rect(ctx, '#fff3d6', -24, -28, 48, 30); ctx.globalAlpha = 1; }
  if (s.stun) { const sx = Math.cos(time * 5) * 12; rect(ctx, '#f6e2a3', sx - 2, -34, 5, 3); rect(ctx, '#f6e2a3', -sx - 2, -31, 5, 3); }
  ctx.restore();
}
function spiderLabel(ctx, s, player) {
  const top = s.y - 38;
  const width = 56, filled = Math.round(width * s.health / s.maxHealth);
  rect(ctx, '#1b2228cc', s.x - width / 2 - 2, top - 2, width + 4, 8);
  rect(ctx, '#3d2b2b', s.x - width / 2, top, width, 4);
  rect(ctx, '#c9a6ff', s.x - width / 2, top, filled, 4);
  ctx.font = 'bold 11px monospace'; ctx.textAlign = 'center';
  ctx.fillStyle = '#1b2228'; ctx.fillText(s.name, s.x + 1, top - 5);
  ctx.fillStyle = '#e9dcff'; ctx.fillText(s.name, s.x, top - 6);
  if (s.says && Math.hypot(player.x - s.x, player.y - s.y) < 180) speechBubble(ctx, s, top);
}
function drawWeb(ctx, w) {
  ctx.save(); ctx.globalAlpha = Math.min(1, w.life * 2); ctx.strokeStyle = '#e9f1f4'; ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI; ctx.moveTo(w.x - Math.cos(a) * 6, w.y - Math.sin(a) * 6); ctx.lineTo(w.x + Math.cos(a) * 6, w.y + Math.sin(a) * 6); }
  ctx.stroke(); ctx.beginPath(); ctx.arc(w.x, w.y, 3.5, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
}
// Герой в паутине: белые нити вокруг тела, пока он не вырвется рывком.
function drawWebbed(ctx, p, time) {
  const x = Math.round(p.x), y = Math.round(p.y);
  ctx.save(); ctx.strokeStyle = `rgba(233,241,244,${0.75 + Math.sin(time * 6) * 0.15})`; ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (const dy of [-30, -22, -14, -6]) { ctx.moveTo(x - 15, y + dy); ctx.lineTo(x + 15, y + dy + 3); }
  ctx.moveTo(x - 12, y - 36); ctx.lineTo(x + 12, y - 2); ctx.moveTo(x + 12, y - 36); ctx.lineTo(x - 12, y - 2);
  ctx.stroke(); ctx.restore();
}
// Ворота на восточном берегу: в уроке 03 закрыты (с ключом от паука замок светится), в уроке 04 распахнуты в лес.
function drawGate(ctx, time, hasKey = false, open = false) {
  const { x, y } = FORGE_SITE.gate;
  shadow(ctx, x, y + 3, 26, 6);
  if (open) {
    // Проём: зелёный сумрак леса и светлячки; створки отведены к столбам.
    const depth = ctx.createLinearGradient(x, y - 40, x, y);
    depth.addColorStop(0, '#0d2a1e'); depth.addColorStop(1, '#1e4a32');
    ctx.fillStyle = depth; ctx.fillRect(x - 14, y - 40, 28, 40);
    for (let i = 0; i < 3; i++) { const t = (time * 0.6 + i * 0.37) % 1; ctx.globalAlpha = Math.sin(t * Math.PI) * 0.9; rect(ctx, '#d8f29a', x - 8 + i * 8 + Math.sin(time * 2 + i) * 3, y - 10 - t * 26, 2, 2); }
    ctx.globalAlpha = 1;
    for (const side of [-1, 1]) { rect(ctx, '#3a2a20', x + side * 14 - 3, y - 40, 6, 40); rect(ctx, '#5a4030', x + side * 14 - 2, y - 38, 3, 38); }
  } else {
    rect(ctx, '#3a2a20', x - 14, y - 40, 28, 40);
    for (let i = 0; i < 4; i++) rect(ctx, '#5a4030', x - 12 + i * 7, y - 38, 5, 38);
    rect(ctx, '#3a3a3a', x - 14, y - 30, 28, 3); rect(ctx, '#3a3a3a', x - 14, y - 12, 28, 3);
    rect(ctx, hasKey ? (Math.sin(time * 4) > 0 ? '#ffd36e' : '#c9a35c') : '#8a8a8a', x - 3, y - 22, 6, 6);
  }
  for (const side of [-1, 1]) { rect(ctx, '#4e6661', x + side * 20 - 6, y - 48, 12, 48); rect(ctx, '#839282', x + side * 20 - 6, y - 48, 4, 46); rect(ctx, '#91ab75', x + side * 20 - 7, y - 50, 14, 4); }
  rect(ctx, '#74877b', x - 28, y - 56, 56, 9); rect(ctx, '#b0b998', x - 24, y - 58, 48, 4);
  if (Math.sin(time * 1.3) > 0.6) rect(ctx, '#d2e3a6', x - 1, y - 54, 2, 2);
  ctx.fillStyle = '#e1e3ba'; ctx.textAlign = 'center'; ctx.font = 'bold 9px monospace'; ctx.fillText(open ? 'ЛЕС →' : 'ЛЕС · УРОК 04', x, y + 17);
}
// Урок 04 · лес. Фонарь: столб, стекло с огоньком и число яркости из файла ученика над ним.
function drawLantern(ctx, l, time) {
  const x = Math.round(l.x), y = Math.round(l.y), lit = l.radius > 0;
  shadow(ctx, x, y + 1, 8, 3);
  rect(ctx, '#3b2d22', x - 2, y - 30, 4, 30); rect(ctx, '#5a4634', x - 1, y - 28, 1, 26);
  rect(ctx, '#2a2420', x - 7, y - 44, 14, 16); rect(ctx, lit ? (Math.sin(time * 6 + x) > 0 ? '#ffd36e' : '#ffbf4a') : '#3a3a3a', x - 5, y - 42, 10, 12);
  if (lit) rect(ctx, '#fff6cf', x - 2, y - 38 + Math.sin(time * 9 + x) * 1.5, 4, 4);
  rect(ctx, '#2a2420', x - 8, y - 47, 16, 3); rect(ctx, '#4a4038', x - 3, y - 50, 6, 3);
  ctx.font = 'bold 10px monospace'; ctx.textAlign = 'center';
  ctx.fillStyle = '#1b2228'; ctx.fillText(String(l.radius), x + 1, y - 54); ctx.fillStyle = '#ffe9b8'; ctx.fillText(String(l.radius), x, y - 55);
}
// Круг света на земле: граница, внутри которой Древень не нападает. Ученик видит число и круг одновременно.
function drawLightRing(ctx, l, time) {
  if (l.radius <= 0) return;
  ctx.save(); ctx.strokeStyle = `rgba(255,220,140,${0.28 + Math.sin(time * 2 + l.x) * 0.06})`; ctx.lineWidth = 1.5; ctx.setLineDash([6, 6]);
  ctx.beginPath(); ctx.ellipse(l.x, l.y - 14, l.radius, l.radius, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
}
// Урок 05: мастерская на поляне. Лампа над дверью светит кругом; на верстаке банка со светлячками ждёт героя.
function drawWorkshop(ctx, game, time) {
  const { hut, bench, sign } = game.workshop, x = hut.x, y = hut.y;
  shadow(ctx, x, y + 2, 44, 7);
  rect(ctx, '#4a3b4f', x - 36, y - 50, 72, 50);
  for (let i = 0; i < 5; i++) rect(ctx, '#5b4a62', x - 34, y - 46 + i * 10, 68, 2);
  rect(ctx, '#6d7474', x - 38, y - 8, 76, 8); rect(ctx, '#8a9494', x - 36, y - 7, 18, 3); rect(ctx, '#8a9494', x + 8, y - 4, 14, 3);
  const roof = [[88, -50], [74, -58], [58, -66], [40, -74], [22, -82]];
  for (const [w, top] of roof) { rect(ctx, '#35506a', x - w / 2, y + top, w, 9); rect(ctx, '#4a6f8e', x - w / 2 + 2, y + top, w - 4, 3); }
  rect(ctx, '#2a1c2a', x + 12, y - 40, 16, 14); rect(ctx, Math.sin(time * 2) > 0 ? '#ffd9a0' : '#ffcf8a', x + 14, y - 38, 12, 10); rect(ctx, '#2a1c2a', x + 19, y - 38, 2, 10); rect(ctx, '#2a1c2a', x + 14, y - 34, 12, 2);
  rect(ctx, '#2a1c14', x - 12, y - 34, 24, 34); rect(ctx, '#3a2a20', x - 10, y - 32, 20, 32); rect(ctx, '#c9a35c', x + 5, y - 17, 2, 3);
  const lamp = ctx.createRadialGradient(x, y - 40, 2, x, y - 40, 54);
  lamp.addColorStop(0, `rgba(255,215,140,${0.22 + Math.sin(time * 3) * 0.04})`); lamp.addColorStop(1, 'rgba(255,215,140,0)');
  ctx.fillStyle = lamp; ctx.fillRect(x - 54, y - 94, 108, 108);
  rect(ctx, '#2a2420', x - 5, y - 48, 10, 10); rect(ctx, Math.sin(time * 6) > 0 ? '#ffd36e' : '#ffbf4a', x - 3, y - 46, 6, 7); rect(ctx, '#fff6cf', x - 1, y - 44 + Math.sin(time * 9), 2, 2);
  shadow(ctx, sign.x, sign.y + 1, 8, 3);
  rect(ctx, '#6b4a35', sign.x - 2, sign.y - 24, 4, 24); rect(ctx, '#a07a4a', sign.x - 32, sign.y - 34, 64, 13); rect(ctx, '#c49a62', sign.x - 30, sign.y - 32, 60, 2);
  ctx.fillStyle = '#2b2620'; ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center'; ctx.fillText('МАСТЕРСКАЯ', sign.x, sign.y - 24);
  shadow(ctx, bench.x, bench.y + 1, 16, 4);
  rect(ctx, '#4a3426', bench.x - 13, bench.y - 8, 4, 9); rect(ctx, '#4a3426', bench.x + 9, bench.y - 8, 4, 9);
  rect(ctx, '#5a4030', bench.x - 16, bench.y - 14, 32, 6); rect(ctx, '#7a5a40', bench.x - 14, bench.y - 16, 28, 3);
  // Банка на верстаке: пустая и прозрачная без объекта, со светлячками внутри — пока рой не забрали.
  const s = game.swarm, jx = bench.x, jy = bench.y - 16;
  ctx.save(); ctx.fillStyle = 'rgba(200,230,240,0.22)'; ctx.fillRect(jx - 7, jy - 16, 14, 16); ctx.strokeStyle = 'rgba(220,240,250,0.6)'; ctx.lineWidth = 1; ctx.strokeRect(jx - 7.5, jy - 16.5, 15, 17); ctx.restore();
  rect(ctx, '#6b4a35', jx - 5, jy - 19, 10, 3);
  if (s && !game.swarmReceived) {
    const [color, light] = colorOf(s.item.color);
    for (let i = 0; i < Math.min(5, s.item.count); i++) firefly(ctx, jx - 4 + Math.sin(time * 2.1 + i * 2) * 4, jy - 8 + Math.cos(time * 1.7 + i) * 4, color, light, time + i, 0.7);
  }
}
// Светлячок: тельце с мерцающими крыльями и свечением цвета ученика. Поверх темноты леса светится сам.
function firefly(ctx, x, y, color, light, phase, scale = 1) {
  const blink = 0.6 + Math.sin(phase * 6) * 0.3;
  ctx.save(); ctx.translate(Math.round(x), Math.round(y)); ctx.scale(scale, scale);
  ctx.globalCompositeOperation = 'lighter';
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 14);
  glow.addColorStop(0, `rgba(${rgb(color)},${0.55 * blink})`); glow.addColorStop(0.5, `rgba(${rgb(color)},${0.18 * blink})`); glow.addColorStop(1, `rgba(${rgb(color)},0)`);
  ctx.fillStyle = glow; ctx.fillRect(-14, -14, 28, 28);
  ctx.globalCompositeOperation = 'source-over';
  rect(ctx, light, -1, -1, 3, 2); rect(ctx, color, -2, 0, 1, 1);
  const wing = Math.floor(phase * 24) % 2 === 0;
  ctx.globalAlpha = 0.8;
  rect(ctx, '#ffffff', -3, wing ? -3 : -2, 2, 1); rect(ctx, '#ffffff', 2, wing ? -3 : -2, 2, 1);
  ctx.restore();
}
const rgb = hex => `${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)}`;
// Где сейчас i-й светлячок: живой рой вокруг героя; бросок к Древню на укус; разлёт после удара Древня.
export function fireflyAt(game, i, n, time) {
  const p = game.player, s = game.swarm, seed = i * 1.73 + 0.4;
  const base = {
    x: p.x + Math.cos(time * (0.9 + (i % 3) * 0.25) + seed) * (24 + (i % 4) * 6) + Math.sin(time * 2.3 + seed) * 4,
    y: p.y - 26 + Math.sin(time * (1.4 + (i % 2) * 0.35) + seed * 2) * (11 + (i % 3) * 3),
  };
  if (s.scatter > 0) { const k = Math.sin(Math.min(1, s.scatter / 1.2) * Math.PI / 2); return { x: base.x + Math.cos(seed * 3) * 80 * k, y: base.y + Math.sin(seed * 3) * 55 * k - 10 * k }; }
  if (s.dart > 0 && game.treant && !game.treant.defeated) {
    const k = Math.sin((1 - s.dart / 0.4) * Math.PI), t = game.treant;
    return { x: base.x + (t.x + Math.cos(seed) * 14 - base.x) * k, y: base.y + (t.y - 36 + Math.sin(seed) * 12 - base.y) * k };
  }
  return base;
}
// Рой светлячков над героем, полёт новичка от кристалла, подпись — ответ describe(swarm). Рисуется поверх темноты леса.
function drawSwarm(ctx, game, time) {
  const s = game.swarm; if (!s || !game.swarmReceived) return;
  const p = game.player, [color, light] = colorOf(s.item.color);
  const n = Math.max(0, Math.min(s.max, Math.round(s.item.count)));
  for (let i = 0; i < n; i++) {
    const pos = fireflyAt(game, i, n, time);
    // шлейф: три прошлых положения
    for (let k = 3; k >= 1; k--) { const past = fireflyAt(game, i, n, time - k * 0.05); ctx.globalAlpha = 0.35 - k * 0.09; rect(ctx, color, past.x - 1, past.y - 1, 2, 2); }
    ctx.globalAlpha = 1;
    firefly(ctx, pos.x, pos.y, color, light, time + i * 0.7);
  }
  for (const flight of s.flights) {
    if (flight.t < 0) continue;
    const t = Math.min(1, flight.t), ease = t * (2 - t), tx = p.x, ty = p.y - 26;
    firefly(ctx, flight.x + (tx - flight.x) * ease, flight.y + (ty - flight.y) * ease - Math.sin(t * Math.PI) * 40, flight.color, light, time * 1.5 + flight.x);
  }
  ctx.save();
  ctx.font = 'bold 10px monospace'; ctx.textAlign = 'center';
  ctx.fillStyle = '#1b2228'; ctx.fillText(s.label, Math.round(p.x) + 1, Math.round(p.y) - 47);
  ctx.fillStyle = light; ctx.fillText(s.label, Math.round(p.x), Math.round(p.y) - 48);
  ctx.restore();
}
function drawForestSign(ctx) {
  const { x, y } = FOREST_SIGN;
  shadow(ctx, x, y + 1, 8, 3);
  rect(ctx, '#6b4a35', x - 2, y - 24, 4, 24); rect(ctx, '#a07a4a', x - 26, y - 34, 52, 13); rect(ctx, '#c49a62', x - 24, y - 32, 48, 2);
  ctx.fillStyle = '#2b2620'; ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center'; ctx.fillText('← ОСТРОВ', x, y - 24);
}
// Древень: пень с корнями-ногами, ветви-руки и крона. Фаза меняет листву, глаза и размер; великан растёт на глазах.
// Замах: откидывается назад, ветви поднимаются над кроной, листва дрожит; удар — ветви падают вперёд, ствол кренится.
// Кора урока 05 — светлые пластины с тёмным контуром и трещинами, торчат за край ствола. Горит — пластины чернеют,
// трещины светятся огнём, часть пластин отвалилась; огонь погас — кора нарастает обратно.
const BARK_PLATES = [[-16, -35, 7, 10], [9, -35, 7, 10], [-16, -23, 7, 10], [9, -23, 7, 10], [-11, -12, 9, 6], [2, -12, 9, 6], [-19, -6, 9, 5], [10, -6, 9, 5]];
const treantLean = t => { const pose = attackPose(t); return -pose.lift * 3 + pose.slam * 5; };
function drawTreant(ctx, t, time) {
  const stats = PHASE_STATS[t.phase] ?? PHASE_STATS.calm, pose = attackPose(t), f = t.facing;
  const scale = stats.scale * (1 + (t.grow > 0 ? Math.sin(t.grow * 12) * 0.08 : 0));
  const x = Math.round(t.x), y = Math.round(t.y);
  shadow(ctx, x, y + 2, 18 * scale, 6 * scale);
  ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale);
  if (t.phase === 'angry' && !t.stun) {
    const aura = ctx.createRadialGradient(0, -34, 4, 0, -34, 52);
    aura.addColorStop(0, `rgba(255,90,70,${0.26 + Math.sin(time * 9) * 0.08})`); aura.addColorStop(1, 'rgba(255,90,70,0)');
    ctx.fillStyle = aura; ctx.fillRect(-52, -86, 104, 104);
  }
  if (t.burning > 0) {
    const fire = ctx.createRadialGradient(0, -36, 6, 0, -36, 58);
    fire.addColorStop(0, `rgba(255,140,60,${0.34 + Math.sin(time * 14) * 0.1})`); fire.addColorStop(1, 'rgba(255,140,60,0)');
    ctx.fillStyle = fire; ctx.fillRect(-58, -94, 116, 116);
  }
  ctx.translate(f * treantLean(t), 0);
  const shiver = pose.phase === 'windup' ? Math.sin(time * 38) * pose.lift * 1.2 : 0;
  const w = Math.sin(time * 20) * t.wobble * 3, sway = pose.phase ? 0 : Math.sin(time * 2 + t.x) * 3;
  const bark = t.stun ? '#5d5a52' : t.phase === 'angry' ? '#5a3326' : '#4a3a2a', barkLight = t.stun ? '#8a877e' : t.phase === 'angry' ? '#8a4a36' : '#6b5538';
  const leaf = t.stun ? '#6f7f6f' : t.phase === 'angry' ? '#b8452f' : t.phase === 'giant' ? '#2f6b3a' : '#2f7a4a';
  const leafLight = t.stun ? '#9aa89a' : t.phase === 'angry' ? '#e0663a' : t.phase === 'giant' ? '#4a9a52' : '#4aa062';
  rect(ctx, bark, -16, -7, 9, 9); rect(ctx, bark, 7, -7, 9, 9); rect(ctx, bark, -4, -5, 8, 7);
  rect(ctx, bark, -11 + w, -40, 22, 36); rect(ctx, barkLight, -8 + w, -38, 4, 30); rect(ctx, barkLight, 4 + w, -24, 3, 14);
  const burning = t.bark && t.burning > 0;
  if (t.bark) drawBark(ctx, t, w, burning, time);
  const cw = w + shiver + f * (pose.slam * 3 - pose.lift * 2);
  rect(ctx, leaf, -24 + cw, -62, 48, 26); rect(ctx, leafLight, -18 + cw, -68, 36, 12); rect(ctx, leaf, -12 + cw, -74, 24, 8);
  rect(ctx, leafLight, -20 + cw, -56, 10, 6); rect(ctx, leafLight, 8 + cw, -50, 12, 6); rect(ctx, '#9bd27a', -6 + cw, -71, 5, 3);
  // Ветви-руки рисуются поверх кроны: на замахе они поднимаются над листвой и вытягиваются, в ударе падают вперёд и вниз.
  const angle = pose.phase === 'windup' ? 1.35 * pose.lift : pose.phase === 'strike' ? 1.35 - 2.25 * pose.k : pose.phase === 'recover' ? -0.9 * pose.rest : 0;
  const reach = 17 + Math.round(7 * Math.max(pose.lift, pose.slam));
  for (const side of [-1, 1]) {
    ctx.save(); ctx.translate(side * 10 + w + f * 4 * pose.slam, -29 + side * sway); ctx.rotate(-side * angle);
    const out = side > 0 ? 0 : -reach;
    rect(ctx, '#1c130c', out, -3.5, reach, 7); rect(ctx, bark, out, -2.5, reach, 5); rect(ctx, barkLight, out + 2, -2.5, reach - 4, 1);
    if (t.bark) { rect(ctx, '#1c130c', out + (side > 0 ? 3 : reach - 12), -4, 9, 4); rect(ctx, burning ? '#2b1a12' : t.barkFlash > 0 ? '#efe4c6' : '#8a7050', out + (side > 0 ? 4 : reach - 11), -3, 7, 2); }
    const tip = side > 0 ? reach - 4 : -reach - 5;
    rect(ctx, leaf, tip, -6, 9, 9); rect(ctx, leafLight, tip + 2, -6, 4, 3);
    // Сучки-пальцы на концах ветвей: в ударе ими Древень и бьёт о землю.
    rect(ctx, bark, side > 0 ? reach + 4 : -reach - 7, -1, 3, 2); rect(ctx, bark, side > 0 ? reach + 2 : -reach - 5, 3, 3, 2);
    ctx.restore();
  }
  const glare = pose.phase === 'windup' && pose.k > 0.55 && Math.floor(time * 16) % 2 === 0;
  const eyes = t.stun ? '#c9d2cd' : glare ? '#ffffff' : t.phase === 'angry' ? '#ff4a3d' : t.chasing ? '#ffd36e' : '#ffe9a8';
  rect(ctx, '#1b1612', -8 + w + f * 2, -30, 6, 5); rect(ctx, '#1b1612', 2 + w + f * 2, -30, 6, 5);
  rect(ctx, eyes, -7 + w + f * 2, -29, 4, 3); rect(ctx, eyes, 3 + w + f * 2, -29, 4, 3);
  rect(ctx, '#1b1612', -5 + w, -20, 10, t.phase === 'angry' || pose.phase === 'windup' ? 4 : 2);
  if (t.flash > 0) { ctx.globalAlpha = t.flash * 3; rect(ctx, '#fff3d6', -31, -76, 62, 78); ctx.globalAlpha = 1; }
  if (t.stun) { const sx = Math.cos(time * 5) * 14; rect(ctx, '#f6e2a3', sx - 2, -82, 5, 3); rect(ctx, '#f6e2a3', -sx - 2, -79, 5, 3); }
  ctx.restore();
}
function drawBark(ctx, t, w, burning, time) {
  // Нарастание после огня: пластины растут от половины до полного размера.
  const grow = t.regrow > 0 ? 1 - t.regrow / 0.6 * 0.5 : 1;
  const plate = burning ? '#2b1a12' : t.barkFlash > 0 ? '#efe4c6' : '#8a7050', edge = burning ? '#c0582a' : t.barkFlash > 0 ? '#ffffff' : '#b39770';
  BARK_PLATES.forEach(([px, py, pw, ph], i) => {
    if (burning && i % 3 === 1) return;
    const cw = Math.max(2, Math.round(pw * grow)), ch = Math.max(2, Math.round(ph * grow));
    const cx = px + w + Math.round((pw - cw) / 2), cy = py + Math.round((ph - ch) / 2);
    rect(ctx, '#1c130c', cx - 1, cy - 1, cw + 2, ch + 2);
    rect(ctx, plate, cx, cy, cw, ch);
    // Рваный верхний край и светлые гребни: так выглядит кора, а не камень.
    rect(ctx, edge, cx, cy, cw, 1); rect(ctx, '#1c130c', cx + (i % 2 ? 1 : cw - 3), cy - 1, 2, 2);
    const ember = Math.floor(time * 12 + i) % 2 ? '#ffd36e' : '#ff7a2a', groove = burning ? ember : '#4a3826';
    for (let gx = 2; gx < cw - 1; gx += 3) rect(ctx, groove, cx + gx, cy + 2 + (gx % 2), 1, ch - 3);
    if (!burning && t.barkFlash <= 0) { rect(ctx, edge, cx + 1, cy + 2, 1, ch - 4); if (i % 3 === 0) rect(ctx, '#6f9a4f', cx, cy + ch - 2, 3, 2); }
    if (burning) {
      // Язычки пламени над пластиной: поднимаются и гаснут.
      const rise = (time * 34 + i * 5) % 11;
      ctx.globalAlpha = 1 - rise / 11;
      rect(ctx, '#ff7a2a', cx + 1, cy - 2 - rise, 3, 3); rect(ctx, '#ffd36e', cx + 2, cy - 3 - rise, 1, 2);
      ctx.globalAlpha = 1;
    }
  });
}
// Глаза Древня светятся сквозь темноту леса: видно, куда он смотрит, даже в чаще.
function treantEyes(ctx, t) {
  const scale = (PHASE_STATS[t.phase] ?? PHASE_STATS.calm).scale, f = t.facing, lean = treantLean(t) * f;
  const color = t.stun ? '200,210,205' : t.phase === 'angry' ? '255,74,61' : '255,211,110', strength = t.attack?.phase === 'windup' ? 0.85 : 0.5;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const ex of [-5, 5]) {
    const gx = t.x + (ex + f * 2 + lean) * scale, gy = t.y - 27.5 * scale, r = 8 * scale;
    const glow = ctx.createRadialGradient(gx, gy, 0, gx, gy, r);
    glow.addColorStop(0, `rgba(${color},${strength})`); glow.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = glow; ctx.fillRect(gx - r, gy - r, r * 2, r * 2);
  }
  ctx.restore();
}
// Замах босса: круг на земле наполняется к удару. Пунктир — босс ещё целится за героем, сплошная линия — круг застыл, уходи.
const TELEGRAPH = { guardian: '255,120,90', spider: '205,150,255', calm: '255,180,90', angry: '255,80,60', giant: '255,130,60' };
function drawTelegraph(ctx, boss, color) {
  const a = boss?.attack;
  if (!a || a.phase !== 'windup' || boss.defeated) return;
  const k = Math.min(1, a.t / a.windup), z = a.zone, locked = a.t >= a.lockAt;
  ctx.save();
  ctx.fillStyle = `rgba(${color},${0.1 + 0.08 * k})`; ctx.beginPath(); ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = `rgba(${color},${0.2 + 0.25 * k})`; ctx.beginPath(); ctx.arc(z.x, z.y, z.r * k, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = `rgba(${color},${locked ? 0.9 : 0.55})`; ctx.lineWidth = locked ? 2 : 1.5; if (!locked) ctx.setLineDash([5, 4]);
  ctx.beginPath(); ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}
// След удара: волна хранителя, трещины от ветвей Древня, две царапины клыков паука.
function drawSlam(ctx, m) {
  const k = 1 - m.life / m.max, fade = 1 - k;
  ctx.save(); ctx.lineCap = 'round';
  if (m.kind === 'bite') {
    ctx.strokeStyle = `rgba(240,230,255,${fade})`; ctx.lineWidth = 2;
    for (const dx of [-5, 5]) { ctx.beginPath(); ctx.arc(m.x + dx, m.y - 20, 7, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke(); }
  } else {
    const color = m.kind === 'guardian' ? '230,220,190' : '200,170,120';
    ctx.strokeStyle = `rgba(${color},${fade * 0.85})`; ctx.lineWidth = 1 + fade * 3;
    ctx.beginPath(); ctx.arc(m.x, m.y, m.r * (0.5 + 0.8 * k), 0, Math.PI * 2); ctx.stroke();
    if (m.kind === 'treant') {
      ctx.strokeStyle = `rgba(26,18,10,${Math.min(1, fade * 1.6)})`; ctx.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * Math.PI * 2 + hash(i, Math.round(m.x)) * 0.8, len = m.r * (0.55 + hash(i, Math.round(m.y)) * 0.4);
        ctx.beginPath(); ctx.moveTo(m.x, m.y);
        ctx.lineTo(m.x + Math.cos(a + 0.25) * len * 0.5, m.y + Math.sin(a + 0.25) * len * 0.5); ctx.lineTo(m.x + Math.cos(a) * len, m.y + Math.sin(a) * len); ctx.stroke();
      }
    }
  }
  ctx.restore();
}
function treantLabel(ctx, t, player) {
  const scale = (PHASE_STATS[t.phase] ?? PHASE_STATS.calm).scale, top = t.y - 78 * scale - 8;
  const width = 64, filled = Math.round(width * t.health / t.maxHealth);
  rect(ctx, '#1b2228cc', t.x - width / 2 - 2, top - 2, width + 4, 8);
  rect(ctx, '#3d2b2b', t.x - width / 2, top, width, 4);
  rect(ctx, t.phase === 'angry' ? '#ff5a4a' : t.phase === 'giant' ? '#9fe08a' : '#7fd3a0', t.x - width / 2, top, filled, 4);
  if (t.bark && t.burning > 0) rect(ctx, '#ffb46a', t.x - width / 2, top + 5, Math.round(width * Math.min(1, t.burning / 2.5)), 2);
  ctx.font = 'bold 11px monospace'; ctx.textAlign = 'center';
  const label = `${t.name} · ${PHASE_LABEL[t.phase] ?? t.phase}${t.bark ? (t.burning > 0 ? ' · кора горит' : ' · кора') : ''}`;
  ctx.fillStyle = '#1b2228'; ctx.fillText(label, t.x + 1, top - 5);
  ctx.fillStyle = t.phase === 'angry' ? '#ffb3a3' : '#dff5c8'; ctx.fillText(label, t.x, top - 6);
  if (t.says && Math.hypot(player.x - t.x, player.y - t.y) < 200) speechBubble(ctx, t, top);
}
// Тьма леса: слой темноты с «дырками» света у фонарей и вокруг героя. После победы над Древнем лес светлеет.
let darkLayer;
function drawForestDark(ctx, game, time) {
  darkLayer ??= Object.assign(document.createElement('canvas'), { width: WIDTH, height: HEIGHT });
  const d = darkLayer.getContext('2d');
  d.globalCompositeOperation = 'source-over'; d.clearRect(0, 0, WIDTH, HEIGHT);
  // Урок 06: Древень повержен — лес заметно светлее, но проход к тайнику остаётся сумрачным.
  d.fillStyle = `rgba(4, 10, 18, ${0.76 * (1 - Math.max(game.forestGlow, game.pack ? 0.3 : 0) * 0.85)})`; d.fillRect(0, 0, WIDTH, HEIGHT);
  d.globalCompositeOperation = 'destination-out';
  // Подземелье темнее леса: его освещают только герой, рой, факелы и находки.
  if (game.pack && DUNGEON_X - viewX < WIDTH) {
    const edge = DUNGEON_X - viewX, deep = d.createLinearGradient(edge - 70, 0, edge + 60, 0);
    deep.addColorStop(0, 'rgba(3,5,10,0)'); deep.addColorStop(1, 'rgba(3,5,10,0.5)');
    d.fillStyle = deep; d.fillRect(edge - 70, 0, 130, HEIGHT); d.fillStyle = 'rgba(3,5,10,0.5)'; d.fillRect(edge + 60, 0, Math.max(0, WIDTH - edge - 60), HEIGHT);
  }
  const hole = (worldX, y, r, strength = 1) => {
    const x = worldX - viewX;
    if (r <= 0 || x < -r || x > WIDTH + r) return;
    const g = d.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(0,0,0,${strength})`); g.addColorStop(0.75, `rgba(0,0,0,${strength * 0.8})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    d.fillStyle = g; d.fillRect(x - r, y - r, r * 2, r * 2);
  };
  for (const l of activeLights(game)) hole(l.x, l.y - 14, l.radius + Math.sin(time * 3 + l.x) * 2);
  if (game.pack) packLights(game.pack, hole, time);
  hole(game.player.x, game.player.y - 8, 60, 0.92);
  // Каждый светлячок освещает кусочек леса: чем больше рой, тем дальше видно.
  if (game.swarm && game.swarmReceived) {
    const n = Math.min(game.swarm.max, Math.round(game.swarm.item.count));
    for (let i = 0; i < n; i++) { const f = fireflyAt(game, i, n, time); hole(f.x, f.y, 30, 0.7); }
  }
  if (game.treant && !game.treant.defeated && game.treant.burning > 0) hole(game.treant.x, game.treant.y - 30, 70, 0.6);
  // Древень виден целиком — от корней до кроны: в темноте должен читаться и замах, и кора.
  if (game.treant && !game.treant.defeated) { const sc = (PHASE_STATS[game.treant.phase] ?? PHASE_STATS.calm).scale; hole(game.treant.x, game.treant.y - 36 * sc, 58 * sc, 0.72); }
  ctx.drawImage(darkLayer, 0, 0);
}
// Эффекты оружия: росчерк меча, широкий взмах топора, волна молота и молния за потерянный рецепт.
function drawWeaponEffect(ctx, game, progress, time) {
  const p = game.player, cx = p.x, cy = p.y - 10, f = p.facing, w = game.pulseWeapon;
  // Росчерк появляется на взмахе, после замаха: эффект совпадает с движением оружия в руке.
  const s = Math.min(1, Math.max(0, (progress - 0.22) / 0.55)), fade = 1 - s;
  ctx.save(); ctx.lineCap = 'round';
  const arc = (r, a0, a1) => { ctx.beginPath(); if (f > 0) ctx.arc(cx, cy, r, a0, a1); else ctx.arc(cx, cy, r, Math.PI - a1, Math.PI - a0); ctx.stroke(); };
  if (s > 0 && w === 'sword') {
    ctx.strokeStyle = `rgba(223,233,255,${fade})`; ctx.lineWidth = 4 - s * 3; arc(30 + s * 26, -1.3, 0.9);
    ctx.strokeStyle = `rgba(255,255,255,${fade * 0.5})`; ctx.lineWidth = 1.5; arc(24 + s * 24, -1.1, 0.7);
  } else if (s > 0 && w === 'axe') {
    ctx.strokeStyle = `rgba(255,207,154,${fade})`; ctx.lineWidth = 7 - s * 5; arc(34 + s * 30, -1.9, 1.3);
    ctx.strokeStyle = `rgba(138,106,58,${fade})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx + f * 20, p.y + 4); ctx.lineTo(cx + f * (34 + s * 30), p.y + 6 + s * 4); ctx.stroke();
  } else if (s > 0 && w === 'hammer') {
    ctx.strokeStyle = `rgba(255,210,122,${fade})`; ctx.lineWidth = 5 - s * 4;
    ctx.beginPath(); ctx.ellipse(cx, p.y - 6, 96 * s, 64 * s, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = `rgba(255,235,180,${fade * 0.6})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(cx, p.y - 6, 60 * s, 40 * s, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = `rgba(90,70,40,${fade})`; ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2 + 0.4, length = 14 + s * 26;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * 8, p.y + 4 + Math.sin(a) * 4); ctx.lineTo(cx + Math.cos(a) * length, p.y + 4 + Math.sin(a) * length * 0.5); ctx.stroke();
    }
  }
  if (game.lightning && s > 0 && s < 0.85) {
    const alpha = 1 - s / 0.85;
    const targets = game.pulseHits.length ? game.pulseHits : [{ x: cx + f * 70, y: cy - 30 }];
    const bolt = (target, index) => {
      ctx.beginPath(); ctx.moveTo(cx, cy - 6);
      for (let i = 1; i <= 6; i++) {
        const t = i / 6, jitter = i < 6 ? (hash(index + i, Math.floor(time * 30)) - 0.5) * 26 : 0;
        ctx.lineTo(cx + (target.x - cx) * t + jitter, cy - 6 + (target.y - cy + 6) * t + jitter * 0.6);
      }
      ctx.stroke();
    };
    ctx.shadowColor = '#6fd8ff'; ctx.shadowBlur = 14;
    ctx.strokeStyle = `rgba(111,216,255,${alpha * 0.9})`; ctx.lineWidth = 5; targets.forEach(bolt);
    ctx.strokeStyle = `rgba(240,252,255,${alpha})`; ctx.lineWidth = 2; targets.forEach(bolt);
    ctx.shadowBlur = 0;
    for (const target of targets) { ctx.fillStyle = `rgba(200,240,255,${alpha * 0.8})`; ctx.fillRect(Math.round(target.x) - 4, Math.round(target.y) - 4, 8, 8); }
    if (s < 0.3) { ctx.fillStyle = `rgba(170,230,255,${(0.3 - s) * 0.5})`; ctx.fillRect(0, 0, WIDTH, HEIGHT); }
  }
  ctx.restore();
}

// Лес: вместо океана — чаща, вместо травы — мох, тропа из тёмной земли. Деревья-препятствия рисуются поверх.
function makeForestTerrain() {
  const cols = isTrailOpen() ? WORLD_COLS : COLS;
  const layer = document.createElement('canvas'); layer.width = cols * TILE; layer.height = HEIGHT;
  const ctx = layer.getContext('2d');
  ctx.fillStyle = '#0b1a14'; ctx.fillRect(0, 0, layer.width, HEIGHT);
  for (let row = 0; row < ROWS; row++) for (let col = 0; col < cols; col++) {
    const x = col * TILE, y = row * TILE, t = tileAt(col, row), h = hash(col + 7, row + 3);
    if (col >= DUNGEON_COL) { dungeonTile(ctx, col, row, t); continue; }
    if (t === '#') {
      rect(ctx, ['#102a1c', '#0e2619', '#13301f'][Math.floor(h * 3)], x, y, TILE, TILE);
      rect(ctx, '#1a3a26', x + 4 + h * 10, y + 6, 10, 14); rect(ctx, '#0a1a12', x + 8 + h * 10, y + 18, 4, 10);
      if (h > 0.6) { rect(ctx, '#1f4a2e', x + 18, y + 4 + h * 8, 8, 10); rect(ctx, '#0a1a12', x + 21, y + 14 + h * 8, 2, 8); }
      continue;
    }
    const edge = [[0, -1], [0, 1], [-1, 0], [1, 0]].some(([dx, dy]) => tileAt(col + dx, row + dy) === '#');
    rect(ctx, t === '=' ? '#4a4634' : edge ? '#24452f' : ['#2c5236', '#2f5739', '#2a4d33'][Math.floor(h * 3)], x, y, TILE, TILE);
    if (t === '=') { rect(ctx, '#5a5440', x + 2, y + 2, 28, 28); rect(ctx, '#6a6448', x + 5 + h * 12, y + 8, 7, 3); rect(ctx, '#3e3a2c', x + 19, y + 23, 5, 2); continue; }
    for (let i = 0; i < 3; i++) {
      const gx = x + 3 + hash(col + i, row * 2 + 1) * 24, gy = y + 3 + hash(col, row + i + 9) * 24;
      rect(ctx, '#3c7a48', gx, gy, 2, 5); rect(ctx, '#5fa36a', gx + 2, gy - 2, 2, 3);
    }
    if (h > 0.86) { rect(ctx, '#7fb0ff', x + 12, y + 16, 3, 3); rect(ctx, '#d8f29a', x + 22, y + 9, 2, 2); }
    if (h < 0.08) { rect(ctx, '#b56e57', x + 10, y + 18, 11, 5); rect(ctx, '#f5d8a6', x + 13, y + 19, 3, 2); rect(ctx, '#c6b584', x + 14, y + 23, 4, 3); }
  }
  for (const o of activeObstacles()) if (o.kind === 'rock') rock(ctx, o);
  return layer;
}
function makeTerrain() {
  if (currentArea() === 'forest') return makeForestTerrain();
  const layer = document.createElement('canvas'); layer.width = WIDTH; layer.height = HEIGHT;
  const ctx = layer.getContext('2d');
  ctx.fillStyle = '#204d59'; ctx.fillRect(0, 0, WIDTH, HEIGHT);
  for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) {
    const x = col * TILE, y = row * TILE, t = tileAt(col, row), h = hash(col, row);
    if (t === '#') {
      if (h > 0.52) {
        rect(ctx, '#2b5e66', x + 4, y + 14, 14, 2); rect(ctx, '#2b5e66', x + 17, y + 12, 7, 2);
      }
      continue;
    }
    const coastal = [[0, -1], [0, 1], [-1, 0], [1, 0]].some(([dx, dy]) => tileAt(col + dx, row + dy) === '#');
    rect(ctx, coastal ? '#bcba80' : ['#668c58', '#6c915b', '#71955e'][Math.floor(h * 3)], x, y, TILE, TILE);
    if (coastal) {
      rect(ctx, '#829861', x + 5, y + 5, 22, 22);
      if (tileAt(col, row + 1) === '#') { rect(ctx, '#6a8060', x, y + 28, 32, 4); rect(ctx, '#7cb4aa', x, y + 33, 32, 3); }
      if (tileAt(col - 1, row) === '#') rect(ctx, '#80b4ac', x - 4, y + 4, 3, 24);
      if (tileAt(col + 1, row) === '#') rect(ctx, '#80b4ac', x + 33, y + 4, 3, 24);
      if (tileAt(col, row - 1) === '#') rect(ctx, '#80b4ac', x + 3, y - 4, 26, 3);
    }
    if (t === '=') {
      rect(ctx, '#a6a16e', x, y, TILE, TILE);
      rect(ctx, '#bbb383', x + 2, y + 2, 28, 28);
      rect(ctx, '#d1c498', x + 5 + h * 12, y + 7, 7, 3);
      rect(ctx, '#989668', x + 19, y + 24, 5, 2);
    } else {
      for (let i = 0; i < 3; i++) {
        const gx = x + 4 + hash(col + i, row * 2) * 22, gy = y + 4 + hash(col, row + i + 4) * 22;
        rect(ctx, '#557d4f', gx, gy, 2, 4); rect(ctx, '#87a76a', gx + 2, gy - 2, 2, 3);
      }
      if (h > 0.82 && !coastal) {
        rect(ctx, h > 0.94 ? '#e2c2af' : '#e4d58c', x + 10, y + 14, 4, 4);
        rect(ctx, '#d2e3a6', x + 23, y + 24, 3, 3);
      }
    }
  }
  // Каменные фрагменты и грибы — декоративные детали острова.
  for (const [x, y] of [[330, 380], [514, 180], [780, 460], [398, 530], [104, 295], [590, 350]]) {
    rect(ctx, '#c6b584', x, y, 9, 3); rect(ctx, '#b56e57', x - 3, y - 5, 13, 6); rect(ctx, '#f5d8a6', x, y - 4, 3, 2);
  }
  for (const o of obstacles) if (o.kind === 'rock') rock(ctx, o);
  return layer;
}

export function createRenderer(canvas) {
  canvas.width = WIDTH; canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d'); ctx.imageSmoothingEnabled = false;
  // Тропа к кузнице меняет рельеф, лес — другая карта: слой земли строится отдельно для каждого состояния.
  const terrains = {};
  const terrain = () => terrains[`${currentArea()}:${isForgeOpen()}:${isTrailOpen()}`] ??= makeTerrain();
  const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
  return function render(game, realTime) {
    setArea(game.area ?? 'island'); syncTrail(game);
    const forest = game.area === 'forest';
    const hand = heldWeapon(game), heldItem = game.pack?.own && !hand ? game.pack.hand : null;
    viewX = forest && game.pack ? Math.round(game.pack.camera) : 0;
    const ambientTime = motionPreference.matches ? 0 : realTime;
    const time = game.status === 'ready' ? ambientTime * 0.25 : game.time;
    ctx.save();
    if (game.shake > 0 && !motionPreference.matches) ctx.translate(Math.sin(realTime * 83) * 3, Math.cos(realTime * 71) * 3);
    ctx.save(); ctx.translate(-viewX, 0);
    ctx.drawImage(terrain(), 0, 0);
    // Течение воды и пылинки создают движение даже в спокойной сцене.
    ctx.globalAlpha = 0.28;
    if (!forest) for (let i = 0; i < 25; i++) {
      const x = (i * 137 + ambientTime * 5) % WIDTH, y = (i * 79) % HEIGHT;
      if (tileAt(Math.floor(x / TILE), Math.floor(y / TILE)) === '#') rect(ctx, '#8abbbb', x, y, 12, 1);
    }
    ctx.globalAlpha = 1;
    if (forest) for (const l of activeLights(game)) drawLightRing(ctx, l, ambientTime);
    // Земля под бойцами: следы ударов и круги замаха — под спрайтами, чтобы босс стоял на своём круге.
    for (const m of game.slams ?? []) if (m.area === (game.area ?? 'island')) drawSlam(ctx, m);
    if (forest) drawTelegraph(ctx, game.treant, TELEGRAPH[game.treant?.phase] ?? TELEGRAPH.calm);
    else { drawTelegraph(ctx, game.guardian, TELEGRAPH.guardian); drawTelegraph(ctx, game.spider, TELEGRAPH.spider); }
    const drawables = forest ? [
      ...activeObstacles().filter(o => o.kind === 'tree').map(o => ({ y: o.y, draw: () => tree(ctx, o) })),
      ...game.lanterns.map(l => ({ y: l.y, draw: () => drawLantern(ctx, l, ambientTime) })),
      ...(game.workshop ? [{ y: game.workshop.hut.y, draw: () => drawWorkshop(ctx, game, ambientTime) }] : []),
      ...game.forestCrystals.filter(c => !c.taken).map(c => ({ y: c.y, draw: () => drawCrystal(ctx, c.x, c.y, motionPreference.matches ? 0 : time, c.id + 40, true) })),
      { y: FOREST_SIGN.y, draw: () => drawForestSign(ctx) },
      ...(game.treant && !game.treant.defeated ? [{ y: game.treant.y, draw: () => drawTreant(ctx, game.treant, time) }] : []),
      ...(game.pack ? trailDrawables(ctx, game, time, ambientTime) : []),
      { y: game.player.y, draw: () => { drawPlayer(ctx, game.player, time, game.dashTime, hand, game.pulseWeapon && game.pulse > 0 ? 1 - game.pulse / 0.38 : 0); if (heldItem) drawHeld(ctx, game, heldItem, time); } },
    ] : [
      { y: portal.y, draw: () => drawPortal(ctx, game.collected >= game.config.crystalsToWin, time) },
      ...obstacles.filter(o => o.kind === 'tree').map(o => ({ y: o.y, draw: () => tree(ctx, o) })),
      ...game.crystals.filter(c => !c.taken).map(c => ({ y: c.y, draw: () => drawCrystal(ctx, c.x, c.y, motionPreference.matches ? 0 : time, c.id) })),
      ...game.monsters.filter(m => !m.dead).map(m => ({ y: m.y, draw: () => { squashed(ctx, m, () => m.type === 'beetle' ? beetle(ctx, m, time) : slime(ctx, m, time)); monsterHealthBar(ctx, m); } })),
      ...(game.guardian && !game.guardian.defeated ? [{ y: game.guardian.y, draw: () => guardian(ctx, game.guardian, time) }] : []),
      ...(game.secret && !game.secret.taken ? [{ y: game.secret.y, draw: () => drawSecret(ctx, game.secret, motionPreference.matches ? 0 : time) }] : []),
      ...(game.smith ? [
        { y: FORGE_SITE.hut.y, draw: () => drawHut(ctx, game, ambientTime) },
        { y: FORGE_SITE.board.y, draw: () => drawBoard(ctx, game) },
        { y: FORGE_SITE.anvil.y, draw: () => drawAnvil(ctx, game.forging, ambientTime) },
        { y: game.smith.y, draw: () => drawSmith(ctx, game.smith, ambientTime) },
        { y: game.dummy.y, draw: () => drawDummy(ctx, game.dummy, ambientTime) },
        { y: FORGE_SITE.sign.y, draw: () => drawSign(ctx) },
        { y: FORGE_SITE.gate.y, draw: () => drawGate(ctx, ambientTime, game.gateKey, game.gateOpen) },
        ...(game.spider && !game.spider.defeated ? [{ y: game.spider.y, draw: () => drawSpider(ctx, game.spider, time) }] : []),
      ] : []),
      { y: game.player.y, draw: () => { drawPlayer(ctx, game.player, time, game.dashTime, hand, game.pulseWeapon && game.pulse > 0 ? 1 - game.pulse / 0.38 : 0); if (heldItem) drawHeld(ctx, game, heldItem, time); } },
    ];
    drawables.sort((a, b) => a.y - b.y).forEach(o => o.draw());
    ctx.restore();
    // Темнота и мгла рисуются по экрану, подписи и эффекты поверх них — снова в мире.
    if (forest) { drawForestDark(ctx, game, ambientTime); if (game.pack) drawShrouds(ctx, game, ambientTime); }
    ctx.save(); ctx.translate(-viewX, 0);
    if (forest) {
      if (game.treant && !game.treant.defeated) { treantEyes(ctx, game.treant); treantLabel(ctx, game.treant, game.player); }
      if (game.pack) drawTrailOverlay(ctx, game, time, ambientTime);
    } else {
      if (game.player.webbed > 0) drawWebbed(ctx, game.player, time);
      for (const web of game.webs) drawWeb(ctx, web);
      if (game.guardian && !game.guardian.defeated) guardianLabel(ctx, game.guardian, game.player);
      if (game.spider && !game.spider.defeated) spiderLabel(ctx, game.spider, game.player);
      // Новый файл: кузнец ждёт возвращения в игру; во время перековки говорит о работе. Обе фразы видны издалека.
      if (game.forging) speechBubble(ctx, { x: game.smith.x, says: game.forging.started ? 'Перековываю… сейчас проверю.' : 'Новый файл! Нажми «Продолжить» — перекую.' }, game.smith.y - 56);
      else if (game.smith?.says && Math.hypot(game.player.x - game.smith.x, game.player.y - game.smith.y) < 180) speechBubble(ctx, game.smith, game.smith.y - 56);
    }
    drawSwarm(ctx, game, ambientTime);
    if (game.pulse > 0) {
      const progress = 1 - game.pulse / 0.38;
      if (game.pulseWeapon) drawWeaponEffect(ctx, game, progress, realTime);
      else {
        ctx.strokeStyle = `rgba(225,255,182,${1 - progress})`; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(game.player.x, game.player.y - 8, 96 * progress, 64 * progress, 0, 0, Math.PI * 2); ctx.stroke();
      }
    }
    for (const part of game.particles) { ctx.globalAlpha = Math.max(0, part.life / 0.7); rect(ctx, part.color, part.x, part.y, part.size ?? 3, part.size ?? 3); }
    ctx.globalAlpha = 1;
    for (const label of game.texts) {
      if (label.x < viewX - 60 || label.x > viewX + WIDTH + 60) continue;
      ctx.globalAlpha = Math.min(1, label.life * 3); ctx.font = 'bold 14px monospace'; ctx.textAlign = 'center';
      // Длинные подписи вызовов (put(backpack, 0, key) → [...]) не уходят за край карты.
      const half = ctx.measureText(label.text).width / 2 + 6, lx = Math.min(viewX + WIDTH - half, Math.max(viewX + half, label.x));
      ctx.fillStyle = '#10181ccc'; ctx.fillText(label.text, lx + 1, label.y + 1);
      ctx.fillStyle = label.color; ctx.fillText(label.text, lx, label.y);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    for (let i = 0; i < 18; i++) {
      const x = (hash(i, 33) * WIDTH + Math.sin(ambientTime * 0.3 + i) * 12);
      const y = (hash(i, 72) * HEIGHT - ambientTime * 3 + HEIGHT * 20) % HEIGHT;
      ctx.globalAlpha = (Math.sin(ambientTime + i) + 1) * 0.18;
      rect(ctx, '#fff4ba', x, y, 2, 2);
    }
    ctx.globalAlpha = 1;
    const vignette = ctx.createRadialGradient(WIDTH / 2, HEIGHT / 2, 180, WIDTH / 2, HEIGHT / 2, 620);
    vignette.addColorStop(0, '#071f2600'); vignette.addColorStop(1, '#082a315c');
    ctx.fillStyle = vignette; ctx.fillRect(0, 0, WIDTH, HEIGHT);
    if (game.pack) { const camera = viewX; viewX = 0; drawBanner(ctx, game.pack); drawBelt(ctx, game, ambientTime); viewX = camera; }
    if (game.damageFlash > 0) { ctx.fillStyle = `rgba(237,105,79,${game.damageFlash * 0.4})`; ctx.fillRect(0, 0, WIDTH, HEIGHT); }
    ctx.restore();
  };
}

// ─── Урок 06: рюкзак ─────────────────────────────────────────────────────────────────────────────
// Подпись с тёмной тенью; не уходит за край карты.
function label(ctx, text, x, y, color = '#ffe9b8', font = 'bold 10px monospace') {
  // Подпись предмета, который остался за краем экрана, не рисуется: иначе она липла бы к краю.
  if (x < viewX - 30 || x > viewX + WIDTH + 30) return;
  ctx.save(); ctx.font = font; ctx.textAlign = 'center';
  const half = ctx.measureText(text).width / 2 + 4, lx = Math.round(Math.min(viewX + WIDTH - half, Math.max(viewX + half, x)));
  ctx.fillStyle = '#10181c'; ctx.fillText(text, lx + 1, Math.round(y) + 1); ctx.fillStyle = color; ctx.fillText(text, lx, Math.round(y));
  ctx.restore();
}
// Значки предметов пояса: меч, топор, молот, бомба в цвете ученика, динамит, ключ, зелье; незнакомое слово — «?».
function itemIcon(ctx, name, x, y, color = 'white', s = 1, lit = 0) {
  ctx.save(); ctx.translate(Math.round(x), Math.round(y)); ctx.scale(s, s);
  const [main, light] = colorOf(color);
  if (name === 'sword') {
    rect(ctx, '#2b3340', -2, -11, 5, 16); rect(ctx, '#dfe6ee', -1, -10, 3, 14); rect(ctx, '#ffffff', 0, -9, 1, 11);
    rect(ctx, '#2b3340', -6, 4, 13, 4); rect(ctx, '#c9a35c', -5, 5, 11, 2); rect(ctx, '#3b2a20', -2, 8, 5, 5); rect(ctx, '#8a6a3a', -1, 8, 3, 4);
  } else if (name === 'axe') {
    rect(ctx, '#3b2a20', -3, -10, 5, 22); rect(ctx, '#8a6a3a', -2, -9, 3, 20);
    rect(ctx, '#2b3340', 1, -11, 10, 12); rect(ctx, '#c7ced6', 2, -10, 8, 10); rect(ctx, '#f0f4f7', 8, -9, 2, 8); rect(ctx, '#9aa4ad', 2, -5, 8, 2);
  } else if (name === 'hammer') {
    rect(ctx, '#3b2a20', -2, -5, 5, 17); rect(ctx, '#8a6a3a', -1, -4, 3, 15);
    rect(ctx, '#2b3340', -9, -12, 19, 11); rect(ctx, '#9fb1c4', -8, -11, 17, 9); rect(ctx, '#7d8d9e', -8, -5, 17, 2); rect(ctx, '#d8f1ff', -6, -10, 5, 3);
  } else if (name === 'bomb') {
    rect(ctx, '#1b2228', -7, -5, 14, 13); rect(ctx, '#1b2228', -5, -7, 10, 17);
    rect(ctx, main, -6, -4, 12, 11); rect(ctx, main, -4, -6, 8, 15); rect(ctx, '#1b222855', -1, 3, 7, 5); rect(ctx, light, -4, -4, 3, 3);
    rect(ctx, '#4a4038', -2, -10, 4, 4); rect(ctx, '#c9a35c', 1, -13, 2, 4); rect(ctx, '#c9a35c', 3, -14, 2, 2);
    if (lit) { rect(ctx, '#fff6cf', 4, -17, 3, 3); rect(ctx, '#ffd36e', 3 + (lit > 0.5 ? 2 : 0), -18, 2, 2); }
  } else if (name === 'dynamite') {
    rect(ctx, '#1b2228', -9, -7, 18, 16);
    for (const dx of [-8, -2, 4]) { rect(ctx, main, dx, -6, 5, 14); rect(ctx, light, dx + 1, -5, 1, 11); }
    rect(ctx, '#e9dcc0', -9, -1, 18, 3); rect(ctx, '#c9a35c', 0, -11, 2, 5); rect(ctx, '#c9a35c', 2, -12, 2, 2);
    if (lit) rect(ctx, '#fff6cf', 3, -15, 3, 3);
  } else if (name === 'key') {
    rect(ctx, '#8a6a1a', -10, -6, 10, 12); rect(ctx, '#ffd36e', -9, -5, 8, 10); rect(ctx, '#18252b', -7, -3, 4, 6); rect(ctx, '#fff3c4', -9, -5, 3, 2);
    rect(ctx, '#8a6a1a', 0, -2, 11, 4); rect(ctx, '#ffd36e', 0, -1, 10, 2); rect(ctx, '#8a6a1a', 5, 1, 3, 5); rect(ctx, '#ffd36e', 6, 1, 1, 4); rect(ctx, '#8a6a1a', 8, 1, 3, 4); rect(ctx, '#ffd36e', 9, 1, 1, 3);
  } else if (name === 'potion') {
    rect(ctx, '#3b2a20', -3, -13, 6, 4); rect(ctx, '#2b3340', -3, -10, 6, 6); rect(ctx, '#d8eef5', -2, -9, 4, 5);
    rect(ctx, '#2b3340', -8, -5, 16, 16); rect(ctx, '#d8eef5', -7, -4, 14, 14); rect(ctx, main, -7, 1, 14, 9); rect(ctx, light, -5, 3, 3, 3); rect(ctx, '#ffffff', -5, -2, 2, 2);
  } else {
    rect(ctx, '#2b3340', -9, -10, 18, 20); rect(ctx, '#3d4c52', -8, -9, 16, 18);
    ctx.fillStyle = '#d8dccf'; ctx.font = 'bold 15px monospace'; ctx.textAlign = 'center'; ctx.fillText('?', 0, 5);
  }
  ctx.restore();
}
const knownItem = (pack, item) => Boolean(ITEMS[item]) && !(item === 'dynamite' && !pack.dynamite);
// Предмет в руке героя, когда это не оружие: бомба, ключ или зелье.
function drawHeld(ctx, game, item, time) {
  const p = game.player, pack = game.pack;
  if (!knownItem(pack, item) || ITEMS[item].kind === 'weapon') return;
  const bob = p.moving ? Math.sin(time * 17) : 0;
  itemIcon(ctx, item, p.x + p.facing * 14, p.y - 15 + bob, itemColor(item, pack.bomb, pack.dynamite), 0.8);
}
function drawTent(ctx, time) {
  const { hut, sign } = TENT, x = hut.x, y = hut.y;
  shadow(ctx, x, y + 2, 48, 7);
  for (let i = 0; i < 13; i++) { const w = 90 - i * 7, top = y - 5 - i * 5; rect(ctx, i % 2 ? '#c9b178' : '#b79f66', x - w / 2, top, w, 5); rect(ctx, '#e0cc98', x - w / 2, top, 3, 5); }
  rect(ctx, '#8a7445', x - 46, y - 2, 92, 3);
  for (let i = 0; i < 8; i++) { const w = 28 - i * 3.5; rect(ctx, '#2e241b', x - w / 2, y - 3 - i * 5, w, 5); }
  rect(ctx, '#4a3b2c', x - 1, y - 38, 2, 36);
  rect(ctx, '#5a4634', x - 1, y - 84, 3, 18);
  const wave = Math.sin(time * 4) > 0 ? 0 : 1;
  rect(ctx, '#d56950', x + 2, y - 84 + wave, 15, 8); rect(ctx, '#ed9670', x + 2, y - 84 + wave, 15, 2); rect(ctx, '#ffe2af', x + 7, y - 81 + wave, 4, 3);
  rect(ctx, '#5a4634', x - 50, y - 5, 3, 7); rect(ctx, '#5a4634', x + 47, y - 5, 3, 7);
  // ящики и рюкзак у входа
  rect(ctx, '#5a4030', x + 28, y - 12, 14, 12); rect(ctx, '#7a5a40', x + 29, y - 11, 12, 3); rect(ctx, '#3b2a20', x + 34, y - 12, 2, 12);
  rect(ctx, '#738568', x - 40, y - 13, 12, 13); rect(ctx, '#8fa27f', x - 39, y - 12, 10, 3); rect(ctx, '#d56950', x - 37, y - 7, 6, 3);
  shadow(ctx, sign.x, sign.y + 1, 8, 3);
  rect(ctx, '#6b4a35', sign.x - 2, sign.y - 24, 4, 24); rect(ctx, '#a07a4a', sign.x - 27, sign.y - 34, 54, 13); rect(ctx, '#c49a62', sign.x - 25, sign.y - 32, 50, 2);
  ctx.fillStyle = '#2b2620'; ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center'; ctx.fillText('ПАЛАТКА', sign.x, sign.y - 24);
}
function drawBench(ctx, pack, time) {
  const { bench } = TENT;
  shadow(ctx, bench.x, bench.y + 1, 18, 4);
  rect(ctx, '#4a3426', bench.x - 15, bench.y - 8, 4, 9); rect(ctx, '#4a3426', bench.x + 11, bench.y - 8, 4, 9);
  rect(ctx, '#5a4030', bench.x - 18, bench.y - 14, 36, 6); rect(ctx, '#7a5a40', bench.x - 16, bench.y - 16, 32, 3);
  rect(ctx, '#3b2a20', bench.x - 14, bench.y - 20, 7, 4); rect(ctx, '#9aa4ad', bench.x - 13, bench.y - 22, 5, 2);
  if (pack.bomb) itemIcon(ctx, 'bomb', bench.x + 3, bench.y - 24 + Math.sin(time * 2) * 0.6, pack.bomb.color, 1.25);
  else { ctx.save(); ctx.strokeStyle = 'rgba(240,230,200,0.45)'; ctx.setLineDash([3, 3]); ctx.lineWidth = 1; ctx.strokeRect(bench.x - 4.5, bench.y - 31.5, 15, 15); ctx.restore(); }
}
function drawCampfire(ctx, time) {
  const { fire } = TENT, x = fire.x, y = fire.y;
  shadow(ctx, x, y + 1, 12, 4);
  for (const [dx, dy] of [[-9, 0], [-5, 4], [2, 5], [8, 2], [9, -3], [-10, -4]]) rect(ctx, '#748584', x + dx - 2, y + dy - 2, 5, 4);
  rect(ctx, '#3b2a20', x - 8, y - 3, 16, 4); rect(ctx, '#5a4030', x - 6, y - 5, 12, 3);
  const f = Math.sin(time * 11) * 1.5, g = Math.cos(time * 7) * 1.5;
  rect(ctx, '#ff7a3a', x - 5, y - 14 + g, 10, 11); rect(ctx, '#ffb84a', x - 3, y - 18 + f, 6, 13); rect(ctx, '#fff3c4', x - 1, y - 13 + g, 3, 7);
  rect(ctx, '#ff9f43', x - 6 + f, y - 9, 2, 4); rect(ctx, '#ff9f43', x + 5 - g, y - 11, 2, 4);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const glow = ctx.createRadialGradient(x, y - 8, 2, x, y - 8, 46);
  glow.addColorStop(0, `rgba(255,170,90,${0.2 + Math.sin(time * 5) * 0.04})`); glow.addColorStop(1, 'rgba(255,170,90,0)');
  ctx.fillStyle = glow; ctx.fillRect(x - 46, y - 54, 92, 92); ctx.restore();
}
function drawStump(ctx, time) {
  const { x, y } = TRAIL.stump;
  shadow(ctx, x, y + 2, 22, 6);
  rect(ctx, '#3a2a1e', x - 20, y - 2, 8, 6); rect(ctx, '#3a2a1e', x + 12, y - 2, 9, 6); rect(ctx, '#3a2a1e', x - 5, y + 1, 10, 5);
  rect(ctx, '#4a3626', x - 15, y - 18, 30, 20); rect(ctx, '#5c4530', x - 13, y - 16, 5, 16); rect(ctx, '#33251a', x + 7, y - 16, 6, 16);
  rect(ctx, '#8a6a4a', x - 16, y - 24, 32, 8); rect(ctx, '#b8946a', x - 14, y - 23, 28, 6); rect(ctx, '#8a6a4a', x - 9, y - 22, 18, 4); rect(ctx, '#b8946a', x - 5, y - 21, 10, 2);
  rect(ctx, '#4f8f52', x - 16, y - 12, 6, 4); rect(ctx, '#4f8f52', x + 9, y - 6, 7, 4);
  // росток: лес оживает
  const sway = Math.sin(time * 2) * 1.2;
  rect(ctx, '#4f8f52', x + 2, y - 33, 2, 10); rect(ctx, '#7fe08a', x + 4 + sway, y - 36, 6, 4); rect(ctx, '#7fe08a', x - 4 + sway, y - 32, 6, 4);
}
function boulder(ctx, x, y, scale = 1) { ctx.save(); ctx.translate(Math.round(x), Math.round(y)); ctx.scale(scale, scale); rock(ctx, { x: 0, y: 0 }); ctx.restore(); }
// Камни: пробный у палатки (с мишенью), завал в проходе и скала в южном тупике. Разбитый камень — щебень на земле.
function drawRock(ctx, r, time) {
  const { x, y } = r;
  if (r.broken) {
    for (const [dx, dy, w] of [[-14, 2, 6], [-5, 6, 5], [6, 3, 7], [13, 7, 4], [-9, -3, 4], [2, -2, 5]]) { rect(ctx, '#485b5e', x + dx, y + dy - 3, w, 4); rect(ctx, '#9aa6a0', x + dx, y + dy - 4, w - 2, 2); }
    return;
  }
  const jolt = r.flash > 0 ? Math.sin(time * 90) * 1.5 : 0;
  if (r.key === 'pile') { boulder(ctx, x - 9 + jolt, y - 2, 0.85); boulder(ctx, x + 9 + jolt, y + 1, 0.85); boulder(ctx, x + jolt, y - 14, 0.8); boulder(ctx, x - 1 + jolt, y + 10, 0.9); }
  else if (r.key === 'cliff') { boulder(ctx, x + jolt, y + 8, 1.45); rect(ctx, '#5fa36a', x - 12, y - 22, 9, 4); rect(ctx, '#3c7a48', x + 5, y - 6, 8, 3); }
  else {
    boulder(ctx, x + jolt, y + 2, 1.05);
    rect(ctx, '#f4f7ff', x - 6 + jolt, y - 19, 11, 11); rect(ctx, '#d56950', x - 4 + jolt, y - 17, 7, 7); rect(ctx, '#f4f7ff', x - 2 + jolt, y - 15, 3, 3);
  }
  if (r.flash > 0) { ctx.save(); ctx.globalAlpha = Math.min(0.6, r.flash * 2); rect(ctx, '#ffffff', x - 18, y - 28, 36, 34); ctx.restore(); }
}
// Лианы закрывают проход в стене чащи: плети качаются; срезанные — обрубки по краям.
function drawLianas(ctx, l, time) {
  const x = l.x, y = l.y, shake = l.shake > 0 ? Math.sin(time * 60) * 2 : 0;
  rect(ctx, '#2a4a2a', x - 17, y - 26, 34, 5); rect(ctx, '#3c6a3a', x - 16, y - 25, 32, 2);
  for (let i = 0; i < 7; i++) {
    const sx = x - 15 + i * 5, sway = Math.sin(time * 1.8 + i * 1.3) * 1.5 + shake, length = l.cut ? 7 + (i % 3) * 3 : 38 + (i % 2) * 5;
    rect(ctx, i % 2 ? '#2f6b34' : '#3c8242', sx + (l.cut ? 0 : sway * 0.4), y - 22, 3, length);
    if (l.cut) continue;
    for (let k = 0; k < 4; k++) rect(ctx, k % 2 ? '#7fe08a' : '#5fbf6a', sx + (k % 2 ? 3 : -3) + sway * (k + 1) / 4, y - 16 + k * 9 + (i % 2) * 3, 4, 3);
  }
  if (l.cut) for (const [dx, dy] of [[-10, 12], [-2, 15], [7, 11], [12, 16]]) { rect(ctx, '#3c8242', x + dx, y + dy, 6, 2); rect(ctx, '#7fe08a', x + dx + 1, y + dy - 1, 3, 2); }
}
// Дверь тайника: каменная плита с руной-замком в арке. Открытая — плита ушла в землю, из проёма льётся свет.
function drawDoor(ctx, door, time) {
  const x = door.x, y = door.y, shake = door.shake > 0 ? Math.sin(time * 70) * 1.5 : 0;
  rect(ctx, '#4b5560', x - 20, y - 30, 7, 46); rect(ctx, '#4b5560', x + 13, y - 30, 7, 46); rect(ctx, '#6b7682', x - 19, y - 29, 3, 44); rect(ctx, '#6b7682', x + 14, y - 29, 3, 44);
  rect(ctx, '#4b5560', x - 22, y - 36, 44, 8); rect(ctx, '#7d8894', x - 20, y - 35, 40, 3);
  const drop = Math.round(door.glow * 30);
  if (door.open) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(x, y - 4, 2, x, y - 4, 40);
    g.addColorStop(0, `rgba(255,226,138,${0.35 * door.glow})`); g.addColorStop(1, 'rgba(255,226,138,0)');
    ctx.fillStyle = g; ctx.fillRect(x - 40, y - 44, 80, 80); ctx.restore();
  }
  if (drop < 30) {
    const top = y - 28 + drop, h = 44 - drop;
    rect(ctx, '#5c6672', x - 13 + shake, top, 26, h); rect(ctx, '#85909c', x - 12 + shake, top + 1, 24, 3); rect(ctx, '#49525c', x - 13 + shake, top + h - 3, 26, 3);
    if (h > 26) {
      const pulse = 0.6 + Math.sin(time * 3) * 0.25;
      ctx.save(); ctx.globalAlpha = pulse; rect(ctx, '#ffd36e', x - 4 + shake, top + 10, 8, 8); rect(ctx, '#ffd36e', x - 1 + shake, top + 18, 3, 7); ctx.restore();
      rect(ctx, '#3a2a10', x - 1 + shake, top + 13, 3, 3);
    }
  } else { rect(ctx, '#49525c', x - 13, y + 12, 26, 3); }
}
function drawChest(ctx, chest, time) {
  const { x, y } = chest;
  shadow(ctx, x, y + 2, 18, 5);
  rect(ctx, '#3b2716', x - 15, y - 14, 30, 16); rect(ctx, '#6b4526', x - 14, y - 13, 28, 14); rect(ctx, '#8a5c34', x - 14, y - 13, 28, 3);
  rect(ctx, '#c9a35c', x - 15, y - 8, 30, 2); rect(ctx, '#c9a35c', x - 12, y - 14, 3, 16); rect(ctx, '#c9a35c', x + 9, y - 14, 3, 16);
  if (!chest.open) {
    rect(ctx, '#3b2716', x - 16, y - 23, 32, 10); rect(ctx, '#7a5230', x - 15, y - 22, 30, 8); rect(ctx, '#9a6c40', x - 15, y - 22, 30, 2); rect(ctx, '#c9a35c', x - 16, y - 16, 32, 2);
    rect(ctx, '#ffd36e', x - 3, y - 17, 6, 7); rect(ctx, '#3a2a10', x - 1, y - 14, 2, 3);
    return;
  }
  const k = Math.min(1, chest.t / 0.4);
  rect(ctx, '#3b2716', x - 16, y - 24 - k * 12, 32, 6); rect(ctx, '#7a5230', x - 15, y - 23 - k * 12, 30, 4); rect(ctx, '#c9a35c', x - 16, y - 19 - k * 12, 32, 2);
  rect(ctx, '#ffe28a', x - 12, y - 15, 24, 4); rect(ctx, '#fff6cf', x - 8, y - 16, 5, 3); rect(ctx, '#a4ffdf', x + 2, y - 17, 5, 4); rect(ctx, '#ff8ad4', x - 2, y - 17, 3, 3);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(x, y - 18, 2, x, y - 18, 50);
  g.addColorStop(0, `rgba(255,226,138,${0.4 + Math.sin(time * 4) * 0.08})`); g.addColorStop(1, 'rgba(255,226,138,0)');
  ctx.fillStyle = g; ctx.fillRect(x - 50, y - 68, 100, 100); ctx.restore();
  for (let i = 0; i < 5; i++) { const t = (time * 0.6 + i * 0.2) % 1; ctx.globalAlpha = 1 - t; rect(ctx, i % 2 ? '#fff6cf' : '#a4ffdf', x - 12 + i * 6 + Math.sin(time * 3 + i) * 2, y - 18 - t * 34, 2, 2); }
  ctx.globalAlpha = 1;
}
function drawTablet(ctx) {
  const { x, y } = TRAIL.tablet;
  shadow(ctx, x, y + 1, 10, 4);
  rect(ctx, '#49525c', x - 9, y - 22, 18, 23); rect(ctx, '#7d8894', x - 8, y - 21, 16, 21); rect(ctx, '#9aa5b0', x - 8, y - 21, 16, 3);
  for (let i = 0; i < 4; i++) rect(ctx, '#49525c', x - 5, y - 15 + i * 4, i % 2 ? 8 : 10, 1);
  rect(ctx, '#5fa36a', x - 9, y - 3, 6, 3);
}
// Находка лежит на земле и покачивается; выпавшая из рюкзака — вылетает от героя дугой.
function pickupPosition(q, time) {
  const k = q.from ? Math.min(1, q.age / 0.3) : 1;
  const x = q.from ? q.from.x + (q.x - q.from.x) * k : q.x, y = q.from ? q.from.y + (q.y - q.from.y) * k - Math.sin(k * Math.PI) * 18 : q.y;
  return { x, y: y - 10 + (k === 1 ? Math.sin(time * 3 + q.id) * 2 : 0) };
}
function drawPickup(ctx, q, pack, time) {
  const pos = pickupPosition(q, time), [main] = colorOf(q.color);
  shadow(ctx, q.x, q.y + 1, 9, 3);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(pos.x, pos.y, 1, pos.x, pos.y, 20);
  g.addColorStop(0, `rgba(${rgb(main)},${0.32 + Math.sin(time * 4 + q.id) * 0.08})`); g.addColorStop(1, `rgba(${rgb(main)},0)`);
  ctx.fillStyle = g; ctx.fillRect(pos.x - 20, pos.y - 20, 40, 40); ctx.restore();
  itemIcon(ctx, q.name, pos.x, pos.y, q.color, 1.1);
}
// Бомба: летит дугой, лежит с горящим фитилём. Круг на земле показывает, куда достанет взрыв.
function bombPosition(b) {
  const k = Math.min(1, b.t / b.flight);
  return { x: b.from.x + (b.to.x - b.from.x) * k, y: b.from.y + (b.to.y - b.from.y) * k - Math.sin(k * Math.PI) * 38, k };
}
function drawBombRing(ctx, b, time) {
  if (!b.landed) return;
  const [main] = colorOf(b.color), k = 1 - Math.max(0, b.fuse) / b.total;
  ctx.save(); ctx.strokeStyle = `rgba(${rgb(main)},${0.35 + k * 0.4})`; ctx.lineWidth = 2; ctx.setLineDash([5, 5]); ctx.lineDashOffset = -time * 20;
  ctx.beginPath(); ctx.ellipse(b.x, b.y, b.radius, b.radius * 0.82, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = `rgba(${rgb(main)},${0.05 + k * 0.1})`; ctx.beginPath(); ctx.ellipse(b.x, b.y, b.radius * k, b.radius * 0.82 * k, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function drawBomb(ctx, b, time) {
  const pos = b.landed ? { x: b.x, y: b.y } : bombPosition(b);
  const left = Math.max(0, b.fuse), urgency = b.landed ? 1 - left / b.total : 0;
  const pulse = b.landed ? 1 + Math.sin(time * (8 + urgency * 22)) * (0.05 + urgency * 0.1) : 1;
  if (b.landed) shadow(ctx, b.x, b.y + 1, 9, 3);
  itemIcon(ctx, b.kind, pos.x, pos.y - 8, b.color, 1.15 * pulse, 0.3 + (Math.sin(time * 30) > 0 ? 0.5 : 0));
}
function packLights(pack, hole, time) {
  for (const q of pack.pickups) if (!shrouded(pack, q.x)) hole(q.x, q.y - 8, q.name === 'key' || q.name === 'potion' ? 56 : 28, 0.8);
  if (!shrouded(pack, pack.door.x - 30)) hole(pack.door.x, pack.door.y - 10, 46 + pack.door.glow * 30, 0.6);
  if (!shrouded(pack, pack.chest.x)) hole(pack.chest.x, pack.chest.y - 12, pack.chest.open ? 130 : 46, pack.chest.open ? 0.95 : 0.55);
  hole(TRAIL.stump.x, TRAIL.stump.y - 12, 44, 0.45);
  if (!pack.lianas.cut) hole(pack.lianas.x - 8, pack.lianas.y - 4, 46, 0.55);
  for (const r of Object.values(pack.rocks)) if (!r.broken && !shrouded(pack, r.x - 30)) hole(r.x, r.y - 8, 46, 0.5);
  for (const torch of pack.torches) if (torch.lit > 0) hole(torch.x, torch.y + 30, (92 + Math.sin(time * 7 + torch.x) * 4) * torch.lit, 0.88);
  for (const b of pack.bombs) hole(b.x, b.y - 8, 40 + Math.sin(time * 20) * 3, 0.75);
  for (const blast of pack.blasts) hole(blast.x, blast.y, blast.r * 1.7, Math.min(1, blast.life / blast.max * 1.4));
  for (const plate of TRAIL.plates) hole(plate.x, plate.y - 12, 46, 0.6);
  if (!pack.drill.passed) hole(pack.grate.x, pack.grate.y - 8, 40, 0.45);
  if (pack.drill.done && pack.own) hole(TRAIL.rune.x, TRAIL.rune.y - 6, 34, 0.5);
}
// Зал плит: каменные плиты. На первых трёх лежит то, что ученик написал в массиве, четвёртая треснула и пуста.
// Пока идёт испытание, плита показывает что-то одно — предмет или номер; второе ученик вычисляет сам.
// Сразу после ответа плита на миг показывает и то и другое; пройденный зал подписан целиком.
const plateShows = (pack, index, what) => !pack.own || pack.drill.done || pack.drill.flash?.plate === index || drillQuestion(pack).show === what;
function drawPlate(ctx, pack, plate) {
  const { x, y, index } = plate, empty = index >= BELT_SIZE, flash = pack.drill.flash?.plate === index ? pack.drill.flash : null;
  rect(ctx, '#161924', x - 20, y - 10, 40, 26); rect(ctx, empty ? '#3b4050' : '#4c556c', x - 18, y - 13, 36, 25); rect(ctx, empty ? '#4c5263' : '#66708c', x - 18, y - 13, 36, 2); rect(ctx, '#2a2f40', x - 18, y + 10, 36, 2);
  if (empty) { rect(ctx, '#1d2030', x - 6, y - 12, 1, 9); rect(ctx, '#1d2030', x - 6, y - 4, 7, 1); rect(ctx, '#1d2030', x, y - 4, 1, 10); rect(ctx, '#1d2030', x + 8, y - 9, 1, 6); }
  else { rect(ctx, '#6ff2ff', x - 14, y - 9, 2, 2); rect(ctx, '#6ff2ff', x + 12, y - 9, 2, 2); rect(ctx, '#6ff2ff', x - 14, y + 5, 2, 2); rect(ctx, '#6ff2ff', x + 12, y + 5, 2, 2); }
  // герой стоит на плите: полоска показывает, что ответ вот-вот засчитается
  if (pack.drill.plate === index && pack.drill.armed && !pack.drill.done && pack.drill.dwell > 0) rect(ctx, '#ffe7a3', x - 16, y + 13, Math.round(32 * Math.min(1, pack.drill.dwell / 0.4)), 2);
  if (flash) { ctx.save(); ctx.globalAlpha = Math.max(0, 0.7 - flash.t * 0.5); rect(ctx, flash.ok ? '#8dffb0' : '#ff8a7a', x - 18, y - 13, 36, 25); ctx.restore(); }
}
function drawPlateItem(ctx, pack, plate, time) {
  const item = pack.own ? pack.belt[plate.index] : undefined;
  if (item === undefined || !plateShows(pack, plate.index, 'items')) return;
  itemIcon(ctx, knownItem(pack, item) ? item : '?', plate.x, plate.y - 30 + Math.sin(time * 2.4 + plate.index) * 2, itemColor(item, pack.bomb, pack.dynamite), 1.25);
}
// Руна повтора: круглый камень со спиралью в полу зала. Светится, когда зал пройден и его можно пройти ещё раз;
// пока идёт испытание, руна тёмная. Полоска под ней растёт, пока герой стоит на руне.
function drawRune(ctx, pack, time) {
  const { x, y } = TRAIL.rune, ready = pack.drill.done && pack.own, glow = ready ? 0.55 + Math.sin(time * 2.2) * 0.25 : 0;
  rect(ctx, '#161924', x - 13, y - 7, 26, 16); rect(ctx, '#3b4050', x - 11, y - 9, 22, 16); rect(ctx, '#161924', x - 13, y - 5, 2, 10); rect(ctx, '#161924', x + 11, y - 5, 2, 10);
  rect(ctx, ready ? '#4c556c' : '#333848', x - 9, y - 7, 18, 12);
  const ink = ready ? `rgba(111,242,255,${0.5 + glow * 0.5})` : '#20232f';
  // спираль-стрелка «ещё раз»
  rect(ctx, ink, x - 5, y - 5, 9, 2); rect(ctx, ink, x + 3, y - 5, 2, 7); rect(ctx, ink, x - 3, y, 8, 2); rect(ctx, ink, x - 5, y - 3, 2, 3); rect(ctx, ink, x - 7, y - 2, 6, 1); rect(ctx, ink, x - 5, y - 1, 2, 1);
  const progress = runeProgress(pack);
  if (progress > 0 && pack.drill.rune.armed) rect(ctx, '#ffe7a3', x - 11, y + 9, Math.round(22 * progress), 2);
}
// Решётка на выходе из зала плит: уходит в пол, когда испытание пройдено.
function drawGrate(ctx, grate) {
  const { x, y } = grate, drop = Math.round(grate.open * 40);
  rect(ctx, '#232838', x - 19, y - 30, 6, 46); rect(ctx, '#232838', x + 13, y - 30, 6, 46); rect(ctx, '#3a4156', x - 18, y - 29, 2, 44); rect(ctx, '#3a4156', x + 14, y - 29, 2, 44);
  rect(ctx, '#232838', x - 21, y - 36, 42, 7); rect(ctx, '#4a5268', x - 19, y - 35, 38, 2);
  if (drop >= 40) { rect(ctx, '#0d0f16', x - 13, y + 12, 26, 3); return; }
  for (let i = 0; i < 5; i++) { rect(ctx, '#0d0f16', x - 12 + i * 5.5, y - 28 + drop, 4, 42 - drop); rect(ctx, '#7b849a', x - 12 + i * 5.5, y - 28 + drop, 1, 42 - drop); }
  if (drop < 14) { rect(ctx, '#0d0f16', x - 13, y - 16 + drop, 26, 3); rect(ctx, '#7b849a', x - 13, y - 16 + drop, 26, 1); }
  rect(ctx, '#0d0f16', x - 13, y + 2, 26, 3); rect(ctx, '#7b849a', x - 13, y + 2, 26, 1);
}
// Камень подземелья: стены из грубой скалы с кладкой над полом, пол из плит, тропа из светлых стёртых плит.
function dungeonTile(ctx, col, row, t) {
  const x = col * TILE, y = row * TILE, h = hash(col + 3, row + 11);
  if (t === '#') {
    rect(ctx, ['#12141c', '#151823', '#10121a'][Math.floor(h * 3)], x, y, TILE, TILE);
    if (h > 0.45) rect(ctx, '#1b1f2c', x + 5 + h * 12, y + 7, 10, 5);
    if (h < 0.3) rect(ctx, '#0b0c12', x + 16, y + 18, 8, 4);
    if (tileAt(col, row + 1) !== '#') {
      // лицевая сторона стены над полом: два ряда кладки и мох
      rect(ctx, '#2a2f40', x, y + 6, TILE, 26); rect(ctx, '#3a4156', x, y + 6, TILE, 2);
      rect(ctx, '#1c2030', x, y + 18, TILE, 1); rect(ctx, '#1c2030', x + (col % 2 ? 10 : 22), y + 8, 1, 10); rect(ctx, '#1c2030', x + (col % 2 ? 22 : 8), y + 19, 1, 11);
      rect(ctx, '#0d0f16', x, y + 30, TILE, 2);
      if (h > 0.62) { rect(ctx, '#3f6b4a', x + 3 + h * 12, y + 7, 8, 3); rect(ctx, '#356040', x + 6 + h * 12, y + 10, 2, 7); }
    }
    return;
  }
  const path = t === '=';
  rect(ctx, path ? ['#4b5162', '#4f5567', '#474d5d'][Math.floor(h * 3)] : ['#343947', '#383e4d', '#303542'][Math.floor(h * 3)], x, y, TILE, TILE);
  const shift = row % 2 ? 0 : 16;
  rect(ctx, '#232733', x, y, TILE, 1); rect(ctx, '#232733', x + shift, y, 1, TILE); rect(ctx, '#232733', x, y + 16, TILE, 1); rect(ctx, '#232733', x + (shift ? 0 : 16), y + 16, 1, 16);
  rect(ctx, path ? '#5d6477' : '#424959', x + shift + 2, y + 2, 11, 1);
  if (h > 0.8) { rect(ctx, '#232733', x + 6, y + 9, 9, 1); rect(ctx, '#232733', x + 14, y + 10, 1, 5); }
  if (h < 0.1 && !path) { rect(ctx, '#56657a', x + 19, y + 21, 6, 4); rect(ctx, '#7d8fa0', x + 20, y + 21, 3, 1); }
  if (h > 0.94 && !path) { rect(ctx, '#2a8f9a', x + 11, y + 20, 2, 6); rect(ctx, '#6ff2ff', x + 8, y + 16, 8, 4); rect(ctx, '#dcfcff', x + 10, y + 17, 2, 1); rect(ctx, '#2a8f9a', x + 20, y + 23, 2, 4); rect(ctx, '#6ff2ff', x + 18, y + 21, 6, 3); }
  // тень от стены на плитах под ней
  if (tileAt(col, row - 1) === '#') { ctx.fillStyle = 'rgba(6,8,14,0.45)'; ctx.fillRect(x, y, TILE, 7); }
}
// Столбы у входа в подземелье: тропа проходит между ними, руны на них светятся.
function drawGatePost(ctx, y, time) {
  const x = DUNGEON_X;
  shadow(ctx, x, y + 1, 12, 4);
  rect(ctx, '#232838', x - 10, y - 30, 20, 30); rect(ctx, '#3a4156', x - 9, y - 29, 18, 3); rect(ctx, '#2e3446', x - 8, y - 26, 16, 24);
  rect(ctx, '#4a5268', x - 12, y - 34, 24, 5); rect(ctx, '#1a1d29', x - 11, y - 3, 22, 4);
  const pulse = 0.55 + Math.sin(time * 2.4 + y) * 0.3;
  ctx.save(); ctx.globalAlpha = pulse; rect(ctx, '#6ff2ff', x - 2, y - 22, 4, 4); rect(ctx, '#6ff2ff', x - 4, y - 16, 8, 2); rect(ctx, '#6ff2ff', x - 1, y - 14, 2, 6); ctx.restore();
  rect(ctx, '#3f6b4a', x - 12, y - 30, 5, 3); rect(ctx, '#356040', x - 10, y - 27, 2, 8);
}
function drawPillar(ctx, p) {
  const { x, y } = p;
  shadow(ctx, x, y + 1, 11, 4);
  rect(ctx, '#1a1d29', x - 9, y - 4, 18, 6); rect(ctx, '#2e3446', x - 7, y - 34, 14, 31); rect(ctx, '#3d4459', x - 6, y - 33, 3, 29); rect(ctx, '#232838', x + 3, y - 33, 3, 29);
  rect(ctx, '#4a5268', x - 10, y - 39, 20, 6); rect(ctx, '#5a637b', x - 9, y - 38, 18, 2);
}
// Факел на стене: тёмный, пока герой не прошёл мимо; потом горит и освещает путь за спиной.
function drawTorch(ctx, torch, time) {
  const { x, y } = torch;
  rect(ctx, '#1a1d29', x - 2, y - 2, 4, 12); rect(ctx, '#5a4634', x - 3, y - 6, 6, 6); rect(ctx, '#3b2d22', x - 4, y - 7, 8, 2);
  if (torch.lit <= 0) return;
  const f = Math.sin(time * 12 + x) * 1.5, g = Math.cos(time * 8 + x) * 1.2, k = torch.lit;
  rect(ctx, '#ff7a3a', x - 4, y - 15 + g, 8, 9 * k + 1); rect(ctx, '#ffb84a', x - 2, y - 19 + f, 5, 12 * k); rect(ctx, '#fff3c4', x - 1, y - 14 + g, 2, 6 * k);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const glow = ctx.createRadialGradient(x, y - 8, 2, x, y - 8, 42);
  glow.addColorStop(0, `rgba(255,170,90,${0.28 * k})`); glow.addColorStop(1, 'rgba(255,170,90,0)');
  ctx.fillStyle = glow; ctx.fillRect(x - 42, y - 50, 84, 84); ctx.restore();
}
// Постамент ключа: каменный круг с рунами. Пока ключ на месте, на него падает луч света.
function drawPedestal(ctx) {
  const { x, y } = TRAIL.key;
  rect(ctx, '#232838', x - 18, y - 2, 36, 12); rect(ctx, '#3a4156', x - 15, y - 5, 30, 12); rect(ctx, '#4a5268', x - 13, y - 6, 26, 3);
  rect(ctx, '#6ff2ff', x - 11, y + 3, 3, 2); rect(ctx, '#6ff2ff', x + 8, y + 3, 3, 2); rect(ctx, '#6ff2ff', x - 1, y + 5, 3, 2);
}
// Возвышение под сундуком и две жаровни: загораются, когда сундук открыт.
function drawDais(ctx, pack, time) {
  const { x, y } = TRAIL.chest;
  rect(ctx, '#232838', x - 40, y - 12, 76, 30); rect(ctx, '#343b4f', x - 36, y - 14, 68, 28); rect(ctx, '#434b63', x - 30, y - 16, 56, 24); rect(ctx, '#535c78', x - 30, y - 16, 56, 2);
  for (const dy of [-46, 40]) {
    const bx = x - 34, by = y + dy;
    shadow(ctx, bx, by + 1, 8, 3);
    rect(ctx, '#1a1d29', bx - 2, by - 12, 4, 12); rect(ctx, '#4a5268', bx - 8, by - 18, 16, 6); rect(ctx, '#2e3446', bx - 6, by - 14, 12, 3);
    if (!pack.chest.open) { rect(ctx, '#7a3a2a', bx - 4, by - 19, 8, 2); continue; }
    const f = Math.sin(time * 11 + dy) * 1.5;
    rect(ctx, '#ff7a3a', bx - 5, by - 28 + f, 10, 10); rect(ctx, '#ffd36e', bx - 3, by - 33 - f, 6, 13); rect(ctx, '#fff6cf', bx - 1, by - 27, 2, 6);
  }
}
// Всё, что стоит на земле в уроке 06: сортируется по y вместе с героем и деревьями.
function trailDrawables(ctx, game, time, ambientTime) {
  const pack = game.pack;
  return [
    { y: TENT.hut.y, draw: () => drawTent(ctx, ambientTime) },
    { y: TENT.bench.y, draw: () => drawBench(ctx, pack, ambientTime) },
    { y: TENT.fire.y, draw: () => drawCampfire(ctx, ambientTime) },
    { y: TRAIL.stump.y, draw: () => drawStump(ctx, ambientTime) },
    { y: 318, draw: () => drawGatePost(ctx, 318, ambientTime) }, { y: 384, draw: () => drawGatePost(ctx, 384, ambientTime) },
    ...TRAIL.pillars.map(p => ({ y: p.y, draw: () => drawPillar(ctx, p) })),
    ...TRAIL.plates.map(plate => ({ y: -850, draw: () => drawPlate(ctx, pack, plate) })),
    ...TRAIL.plates.map(plate => ({ y: plate.y - 14, draw: () => drawPlateItem(ctx, pack, plate, ambientTime) })),
    { y: pack.grate.y + (pack.drill.passed ? -40 : 14), draw: () => drawGrate(ctx, pack.grate) },
    { y: -840, draw: () => drawRune(ctx, pack, ambientTime) },
    ...pack.torches.map(torch => ({ y: -900, draw: () => drawTorch(ctx, torch, ambientTime) })),
    { y: -800, draw: () => drawPedestal(ctx) },
    { y: -800, draw: () => drawDais(ctx, pack, ambientTime) },
    ...Object.values(pack.rocks).map(r => ({ y: r.y + (r.broken ? -40 : 8), draw: () => drawRock(ctx, r, ambientTime) })),
    { y: pack.lianas.y + (pack.lianas.cut ? -40 : 14), draw: () => drawLianas(ctx, pack.lianas, ambientTime) },
    { y: pack.door.y + (pack.door.open ? -40 : 14), draw: () => drawDoor(ctx, pack.door, ambientTime) },
    { y: pack.chest.y, draw: () => drawChest(ctx, pack.chest, ambientTime) },
    { y: TRAIL.tablet.y, draw: () => drawTablet(ctx) },
    ...pack.bombs.map(b => ({ y: -700, draw: () => drawBombRing(ctx, b, ambientTime) })),
    ...pack.pickups.map(q => ({ y: q.y, draw: () => drawPickup(ctx, q, pack, ambientTime) })),
    ...pack.monsters.filter(m => !m.dead).map(m => ({ y: m.y, draw: () => { squashed(ctx, m, () => slime(ctx, m, time)); monsterHealthBar(ctx, m); } })),
    ...pack.bombs.map(b => ({ y: (b.landed ? b.y : Math.max(b.from.y, b.to.y)) + 2, draw: () => drawBomb(ctx, b, ambientTime) })),
  ];
}
// Мгла: за целыми лианами, за завалом и за дверью тайника ничего не видно. Убрал преграду — мгла рассеивается.
function drawShrouds(ctx, game, time) {
  const pack = game.pack;
  const veil = (fromX, alpha, tint = '4,6,11') => {
    const x = fromX - viewX;
    if (alpha <= 0.01 || x > WIDTH) return;
    ctx.save();
    const edge = ctx.createLinearGradient(x - 34, 0, x + 30, 0);
    edge.addColorStop(0, `rgba(${tint},0)`); edge.addColorStop(1, `rgba(${tint},${alpha})`);
    ctx.fillStyle = edge; ctx.fillRect(x - 34, 0, 64, HEIGHT);
    ctx.fillStyle = `rgba(${tint},${alpha})`; ctx.fillRect(x + 30, 0, Math.max(0, WIDTH - x - 30), HEIGHT);
    for (let i = 0; i < 7; i++) {
      const cy = (i * 97 + time * 12) % HEIGHT, r = 28 + (i % 3) * 12, cx = x + Math.sin(time * 0.6 + i * 1.7) * 14;
      const puff = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      puff.addColorStop(0, `rgba(38,46,66,${0.45 * alpha})`); puff.addColorStop(1, 'rgba(38,46,66,0)');
      ctx.fillStyle = puff; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    ctx.restore();
  };
  veil(pack.lianas.x + 12, (1 - pack.reveal.entry) * 0.94);
  veil(pack.rocks.pile.x + 16, 1 - pack.reveal.depths);
  veil(pack.door.x + 16, 1 - pack.reveal.vault);
}
// Название места появляется, когда герой впервые шагнул за лианы.
function drawBanner(ctx, pack) {
  const b = pack.banner; if (!b) return;
  const alpha = Math.max(0, Math.min(1, b.t / 0.5) * Math.min(1, (3.4 - b.t) / 0.8));
  ctx.save(); ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(6,9,14,0.6)'; ctx.fillRect(0, 92, WIDTH, 82);
  rect(ctx, '#ffe7a3', WIDTH / 2 - 150, 104, 300, 1); rect(ctx, '#ffe7a3', WIDTH / 2 - 150, 162, 300, 1);
  ctx.textAlign = 'center'; ctx.font = 'bold 30px monospace';
  ctx.fillStyle = '#0a0d14'; ctx.fillText(b.text, WIDTH / 2 + 2, 140); ctx.fillStyle = '#ffe7a3'; ctx.fillText(b.text, WIDTH / 2, 138);
  ctx.font = 'bold 12px monospace'; ctx.fillStyle = '#cfd8e6'; ctx.fillText('впереди темно · что за завалом — неизвестно', WIDTH / 2, 156);
  ctx.restore();
}
// Поверх темноты: взрывы, отсчёт фитиля и подписи. Отделения объектов игры подписаны так же, как в коде.
function drawTrailOverlay(ctx, game, time, ambientTime) {
  const pack = game.pack, p = game.player, near = (a, d) => Math.hypot(p.x - a.x, p.y - a.y) < d;
  // Луч света над ключом и то, что манит из мглы: холодный отсвет за завалом, золотой — из щелей двери тайника.
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const keyHome = pack.pickups.some(q => q.name === 'key' && q.x === TRAIL.key.x && q.y === TRAIL.key.y);
  if (keyHome) {
    const hidden = shrouded(pack, TRAIL.key.x), k = hidden ? 0.1 + Math.sin(ambientTime * 1.6) * 0.04 : 0.2 + Math.sin(ambientTime * 2) * 0.04;
    const shaft = ctx.createLinearGradient(0, TRAIL.key.y - 130, 0, TRAIL.key.y + 8);
    shaft.addColorStop(0, 'rgba(200,235,255,0)'); shaft.addColorStop(1, `rgba(200,235,255,${k})`);
    ctx.fillStyle = shaft; ctx.beginPath(); ctx.moveTo(TRAIL.key.x - 9, TRAIL.key.y - 130); ctx.lineTo(TRAIL.key.x + 9, TRAIL.key.y - 130); ctx.lineTo(TRAIL.key.x + 22, TRAIL.key.y + 8); ctx.lineTo(TRAIL.key.x - 22, TRAIL.key.y + 8); ctx.fill();
  }
  if (!pack.door.open && !shrouded(pack, pack.door.x - 30)) {
    const d = pack.door, pulse = 0.2 + Math.sin(ambientTime * 2.2) * 0.07;
    const leak = ctx.createRadialGradient(d.x + 18, d.y - 8, 2, d.x + 18, d.y - 8, 64);
    leak.addColorStop(0, `rgba(255,214,120,${pulse})`); leak.addColorStop(1, 'rgba(255,214,120,0)');
    ctx.fillStyle = leak; ctx.fillRect(d.x - 46, d.y - 72, 128, 128);
    rect(ctx, `rgba(255,226,138,${0.5 + pulse})`, d.x - 15, d.y - 28, 1, 42); rect(ctx, `rgba(255,226,138,${0.5 + pulse})`, d.x + 14, d.y - 28, 1, 42);
    for (let i = 0; i < 6; i++) { const t = (ambientTime * 0.35 + i * 0.17) % 1; ctx.globalAlpha = (1 - t) * 0.8; rect(ctx, '#ffe28a', d.x + 22 + i * 9 + Math.sin(ambientTime * 2 + i) * 3, d.y + 6 - t * 60, 2, 2); }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  for (const blast of pack.blasts) {
    const k = 1 - blast.life / blast.max, [main, light] = colorOf(blast.color), r = blast.r * (0.35 + 0.65 * Math.min(1, k * 1.8));
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(blast.x, blast.y - 6, 0, blast.x, blast.y - 6, r);
    g.addColorStop(0, `rgba(255,255,255,${(1 - k) * 0.9})`); g.addColorStop(0.35, `rgba(${rgb(light)},${(1 - k) * 0.75})`); g.addColorStop(0.8, `rgba(${rgb(main)},${(1 - k) * 0.5})`); g.addColorStop(1, `rgba(${rgb(main)},0)`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(blast.x, blast.y - 6, r, r * 0.86, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(${rgb(light)},${1 - k})`; ctx.lineWidth = 5 - k * 4;
    ctx.beginPath(); ctx.ellipse(blast.x, blast.y - 4, blast.r * Math.min(1, k * 1.6), blast.r * 0.82 * Math.min(1, k * 1.6), 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  for (const b of pack.bombs) {
    if (!b.landed) continue;
    const left = Math.max(0, b.fuse);
    label(ctx, left > 0.95 ? String(Math.ceil(left)) : left.toFixed(1).replace('.', ','), b.x, b.y - 30, left < 1 ? '#ff9c8a' : '#fff3c4', 'bold 15px monospace');
  }
  const bench = TENT.bench;
  label(ctx, pack.bomb ? `${pack.bomb.name} · power ${pack.bomb.power} · fuse ${String(pack.bomb.fuse).replace('.', ',')}` : 'Верстак пуст: напиши объект bomb', bench.x, bench.y - 62, pack.bomb ? colorOf(pack.bomb.color)[1] : '#f3dcae');
  if (pack.atBench && pack.bomb && !pack.bombs.length) label(ctx, 'Пробел — пробный бросок', bench.x, bench.y - 76, '#ffe7a3');
  for (const r of Object.values(pack.rocks)) if (!r.broken && !shrouded(pack, r.x - 30) && (r.key !== 'cliff' || near(r, 230))) label(ctx, `${r.name} · strength ${r.strength}`, r.x, r.key === 'test' ? r.y + 20 : r.y - (r.key === 'cliff' ? 38 : 34), '#dfe6e2');
  if (near(TRAIL.stump, 130)) label(ctx, 'Пень Древня', TRAIL.stump.x, TRAIL.stump.y - 44, '#dff5c8');
  if (!pack.lianas.cut) label(ctx, 'Лианы', pack.lianas.x, pack.lianas.y - 32, '#c8ffb0');
  // Зал плит: номера на плитах — те же, что в квадратных скобках. В вопросе «что вернёт код?» номера стёрты.
  for (const plate of TRAIL.plates) {
    const shown = plateShows(pack, plate.index, 'numbers'), flash = pack.drill.flash?.plate === plate.index ? pack.drill.flash : null;
    label(ctx, shown ? `[${plate.index}]` : '[?]', plate.x, plate.y + 27, flash ? (flash.ok ? '#8dffb0' : '#ff8a7a') : shown ? '#cfd8e6' : '#5d6880', 'bold 12px monospace');
    // вопрос «какой номер»: предметы спрятаны, над плитой вместо предмета висит её номер
    if (pack.own && !pack.drill.done && !flash && drillQuestion(pack).show === 'numbers') label(ctx, String(plate.index), plate.x, plate.y - 22 + Math.sin(ambientTime * 2.4 + plate.index) * 2, '#6ff2ff', 'bold 18px monospace');
  }
  const hall = (TRAIL.plates[0].x + TRAIL.plates[3].x) / 2;
  // Сам вопрос стоит в карточке над полем: над плитами место для ответа плиты.
  if (!pack.drill.done) {
    if (!pack.drill.passed && near(pack.grate, 150)) label(ctx, 'Решётка · пройди зал плит', pack.grate.x - 6, pack.grate.y + 36, '#cfd8e6');
  } else {
    label(ctx, 'зал плит пройден', hall, TRAIL.plates[0].y - 62, '#8dffb0');
    if (pack.own && near(TRAIL.rune, 150)) label(ctx, 'Руна повтора · встань сюда', TRAIL.rune.x, TRAIL.rune.y + 22, '#bfe6ff');
  }
  if (!pack.door.open && !shrouded(pack, pack.door.x - 30)) label(ctx, `${DOOR.name} · need "${DOOR.need}"`, pack.door.x, pack.door.y - 42, '#ffe7a3');
  for (const q of pack.pickups) {
    if (shrouded(pack, q.x)) continue;
    const pos = pickupPosition(q, ambientTime), prompt = pack.near === q;
    // Подсказка выбора слота стоит под находкой: над головой героя уже подпись роя и ответы функций.
    label(ctx, prompt ? `${q.name} · нажми 1, 2 или 3` : q.name, q.x, prompt ? q.y + 24 : pos.y - 18, prompt ? '#ffe7a3' : '#cfe0e2', prompt ? 'bold 11px monospace' : 'bold 9px monospace');
  }
  if (pack.near?.id === 'bench' && !pack.bombs.length) label(ctx, 'bomb · нажми 1, 2 или 3', bench.x, bench.y - 90, '#ffe7a3', 'bold 11px monospace');
}
// Пояс — хотбар внизу по центру экрана: три слота, в углу клавиша 1, 2, 3, под слотом номер 0, 1, 2 — как индекс в коде.
// Над слотами подпись пояса, выше — строка с последним вызовом. В лесу всё это стоит над чащей и не закрывает поляну.
const BELT = { size: 44, gap: 10, top: 578 };
const beltSlot = i => ({ x: Math.round(WIDTH / 2 - (BELT_SIZE * BELT.size + (BELT_SIZE - 1) * BELT.gap) / 2) + i * (BELT.size + BELT.gap), y: BELT.top });
function drawBelt(ctx, game, time) {
  const pack = game.pack, { size } = BELT, first = beltSlot(0), last = beltSlot(BELT_SIZE - 1);
  const near = game.area === 'forest' ? pack.near : null;
  // В зале плит номера под слотами стёрты: счёт с нуля ученик ведёт сам.
  const quiz = drillActive(game);
  const note = near ? `${near.name} → в какой слот? 1 · 2 · 3` : pack.note;
  ctx.save();
  const left = first.x - 12, width = last.x + size - first.x + 24;
  ctx.fillStyle = 'rgba(10,18,22,0.86)'; ctx.fillRect(left, first.y - 18, width, HEIGHT - first.y + 18);
  ctx.strokeStyle = 'rgba(170,200,205,0.3)'; ctx.lineWidth = 1; ctx.strokeRect(left + 0.5, first.y - 17.5, width - 1, HEIGHT - first.y + 17);
  label(ctx, pack.own ? 'твой backpack' : 'пояс игры', WIDTH / 2, first.y - 6, pack.own ? '#ffe7a3' : '#9fb0b3', 'bold 11px monospace');
  for (let i = 0; i < BELT_SIZE; i++) {
    const item = pack.belt[i], slot = beltSlot(i), selected = pack.handSlot === i, x = slot.x, y = slot.y;
    const pulse = near ? 0.55 + Math.sin(time * 6 + i * 1.2) * 0.45 : 0;
    rect(ctx, near ? colorOf(near.color)[0] : selected ? '#ffe7a3' : '#3a4a4f', x - 2, y - 2, size + 4, size + 4);
    rect(ctx, selected ? '#243840' : '#18252b', x, y, size, size);
    if (near) { ctx.fillStyle = `rgba(${rgb(colorOf(near.color)[0])},${0.12 + pulse * 0.2})`; ctx.fillRect(x, y, size, size); }
    if (item === undefined) label(ctx, 'пусто', x + size / 2, y + size / 2 + 3, '#6f8286', 'bold 9px monospace');
    else itemIcon(ctx, knownItem(pack, item) ? item : '?', x + size / 2, y + size / 2 + 2, itemColor(item, pack.bomb, pack.dynamite), 1.55);
    if (item === 'potion' && pack.potion > 0) { ctx.fillStyle = 'rgba(10,18,22,0.7)'; ctx.fillRect(x, y, size, Math.round(size * pack.potion / 12)); }
    rect(ctx, '#0c1418', x + size - 14, y, 14, 14); rect(ctx, '#2f4148', x + size - 13, y + 1, 12, 12);
    label(ctx, String(i + 1), x + size - 7, y + 11, '#e3eef0', 'bold 11px monospace');
    label(ctx, quiz && pack.peek?.slot !== i ? '[?]' : `[${i}]`, x + size / 2, y + size + 13, quiz && pack.peek?.slot !== i ? '#5d6880' : selected ? '#ffe7a3' : '#b7c6c9', 'bold 13px monospace');
    // Клавиша нажата, а take ещё нет: слот вспыхивает — «вот что лежит под этим номером».
    if (pack.peek?.slot === i) { ctx.strokeStyle = `rgba(111,242,255,${1 - pack.peek.t / 1.8})`; ctx.lineWidth = 3; ctx.strokeRect(x - 3.5, y - 3.5, size + 7, size + 7); }
  }
  // Слота с номером 3 нет: рядом с поясом на миг появляется пустой пунктирный слот.
  if (pack.peek && pack.peek.slot >= BELT_SIZE) {
    const ghost = beltSlot(BELT_SIZE), alpha = 1 - pack.peek.t / 1.8;
    ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = 'rgba(10,18,22,0.86)'; ctx.fillRect(ghost.x - 6, ghost.y - 6, size + 12, size + 26);
    ctx.strokeStyle = '#6ff2ff'; ctx.lineWidth = 2; ctx.setLineDash([5, 4]); ctx.strokeRect(ghost.x + 0.5, ghost.y + 0.5, size - 1, size - 1); ctx.setLineDash([]);
    label(ctx, 'нет', ghost.x + size / 2, ghost.y + size / 2 + 4, '#8fa3a8', 'bold 11px monospace'); label(ctx, `[${pack.peek.slot}]`, ghost.x + size / 2, ghost.y + size + 13, '#6ff2ff', 'bold 13px monospace');
    ctx.restore();
  }
  if (note) {
    ctx.font = 'bold 12px monospace';
    const half = Math.round(ctx.measureText(note).width / 2) + 10;
    ctx.fillStyle = 'rgba(10,18,22,0.86)'; ctx.fillRect(WIDTH / 2 - half, first.y - 37, half * 2, 19);
    label(ctx, note, WIDTH / 2, first.y - 23, near ? '#bfe6ff' : '#ffe7a3', 'bold 12px monospace');
  }
  for (const f of pack.flights) {
    const slot = beltSlot(Math.max(0, f.slot)), t = Math.min(1, f.t), ease = t * t * (3 - 2 * t);
    const tx = slot.x + size / 2, ty = slot.y + size / 2;
    itemIcon(ctx, f.name, f.x + (tx - f.x) * ease, f.y + (ty - f.y) * ease - Math.sin(t * Math.PI) * 50, f.color, 1.1 + 0.3 * ease);
  }
  ctx.restore();
}
