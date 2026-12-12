import { spawn, portal, crystalSpawns, monsterSpawns, beetleSpawns, moveBody, canStand, FORGE_SITE, setForgeOpen, inForgeYard, setArea, setWorkshopOpen, setTrailOpen, setTrailBlocks } from '../world/island.js';
import { FOREST_ENTRY, FOREST_EXIT_X, WORKSHOP, WORKSHOP_LIGHT, FOREST_CRYSTALS, TENT, TENT_LIGHT, TRAIL, TRAIL_FOREST_CRYSTALS, WORLD_WIDTH, DUNGEON_X } from '../world/forest.js';
import { validateBackpack, canBreakFor, takeFor, putFor, canOpenFor, chooseSlotFor, blastFor, ITEMS, GAME_BELT, ROCKS, DOOR, FINDS, BELT_SIZE, THROW_COOLDOWN, POTION_COOLDOWN, POTION_HEAL, itemColor } from './backpack.js';
import { describeAny } from './artifact.js';
import { validateArtifact, labelFor, joinFor, shakeFor, stingFor, burnFor, colorOf, SWARM_MAX, STING_RANGE, STING_INTERVAL, BURN_TIME, CRYSTAL_RESPAWN, CRYSTAL_REWARD } from './artifact.js';
import { validateForest, lanternsFrom, inLight, lanternLighting, PHASE_STATS, PHASE_LABEL, TREANT, spawnTreant, phaseFor, saysFor } from './forest.js';
import { validateConfig } from './config.js';
import { validateGuardian, spawnGuardian, GUARDIAN_DEFAULTS } from './guardian.js';
import { validateMonsters } from './monsters.js';
import { validateForge, WEAPONS, PULSE_STATS, FORGING_TIME, explainCall, describeShort } from './forge.js';
import { SPIDER, spawnSpider, spiderDamage } from './spider.js';
import { ATTACKS, KNOCK_TIME, beginAttack, tickAttack, aiming, inZone, shove, tickShove } from './attack.js';

export function createGame(rawConfig, crystalRule) {
  const { config, warnings } = validateConfig(rawConfig);
  return {
    config, warnings, crystalRule, ruleWarning: '',
    reward: { used: false, action: null, at: null, fromStart: true, count: 0 },
    status: 'ready', time: 0, score: 0, collected: 0,
    player: { ...spawn, radius: 9, health: config.playerHealth, shield: false, shieldRewardId: null, invincible: 0, facing: 1, moving: false, webbed: 0, knock: null },
    monsters: [
      ...monsterSpawns.map((p, id) => ({ ...p, home: { ...p }, id, type: 'slime', radius: 10, stun: 0, phase: id * 1.7, health: null, maxHealth: null, dead: false, respawn: 0 })),
      ...beetleSpawns.map((p, index) => ({ ...p, home: { ...p }, id: monsterSpawns.length + index, type: 'beetle', radius: 11, stun: 0, phase: (monsterSpawns.length + index) * 1.7, health: null, maxHealth: null, dead: false, respawn: 0 })),
    ],
    crystals: crystalSpawns.map((p, id) => ({ ...p, id, taken: false })),
    particles: [], texts: [], events: [], pulse: 0, pulseCooldown: 0, dashCooldown: 0, dashTime: 0,
    dashDirection: { x: 1, y: 0 }, shake: 0, damageFlash: 0, slams: [],
    guardian: null, guardianSettings: null, guardianWarnings: [], guardianMood: null, moodWarning: '', secret: null,
    monsterSettings: null, monsterWarnings: [],
    // Урок 03: оружие из кузницы, кузнец, манекен и очередь проверок заказов.
    forgeModule: null, forgeSettings: null, forgeWarnings: [], forgeFunctions: null, weapon: 'sword', weaponsReceived: false, pulseWeapon: null, pulseHits: [],
    lightning: false, rack: {}, smith: null, dummy: null, dummyWarning: '', trials: [], trialTimer: 0, forging: null,
    spider: null, webs: [], gateKey: false,
    // Урок 04: лес за воротами — отдельная область; фонари, Древень и его фаза по функции ученика.
    area: 'island', forestModule: null, forestSettings: null, forestWarnings: [], forestFunctions: null, lanterns: [], treant: null, phaseWarning: '', gateOpen: false, forestGlow: 0, forestVisits: 0,
    // Урок 05: мастерская в лесу, кристаллы леса и рой светлячков — объект ученика. Древень урока 05 в коре: её жжёт только рой.
    artifactModule: null, artifactSettings: null, artifactStatus: 'missing', artifactWarnings: [], artifactFunctions: null, workshop: null, forestCrystals: [], swarm: null, swarmReceived: false, swarmWarning: '', inWorkshop: false, workshopVisits: 0, safeTime: 0, safeReported: false,
    // Урок 06: рюкзак. Пояс из трёх слотов — массив ученика, бомба — его объект; проход к тайнику Древня.
    pack: null, packWarning: '',
  };
}

export function restartGame(game) {
  const next = createGame(game.config, game.crystalRule);
  if (game.guardianSettings) setGuardian(next, { ...game.guardianSettings, guardianMood: game.guardianMood });
  if (game.monsterSettings) setMonsters(next, game.monsterSettings);
  if (game.forgeSettings) { setForge(next, game.forgeModule); Object.assign(next, { weapon: game.weapon, weaponsReceived: game.weaponsReceived, lightning: game.lightning, rack: { ...game.rack }, gateKey: game.gateKey }); next.smith.says = game.smith.says; }
  // Новая попытка из леса начинается у входа в лес: до Древня не нужно идти через весь остров.
  if (game.forestSettings) { setForest(next, game.forestModule); if (game.area === 'forest') enterForest(next, { quiet: true }); }
  if (game.workshop) { setArtifact(next, game.artifactModule); next.swarmReceived = game.swarmReceived; }
  if (game.pack) setBackpack(next, game.pack.module);
  return next;
}
// Урок 03: каждое сохранение student/forge.js перековывает оружие и открывает тропу к кузнице.
export function setForge(game, raw) {
  const { settings, warnings } = validateForge(raw);
  const forgeFunctions = Object.fromEntries(Object.entries(raw || {}).filter(([, value]) => typeof value === 'function'));
  Object.assign(game, { forgeModule: raw, forgeSettings: settings, forgeWarnings: warnings, forgeFunctions, dummyWarning: '' });
  game.smith ??= { ...FORGE_SITE.smith, strike: 0, mood: 'idle', says: '', celebrate: 0 };
  game.dummy ??= { ...FORGE_SITE.dummy, wobble: 0, returns: [] };
  game.dummy.returns = [];
  // Вместе с кузницей на острове появляется паук у ворот в лес: сильное оружие получает цель. В уроке 04 ворота открыты, паук ушёл.
  if (!game.gateOpen) game.spider ??= spawnSpider();
  setForgeOpen(true);
  return warnings;
}
export function removeForge(game) {
  Object.assign(game, { forgeModule: null, forgeSettings: null, forgeWarnings: [], forgeFunctions: null, pulseWeapon: null, lightning: false, rack: {}, smith: null, dummy: null, dummyWarning: '', trials: [], forging: null, spider: null, webs: [], gateKey: false });
  game.player.webbed = 0;
  setForgeOpen(false);
}
// Перековка: кузнец раскаляет металл, бьёт в ритме и закаляет его — около 2,6 секунды.
// Сохранение файла только передаёт заказ: кузнец ждёт, пока ученик вернётся в игру и нажмёт «Продолжить», —
// так перековку точно увидят, а не пропустят на паузе за редактором.
export function startForging(game, { trials = [], item = null, ok = true, after = null } = {}) {
  if (!game.smith) return;
  game.forging = { started: false, time: 0, duration: FORGING_TIME, nextStrike: 0.7, trials, item, ok, after };
  game.trials = []; game.smith.mood = 'idle';
}
function finishForging(game) {
  const job = game.forging; game.forging = null;
  const anvil = FORGE_SITE.anvil;
  for (let i = 0; i < 14; i++) game.particles.push({ x: anvil.x - 10 + Math.random() * 20, y: anvil.y - 20, vx: (Math.random() - 0.5) * 18, vy: -30 - Math.random() * 30, life: 0.9, color: '#e9f1f4' });
  game.events.push({ type: 'forged', ok: job.ok });
  if (job.after) setForgeStatus(game, job.after);
  if (job.trials.length) queueTrials(game, job.trials);
  if (job.item) smithCelebrate(game, job.item); else smithStrike(game, job.ok);
}
export function selectWeapon(game, weapon) {
  if (!WEAPONS[weapon] || game.weapon === weapon) return;
  game.weapon = weapon;
  game.events.push({ type: 'weapon', weapon });
}
// Кузнец отвечает на сохранение файла ударом по наковальне; при ошибке горн мигает красным.
export function smithStrike(game, ok = true) {
  const s = game.smith; if (!s) return;
  s.strike = 0.45; s.mood = ok ? 'idle' : 'sad';
  burst(game, FORGE_SITE.anvil.x, FORGE_SITE.anvil.y - 18, ok ? '#ffd36e' : '#ff7a5a', ok ? 14 : 8);
  game.events.push({ type: 'anvil', ok });
}
export function smithCelebrate(game, item) {
  const s = game.smith; if (!s) return;
  s.strike = 0.45; s.mood = 'happy'; s.celebrate = 1.6;
  burst(game, FORGE_SITE.anvil.x, FORGE_SITE.anvil.y - 24, '#ffe28a', 34);
  game.texts.push({ x: FORGE_SITE.hut.x, y: FORGE_SITE.hut.y - 70, text: `Заказ выполнен: ${item}!`, life: 2.4, color: '#ffe7a3' });
  game.events.push({ type: 'order-done', item });
}
// Строки проверки заказа показываются над манекеном по одной, с ударом кузнеца на каждую.
export function queueTrials(game, rows) {
  if (!game.dummy) return;
  game.trials = rows.map(row => ({ text: row.text, ok: row.ok }));
  game.trialTimer = 0;
}
export const forgePending = game => Boolean(game.forging && !game.forging.started);
export function setForgeStatus(game, { rack, lightning, says, mood } = {}) {
  if (rack) game.rack = { ...rack };
  if (lightning !== undefined) game.lightning = lightning;
  if (game.smith) { if (says !== undefined) game.smith.says = says; if (mood && game.smith.celebrate <= 0) game.smith.mood = mood; }
}
// Урон удара: оружие, выданное кузнецом (урок 03), иначе pulseDamage хранителя (урок 02) или 10.
const armed = game => Boolean(game.forgeSettings && game.weaponsReceived) && handKind(game) === 'weapon';
// Оружие в руке героя для отрисовки: в уроке 06 в руке может быть бомба, ключ или зелье — тогда оружия нет.
export const heldWeapon = game => armed(game) ? game.weapon : null;
function pulseDamage(game) {
  if (armed(game)) return game.forgeSettings[WEAPONS[game.weapon].key];
  return game.guardianSettings?.pulseDamage ?? GUARDIAN_DEFAULTS.pulseDamage;
}
const weaponStats = game => armed(game) ? WEAPONS[game.weapon] : PULSE_STATS;
// Каждое сохранение student/guardian.js возрождает хранителя с новыми свойствами.
export function setGuardian(game, raw) {
  const { settings, warnings } = validateGuardian(raw);
  const guardianMood = typeof raw.guardianMood === 'function' ? raw.guardianMood : null;
  Object.assign(game, { guardianSettings: settings, guardianWarnings: warnings, guardianMood, moodWarning: '', guardian: spawnGuardian(settings), secret: null });
  checkGuardianMood(game);
  return warnings;
}
export function removeGuardian(game) {
  Object.assign(game, { guardianSettings: null, guardianWarnings: [], guardianMood: null, moodWarning: '', guardian: null, secret: null });
}
// Урок 02: здоровье слизней и жуков из student/monsters.js. Без него они бессмертны, как в уроке 01.
export function setMonsters(game, raw) {
  const { settings, warnings } = validateMonsters(raw);
  Object.assign(game, { monsterSettings: settings, monsterWarnings: warnings });
  setMonsterHealth(game, settings.monsterHealth);
  return warnings;
}
export function removeMonsters(game) {
  Object.assign(game, { monsterSettings: null, monsterWarnings: [] });
  setMonsterHealth(game, null);
}
function setMonsterHealth(game, health) {
  for (const m of game.monsters) {
    if (m.dead) Object.assign(m, { x: m.home.x, y: m.home.y });
    Object.assign(m, { health, maxHealth: health, dead: false, respawn: 0 });
  }
}
function hurtMonster(game, m) {
  const damage = pulseDamage(game);
  m.health = Math.max(0, m.health - damage);
  game.pulseHits.push({ x: m.x, y: m.y - 14 });
  if (damage) game.texts.push({ x: m.x, y: m.y - 30, text: `-${damage}`, life: 0.9, color: '#ffd0a0' });
  game.events.push({ type: 'monster-hit', monster: m.type, damage });
  if (m.health > 0) return;
  // Побеждённый монстр возвращается домой через 8 секунд: остров не пустеет.
  m.dead = true; m.respawn = 8;
  burst(game, m.x, m.y - 8, m.type === 'beetle' ? '#e68b53' : '#a18ac9', 22);
  game.texts.push({ x: m.x, y: m.y - 44, text: m.type === 'beetle' ? 'Жук побеждён' : 'Слизень побеждён', life: 1.4, color: '#e9dcff' });
  game.events.push({ type: 'monster-defeated', monster: m.type });
}
// Бонус урока 02: правило ученика guardianMood(health) решает, злится ли хранитель.
// Проверяется при появлении и каждый раз, когда меняется здоровье: удар или регенерация.
function checkGuardianMood(game) {
  const g = game.guardian;
  game.moodWarning = '';
  if (!g || g.defeated || !game.guardianMood) return;
  let mood;
  try { mood = game.guardianMood(g.health); }
  catch {
    game.moodWarning = 'Не удалось выполнить guardianMood в student/guardian.js. Проверь имя health, кавычки у "rage" и запись условия.';
    return;
  }
  if (mood !== undefined && mood !== 'rage') {
    game.moodWarning = 'Правило guardianMood может вернуть только "rage" в кавычках. Пока условие не выполнено — ничего не возвращай.';
    return;
  }
  const rage = mood === 'rage';
  if (rage === g.rage) return;
  g.rage = rage;
  burst(game, g.x, g.y - 20 * g.size, rage ? '#ff6b5a' : '#9fd8ff', rage ? 30 : 12);
  game.texts.push({ x: g.x, y: g.y - 40 * g.size - 26, text: rage ? 'ЯРОСТЬ!' : 'Хранитель успокоился', life: 1.8, color: rage ? '#ff8f7a' : '#bfe6ff' });
  game.events.push({ type: rage ? 'guardian-rage' : 'guardian-calm', health: g.health });
}
export function applyRule(game, crystalRule) {
  game.crystalRule = crystalRule;
  game.ruleWarning = typeof crystalRule === 'function' ? '' : 'В student/rules.js нужна готовая оболочка export function crystalRule(crystals).';
  game.reward.fromStart = game.collected === 0 && !game.reward.used;
}

function checkCrystalRule(game) {
  if (!game.crystalRule) return;
  let action;
  try {
    if (typeof game.crystalRule !== 'function') throw new Error();
    action = game.crystalRule(game.collected);
    if (action !== undefined && action !== 'shield' && action !== 'heal') {
      game.ruleWarning = 'Правило в student/rules.js может вернуть "shield" или "heal" в кавычках. Пока условие не выполнено — ничего не возвращай.';
      return;
    }
    game.ruleWarning = '';
  } catch {
    game.ruleWarning = 'Не удалось выполнить student/rules.js. Проверь имя crystals, кавычки у команды и запись условия. Остров сохранён.';
    return;
  }
  if (action === undefined) return;
  const p = game.player;
  // Повтор решает ученическое условие. Уже надетый щит не складывается и не перезапускается.
  if (action === 'shield' && p.shield) return;
  Object.assign(game.reward, { used: true, action, at: game.collected, count: game.reward.count + 1 });
  if (action === 'shield') {
    p.shield = true; p.shieldRewardId = game.reward.count;
  }
  const healed = action === 'heal' ? Math.max(0, Math.min(40, game.config.playerHealth - p.health)) : 0;
  p.health += healed;
  burst(game, p.x, p.y - 18, action === 'shield' ? '#80deff' : '#a8ffbd', 24);
  game.texts.push({ x: p.x, y: p.y - 52, text: action === 'shield' ? 'ЩИТ СОЗДАН!' : healed ? `+${healed} здоровья` : 'Здоровье полное', life: 2, color: action === 'shield' ? '#a3eaff' : '#adffc4' });
  game.events.push({ type: action, reward: { id: game.reward.count, action, at: game.collected, fromStart: game.reward.fromStart, blocked: false } });
}
export function startGame(game) { if (game.status === 'ready' || game.status === 'paused') game.status = 'playing'; }
export function togglePause(game) {
  if (game.status === 'playing') game.status = 'paused';
  else if (game.status === 'paused') game.status = 'playing';
}
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export function applyConfig(game, raw) {
  const { config, warnings } = validateConfig(raw);
  const changes = Object.keys(config).filter(key => config[key] !== game.config[key]);
  const portalWasOpen = game.collected >= game.config.crystalsToWin;
  game.config = config; game.warnings = warnings;
  if (changes.includes('playerHealth')) game.player.health = config.playerHealth;
  if (!portalWasOpen && game.collected >= config.crystalsToWin) game.events.push('portal');
  return changes;
}

// Осколки: side = −1 или 1 — веером вверх в эту сторону (искры и щепки от коры летят к герою);
// side = 0 — разлетаются по ширине spread и падают (пыль удара, отвалившиеся пластины коры).
function chips(game, x, y, side, color, count, size, spread) {
  for (let i = 0; i < count; i++) {
    const u = count > 1 ? i / (count - 1) - 0.5 : 0, speed = 50 + (i % 3) * 30;
    if (side) {
      const a = (side > 0 ? -0.6 : Math.PI + 0.6) + u * 1.6;
      game.particles.push({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 30, life: 0.7, color, size });
    } else game.particles.push({ x: x + u * spread, y, vx: u * 70, vy: -30 - (i % 2) * 25, life: 0.8, color, size });
  }
}
function burst(game, x, y, color, count = 12) {
  for (let i = 0; i < count; i++) {
    const a = i / count * Math.PI * 2;
    const speed = 25 + (i % 4) * 17;
    game.particles.push({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 20, life: 0.7, color });
  }
}

export function collectCrystal(game, crystal) {
  if (game.status !== 'playing' || crystal.taken) return;
  crystal.taken = true;
  game.collected++;
  game.score += game.config.crystalPoints;
  burst(game, crystal.x, crystal.y, '#a4ffdf');
  game.texts.push({ x: crystal.x, y: crystal.y - 20, text: `+${game.config.crystalPoints}`, life: 1.1, color: '#c5ffe8' });
  game.events.push('collect');
  checkCrystalRule(game);
  if (game.collected === game.config.crystalsToWin) game.events.push('portal');
}

// Вернёт true, если удар достал героя (щит тоже считается: он принял удар).
export function damagePlayer(game, amount) {
  if (game.status !== 'playing' || game.player.invincible > 0 || game.dashTime > 0) return false;
  if (game.player.shield) {
    game.player.shield = false;
    game.player.invincible = 1.2;
    burst(game, game.player.x, game.player.y - 18, '#80deff', 18);
    game.texts.push({ x: game.player.x, y: game.player.y - 50, text: 'Щит принял удар', life: 1.5, color: '#a3eaff' });
    game.events.push({ type: 'shield-break', rewardId: game.player.shieldRewardId });
    game.player.shieldRewardId = null;
    return true;
  }
  game.player.health = Math.max(0, game.player.health - amount);
  game.player.invincible = 1.2;
  game.shake = 0.22;
  game.damageFlash = 0.35;
  burst(game, game.player.x, game.player.y, '#ff967e', 8);
  game.events.push('damage');
  if (game.player.health === 0) { game.status = 'lost'; game.events.push('lost'); }
  return true;
}
// Удар отбрасывает героя плавно: скорость гаснет за 0,2 секунды, деревья и вода не пропускают.
function knockHero(game, from, push) {
  const p = game.player, d = distance(p, from) || 1, v = push * 2 / KNOCK_TIME;
  p.knock = { x: (p.x - from.x) / d * v, y: (p.y - from.y) / d * v, t: KNOCK_TIME };
}
// Удар босса по герою: урон, число над героем, отлёт. Вернёт true, если удар достал.
function strikeHero(game, from, amount, push, color) {
  const p = game.player, before = p.health;
  if (!damagePlayer(game, amount)) return false;
  knockHero(game, from, push);
  if (p.health < before) game.texts.push({ x: p.x, y: p.y - 46, text: `-${before - p.health}`, life: 1.1, color });
  return true;
}
// Удар прошёл рядом с героем: «мимо!», а если спас рывок — «увернулся!». Далёкий промах молчит.
function missNear(game, zone, dodged) {
  const p = game.player;
  if (distance(p, zone) >= zone.r + 50) return;
  game.texts.push({ x: p.x, y: p.y - 50, text: dodged ? 'увернулся!' : 'мимо!', life: 1, color: dodged ? '#e6ffc8' : '#e8eedc' });
  game.events.push('boss-miss');
}
// След удара на земле: волна, трещины или следы клыков. Рисуется в своей области и тает.
function slamMark(game, kind, zone) {
  game.slams.push({ kind, x: zone.x, y: zone.y, r: zone.r, life: 0.6, max: 0.6, area: game.area });
}

export function updateGame(game, input, delta) {
  if (!Number.isFinite(delta) || game.status !== 'playing') return;
  const dt = Math.min(Math.max(delta, 0), 0.05);
  // Подшаги проверяют подбор и урон: на скорости 50 нельзя проскочить кристалл.
  const steps = Math.min(96, Math.max(1, Math.ceil(Math.max(game.config.playerSpeed * 2.8, game.config.monsterSpeed) * 60 * dt / 10)));
  for (let i = 0; i < steps && game.status === 'playing'; i++) stepGame(game, input, dt / steps);
}

function stepGame(game, input, dt) {
  if (game.status !== 'playing') return;
  game.time += dt;
  setArea(game.area); syncTrail(game);
  const forest = game.area === 'forest';
  for (const key of ['pulse', 'pulseCooldown', 'dashCooldown', 'dashTime', 'shake', 'damageFlash']) game[key] = Math.max(0, game[key] - dt);
  const p = game.player;
  p.invincible = Math.max(0, p.invincible - dt);
  p.webbed = Math.max(0, p.webbed - dt);
  if (p.knock) { const step = Math.min(dt, p.knock.t), k = (p.knock.t - step / 2) / KNOCK_TIME; moveBody(p, p.knock.x * k * step, p.knock.y * k * step); p.knock.t -= step; if (p.knock.t <= 0) p.knock = null; }
  let x = Number(input.right || false) - Number(input.left || false);
  let y = Number(input.down || false) - Number(input.up || false);
  const magnitude = Math.hypot(x, y);
  if (magnitude) { x /= magnitude; y /= magnitude; }
  p.moving = magnitude > 0;
  if (x) p.facing = Math.sign(x);

  if (input.dash && game.dashCooldown === 0 && magnitude) {
    game.dashTime = 0.17;
    game.dashCooldown = 2;
    game.dashDirection = { x, y };
    burst(game, p.x, p.y, '#d4f89b', 6);
    game.events.push('dash');
    // Рывок рвёт паутину паука.
    if (p.webbed > 0) { p.webbed = 0; game.texts.push({ x: p.x, y: p.y - 50, text: 'Вырвался!', life: 1.2, color: '#e9f1f4' }); }
  }
  if (magnitude) p.aim = { x, y };
  if (game.pack) game.pack.cooldown = Math.max(0, game.pack.cooldown - dt);
  if (input.pulse && game.pack && packPulse(game)) { /* урок 06: в руке не оружие — бросок бомбы, зелье или подсказка */ }
  else if (input.pulse && game.pulseCooldown === 0) {
    const stats = weaponStats(game);
    game.pulse = 0.38;
    game.pulseCooldown = stats.cooldown;
    game.pulseHits = [];
    game.pulseWeapon = armed(game) ? game.weapon : null;
    game.events.push(game.pulseWeapon ? { type: 'pulse', weapon: game.pulseWeapon } : 'pulse');
    // Оружие из кузницы отличается на вид: топор рубит с щепками, молот сотрясает землю.
    if (game.pulseWeapon === 'axe') burst(game, p.x + p.facing * 30, p.y + 2, '#8a6a3a', 8);
    if (game.pulseWeapon === 'hammer') { game.shake = Math.max(game.shake, 0.14); burst(game, p.x, p.y + 4, '#c9b98a', 12); }
    if (game.rack.spark) burst(game, p.x + p.facing * 20, p.y - 16, '#ffe08a', 10);
    if (forest) { hitTreant(game, stats); hitTrail(game, stats); }
    else {
      for (const m of game.monsters) if (!m.dead && distance(p, m) < stats.reach) {
        m.stun = 2.2 * stats.stun;
        shove(m, p, stats.push);
        burst(game, m.x, m.y, '#d9ffae', 6);
        if (m.maxHealth) hurtMonster(game, m);
      }
      hitGuardian(game, stats);
      hitSpider(game, stats);
      hitDummy(game, stats);
    }
  }
  if (!forest) { receiveWeapons(game); tickForge(game, dt); }
  if (game.dashTime > 0) {
    x = game.dashDirection.x; y = game.dashDirection.y;
  }
  const speed = game.config.playerSpeed * 60 * (game.dashTime > 0 ? 2.8 : p.webbed > 0 ? SPIDER.webbedSlow : 1);
  moveBody(p, x * speed * dt, y * speed * dt);
  // В лесу живут только Древень и фонари: остров ждёт возвращения героя таким, каким он его оставил.
  if (forest) { updateForest(game, dt); updateEffects(game, dt); return; }

  for (const c of game.crystals) if (!c.taken && distance(p, c) < 23) collectCrystal(game, c);
  for (const m of game.monsters) {
    if (m.dead) {
      m.respawn -= dt;
      if (m.respawn <= 0) Object.assign(m, { dead: false, x: m.home.x, y: m.home.y, health: m.maxHealth, stun: 1, shove: null });
      continue;
    }
    tickShove(m, dt, moveBody);
    m.squash = Math.max(0, (m.squash ?? 0) - dt);
    m.stun = Math.max(0, m.stun - dt);
    if (m.stun > 0) continue;
    const d = distance(p, m);
    // Во дворе кузницы перемирие: герой спокойно пишет функции и бьёт манекен.
    const truce = inForgeYard(p);
    const chasing = d < 145 && !truce;
    m.chasing = chasing;
    const target = chasing ? p : {
      x: m.home.x + Math.cos(game.time * 0.6 + m.phase) * 38,
      y: m.home.y + Math.sin(game.time * 0.7 + m.phase) * 32,
    };
    const td = distance(m, target);
    // Вплотную к герою слизень не лезет на него, а ждёт: касание и так ранит.
    if (td > 3 && !(chasing && td < p.radius + m.radius)) {
      const typeSpeed = m.type === 'beetle' ? 1.4 : 1;
      const s = game.config.monsterSpeed * typeSpeed * 60 * (chasing ? 0.8 : 0.32) * dt;
      moveBody(m, (target.x - m.x) / td * s, (target.y - m.y) / td * s);
    }
    // Касание ранит. Слизень плюхается и отскакивает плавно, герой отлетает; пока герой мигает, никто не дёргается.
    if (!truce && distance(p, m) < p.radius + m.radius + 2 && damagePlayer(game, 20)) {
      shove(m, p, 20, 0.25); knockHero(game, m, 14); m.squash = 0.3;
    }
  }
  updateGuardian(game, dt);
  updateSpider(game, dt);
  if (game.secret && !game.secret.taken && distance(p, game.secret) < 26) takeSecret(game);
  if (game.status === 'playing' && game.collected >= game.config.crystalsToWin && distance(p, portal) < 30) {
    game.status = 'won'; game.events.push('won');
    burst(game, p.x, p.y, '#d7ff9e', 40);
  }
  if (game.gateOpen && distance(p, FORGE_SITE.gate) < 34) enterForest(game);
  updateEffects(game, dt);
}
function updateEffects(game, dt) {
  for (const part of game.particles) {
    part.x += part.vx * dt; part.y += part.vy * dt; part.vy += (part.float ? -12 : 55) * dt; part.life -= dt;
  }
  game.particles = game.particles.filter(part => part.life > 0);
  for (const label of game.texts) { label.y -= dt * 22; label.life -= dt; }
  game.texts = game.texts.filter(label => label.life > 0);
  for (const mark of game.slams) mark.life -= dt;
  game.slams = game.slams.filter(mark => mark.life > 0);
  updateSwarm(game, dt);
}

// Манекен у кузницы не бьёт в ответ: удар по нему вызывает функцию ученика onHit и показывает её ответ.
function hitDummy(game, stats) {
  const d = game.dummy, p = game.player;
  if (!d || distance(p, d) >= Math.max(64, stats.reach - 16)) return;
  d.wobble = 0.5;
  game.pulseHits.push({ x: d.x, y: d.y - 20 });
  burst(game, d.x, d.y - 16, '#e8d79a', 8);
  const fn = game.forgeFunctions?.onHit;
  let value, failed = false;
  if (fn) {
    try { value = fn(pulseDamage(game)); }
    catch (error) { failed = true; game.dummyWarning = `Не удалось выполнить onHit в student/forge.js: ${explainCall(error)}`; }
  }
  if (fn && !failed) { game.dummyWarning = ''; d.returns.push(value); if (d.returns.length > 20) d.returns.shift(); }
  const shown = !fn || value === undefined ? '…' : failed ? 'ошибка' : describeShort(value);
  game.texts.push({ x: d.x, y: d.y - 46, text: shown, life: 1.4, color: shown === '…' || failed ? '#d8dccf' : '#ffe7a3' });
  game.events.push({ type: 'dummy-hit', value, missing: !fn, failed });
}
// Кузнец выдаёт оружие при первой встрече: до этого удар — обычный импульс.
function receiveWeapons(game) {
  const s = game.smith;
  if (!s || game.weaponsReceived || distance(game.player, s) >= 64) return;
  game.weaponsReceived = true; s.strike = 0.45;
  burst(game, s.x, s.y - 30, '#ffe28a', 24);
  game.texts.push({ x: s.x, y: s.y - 66, text: 'Держи: меч, топор, молот!', life: 2.4, color: '#ffe7a3' });
  game.events.push('weapons-received');
}
// Жизнь кузницы: перековка, замах кузнеца, качание манекена и строки проверки. Идёт только пока игра идёт.
export function tickForge(game, dt) {
  const s = game.smith, d = game.dummy;
  if (!s) return;
  const job = game.forging;
  if (job) {
    if (!job.started) { job.started = true; game.events.push({ type: 'forging' }); }
    job.time += dt;
    if (job.time >= job.nextStrike && job.time < job.duration - 0.35) {
      job.nextStrike += 0.38; s.strike = 0.38;
      burst(game, FORGE_SITE.anvil.x, FORGE_SITE.anvil.y - 18, '#ffd36e', 10);
      game.events.push({ type: 'anvil', ok: true });
    }
    if (job.time >= job.duration) finishForging(game);
  }
  s.strike = Math.max(0, s.strike - dt); s.celebrate = Math.max(0, s.celebrate - dt);
  if (s.celebrate === 0 && s.mood === 'happy') s.mood = 'idle';
  d.wobble = Math.max(0, d.wobble - dt);
  if (!game.trials.length) return;
  game.trialTimer -= dt;
  if (game.trialTimer > 0) return;
  const row = game.trials.shift();
  game.trialTimer = 0.65; s.strike = 0.3; d.wobble = 0.35;
  burst(game, FORGE_SITE.anvil.x, FORGE_SITE.anvil.y - 18, row.ok ? '#ffd36e' : '#ff7a5a', 6);
  game.texts.push({ x: d.x, y: d.y - 46, text: row.text, life: 1.7, color: row.ok ? '#c8ffb0' : '#ff9c8a' });
}

function hitGuardian(game, stats = PULSE_STATS) {
  const g = game.guardian, p = game.player;
  if (!g || g.defeated || distance(p, g) >= stats.reach + g.radius) return;
  const damage = pulseDamage(game);
  game.pulseHits.push({ x: g.x, y: g.y - 22 * g.size });
  g.health = Math.max(0, g.health - damage); g.hits++; g.flash = 0.2;
  g.stun = game.guardianSettings.guardianStunnable ? (g.rage ? 0.5 : 0.9) * stats.stun : 0;
  // Оглушение сбивает замах: удар в нужный момент спасает. Неоглушаемый хранитель доводит удар до конца.
  if (g.stun > 0 && g.attack) {
    if (g.attack.phase === 'windup') game.texts.push({ x: g.x, y: g.y - 40 * g.size - 28, text: 'замах сбит!', life: 1.2, color: '#f6e2a3' });
    g.attack = null; g.attackCooldown = 0.3;
  }
  shove(g, p, 24 * stats.push / PULSE_STATS.push);
  burst(game, g.x, g.y - 20 * g.size, '#ffd27a', 10);
  game.texts.push({ x: g.x, y: g.y - 40 * g.size - 12, text: damage ? `-${damage}` : '0 урона', life: 1.2, color: damage ? '#ffb27a' : '#d8dccf' });
  game.events.push({ type: 'guardian-hit', hits: g.hits, health: g.health });
  if (g.health > 0) { checkGuardianMood(game); return; }
  g.defeated = true;
  burst(game, g.x, g.y - 20 * g.size, '#ffe28a', 40);
  game.texts.push({ x: g.x, y: g.y - 40 * g.size - 30, text: `${g.name} побеждён!`, life: 2.2, color: '#ffe7a3' });
  game.secret = { x: g.x, y: g.y, taken: false };
  game.events.push({ type: 'guardian-defeated', hits: g.hits });
}

function updateGuardian(game, dt) {
  const g = game.guardian, p = game.player;
  if (!g || g.defeated) return;
  g.flash = Math.max(0, g.flash - dt);
  // Регенерация копит доли здоровья и прибавляет целые единицы, не выше полного запаса.
  const regen = game.guardianSettings.guardianRegen;
  if (regen > 0 && g.health < g.maxHealth) {
    g.regenPool += regen * dt;
    const healed = Math.min(Math.floor(g.regenPool), g.maxHealth - g.health);
    if (healed > 0) { g.health += healed; g.regenPool -= healed; checkGuardianMood(game); }
  } else g.regenPool = 0;
  tickShove(g, dt, moveGuardian);
  g.attackCooldown = Math.max(0, (g.attackCooldown ?? 0) - dt);
  g.stun = Math.max(0, g.stun - dt);
  if (g.stun > 0) return;
  // Хранитель защищает своё логово: преследует рядом с ним и возвращается обратно.
  g.chasing = distance(p, g) < 130 && distance(p, g.home) < 190;
  if (g.attack) { guardianAttack(game, g, dt); return; }
  const target = g.chasing ? p : { x: g.home.x + Math.cos(game.time * 0.5 + g.phase) * 24, y: g.home.y + Math.sin(game.time * 0.5 + g.phase) * 18 };
  const td = distance(g, target), reach = p.radius + g.radius;
  if (td > 3 && !(g.chasing && td < reach)) {
    const s = game.config.monsterSpeed * 0.75 * (g.rage ? 1.7 : 1) * 60 * (g.chasing ? 0.8 : 0.3) * dt;
    moveGuardian(g, (target.x - g.x) / td * s, (target.y - g.y) / td * s);
  }
  // Подошёл вплотную — замах: подпрыгивает, поднимает кулаки и бьёт о землю. Круг показывает, куда дойдёт волна.
  if (g.chasing && g.attackCooldown === 0 && distance(p, g) < reach + 10) {
    beginAttack(g, g.rage ? ATTACKS.guardianRage : ATTACKS.guardian, guardianZone(g, p));
    game.events.push('guardian-windup');
  }
}
const guardianZone = (g, p) => {
  const d = distance(p, g) || 1, lean = Math.min(10, d * 0.5);
  return { x: g.x + (p.x - g.x) / d * lean, y: g.y + (p.y - g.y) / d * lean, r: g.radius + 26 };
};
// Удар о землю: урон задаёт ученик — guardianDamage обычно, rageDamage в ярости.
function guardianAttack(game, g, dt) {
  const p = game.player, a = g.attack;
  if (aiming(a)) a.zone = guardianZone(g, p);
  if (tickAttack(g, dt) !== 'strike') return;
  game.shake = Math.max(game.shake, 0.12);
  slamMark(game, 'guardian', a.zone);
  const palette = { stone: '#9a9ab8', red: '#c0605a', blue: '#6d8fd0', green: '#6db07a', gold: '#d4b15a', purple: '#9a6dc0' };
  burst(game, a.zone.x, a.zone.y, g.rage ? '#ff9a7a' : palette[g.color] ?? '#b8b2a0', 14);
  game.events.push('guardian-slam');
  const inside = inZone(a.zone, p);
  if (inside && game.dashTime === 0) strikeHero(game, g, g.rage ? game.guardianSettings.rageDamage : game.guardianSettings.guardianDamage, a.style.push, g.rage ? '#ff8f7a' : '#ffc0a8');
  else missNear(game, a.zone, game.dashTime > 0);
}

// Паук у ворот: панцирь режет урон меча вдвое, оглушается коротко, рвётся к герою рывком и плюётся паутиной.
function hitSpider(game, stats) {
  const s = game.spider, p = game.player;
  if (!s || s.defeated || distance(p, s) >= stats.reach + s.radius) return;
  const raw = pulseDamage(game), weapon = game.pulseWeapon, damage = spiderDamage(raw, weapon);
  game.pulseHits.push({ x: s.x, y: s.y - 14 });
  s.health = Math.max(0, s.health - damage); s.hits++; s.flash = 0.2;
  // Удар всегда оглушает паука: сбивает и присед перед рывком, и укус на дыбах.
  if (s.attack?.phase === 'windup' || s.crouch > 0) game.texts.push({ x: s.x, y: s.y - 60, text: 'укус сбит!', life: 1.2, color: '#f6e2a3' });
  s.stun = (weapon === 'hammer' ? 0.8 : 0.4) * stats.stun; s.lunge = 0; s.crouch = 0; s.attack = null;
  shove(s, p, 18 * stats.push / PULSE_STATS.push);
  burst(game, s.x, s.y - 12, '#c9a6ff', 10);
  const glanced = damage < raw;
  game.texts.push({ x: s.x, y: s.y - 44, text: damage ? `-${damage}${glanced ? ' · панцирь' : ''}` : 'панцирь', life: 1.2, color: glanced ? '#d8dccf' : '#ffb27a' });
  game.events.push({ type: 'spider-hit', hits: s.hits, health: s.health, damage, weapon });
  if (s.health > 0) return;
  s.defeated = true; s.respawn = SPIDER.respawn;
  burst(game, s.x, s.y - 12, '#c9a6ff', 36);
  game.texts.push({ x: s.x, y: s.y - 56, text: 'Паук побеждён!', life: 2.2, color: '#e9dcff' });
  if (!game.gateKey) {
    game.gateKey = true;
    game.texts.push({ x: s.x, y: s.y - 76, text: 'Ключ от ворот! Пригодится в лесу', life: 2.8, color: '#ffe7a3' });
    game.events.push('gate-key');
  }
  game.events.push({ type: 'spider-defeated', hits: s.hits });
}
function updateSpider(game, dt) {
  const s = game.spider, p = game.player;
  if (!s) return;
  if (s.defeated) {
    // Паук возвращается к воротам через 25 секунд: бой можно повторить с другим оружием.
    s.respawn -= dt;
    if (s.respawn <= 0) Object.assign(s, { defeated: false, health: s.maxHealth, hits: 0, x: s.home.x, y: s.home.y, stun: 1, lungeCooldown: 1.5, webCooldown: 3, attack: null, crouch: 0, shove: null });
    return;
  }
  s.flash = Math.max(0, s.flash - dt); s.lungeCooldown = Math.max(0, s.lungeCooldown - dt); s.webCooldown = Math.max(0, s.webCooldown - dt);
  s.attackCooldown = Math.max(0, (s.attackCooldown ?? 0) - dt);
  tickShove(s, dt, moveGuardian);
  s.stun = Math.max(0, s.stun - dt);
  if (s.stun > 0) return;
  const d = distance(p, s), bite = p.radius + s.radius + 12;
  s.chasing = d < SPIDER.sight && distance(p, s.home) < SPIDER.territory + 40;
  if (s.chasing && !s.lunge && Math.abs(p.x - s.x) > 4) s.facing = p.x > s.x ? 1 : -1;
  if (s.attack) spiderBite(game, s, dt);
  else if (s.crouch > 0) {
    // Присел и прицелился: рывок летит туда, где герой стоял в конце приседа.
    s.crouch = Math.max(0, s.crouch - dt);
    if (s.crouch === 0) { s.lunge = SPIDER.lungeTime; s.lungeDirection = { x: (p.x - s.x) / (d || 1), y: (p.y - s.y) / (d || 1) }; }
  } else if (s.lunge > 0) {
    s.lunge = Math.max(0, s.lunge - dt);
    const v = game.config.monsterSpeed * SPIDER.lungeSpeed * 60 * dt;
    moveGuardian(s, s.lungeDirection.x * v, s.lungeDirection.y * v);
    // Рывок долетел до героя — кусает сразу: присед и был замахом.
    if (distance(p, s) < bite) { s.lunge = 0; beginAttack(s, { ...ATTACKS.spider, windup: 0.06 }, spiderZone(s, p)); }
  } else if (s.chasing) {
    if (s.attackCooldown === 0 && d < bite) { beginAttack(s, ATTACKS.spider, spiderZone(s, p)); game.events.push('spider-rear'); }
    else if (s.lungeCooldown === 0 && d < SPIDER.lungeRange && d > 60) {
      s.crouch = ATTACKS.spider.crouch; s.lungeCooldown = SPIDER.lungeCooldown;
      game.events.push('spider-lunge');
    } else {
      const v = game.config.monsterSpeed * 1.1 * 60 * 0.8 * dt;
      if (d > p.radius + s.radius) moveGuardian(s, (p.x - s.x) / d * v, (p.y - s.y) / d * v);
    }
    if (s.webCooldown === 0 && d < SPIDER.webRange && d > 60 && !s.crouch) {
      s.webCooldown = SPIDER.webCooldown;
      game.webs.push({ x: s.x, y: s.y - 10, vx: (p.x - s.x) / d * SPIDER.webSpeed, vy: (p.y - 10 - s.y) / d * SPIDER.webSpeed, life: 1.4 });
      game.events.push('web');
    }
  } else {
    const target = { x: s.home.x + Math.cos(game.time * 0.7 + s.phase) * 30, y: s.home.y + Math.sin(game.time * 0.9 + s.phase) * 22 };
    const td = distance(s, target);
    if (td > 3) { const v = game.config.monsterSpeed * 60 * 0.3 * dt; moveGuardian(s, (target.x - s.x) / td * v, (target.y - s.y) / td * v); }
  }
  for (const web of game.webs) {
    web.x += web.vx * dt; web.y += web.vy * dt; web.life -= dt;
    if (web.life > 0 && Math.hypot(web.x - p.x, web.y - (p.y - 10)) < 16 && game.dashTime === 0) {
      web.life = 0;
      if (p.webbed === 0) game.texts.push({ x: p.x, y: p.y - 52, text: 'Паутина! Shift — вырваться', life: 1.6, color: '#e9f1f4' });
      p.webbed = SPIDER.webbedTime;
      game.events.push('webbed');
    }
  }
  game.webs = game.webs.filter(web => web.life > 0);
}

const spiderZone = (s, p) => {
  const d = distance(p, s) || 1, lean = Math.min(14, d * 0.6);
  return { x: s.x + (p.x - s.x) / d * lean, y: s.y + (p.y - s.y) / d * lean, r: 24 };
};
// Укус: встал на дыбы, щёлкнул клыками и отбегает назад — паук бьёт и уходит, а не толкается.
function spiderBite(game, s, dt) {
  const p = game.player, a = s.attack;
  if (aiming(a)) a.zone = spiderZone(s, p);
  if (a.phase === 'recover') {
    const d = distance(p, s) || 1, v = 110 * dt * (1 - a.t / a.recover);
    moveGuardian(s, (s.x - p.x) / d * v, (s.y - p.y) / d * v);
  }
  if (tickAttack(s, dt) !== 'strike') return;
  game.events.push('spider-bite');
  const inside = inZone(a.zone, p);
  if (inside && game.dashTime === 0) { if (strikeHero(game, s, SPIDER.damage, a.style.push, '#d9b8ff')) slamMark(game, 'bite', { x: p.x, y: p.y, r: 16 }); }
  else missNear(game, a.zone, game.dashTime > 0);
}

// Урок 04: лес. Сохранение student/forest.js зажигает фонари и открывает ворота; Древень ждёт на поляне.
export function setForest(game, raw) {
  const { settings, warnings } = validateForest(raw);
  const forestFunctions = Object.fromEntries(Object.entries(raw || {}).filter(([, value]) => typeof value === 'function'));
  Object.assign(game, { forestModule: raw, forestSettings: settings, forestWarnings: warnings, forestFunctions, phaseWarning: '', gateOpen: true, lanterns: lanternsFrom(settings) });
  // Ворота открыты: паук урока 03 больше не стережёт их, путь в лес свободен.
  game.spider = null; game.webs = []; game.player.webbed = 0;
  // В уроке 06 Древень повержен: сохранение student/forest.js его не возвращает.
  if (!game.pack) game.treant ??= spawnTreant();
  updateTreantPhase(game, { announce: false });
  if (game.treant) game.treant.says = saysFor(game.forestFunctions, game.treant.phase);
  return warnings;
}
export function removeForest(game) {
  if (game.area === 'forest') leaveForest(game, { quiet: true });
  removeArtifact(game);
  Object.assign(game, { forestModule: null, forestSettings: null, forestWarnings: [], forestFunctions: null, lanterns: [], treant: null, phaseWarning: '', gateOpen: false, forestGlow: 0 });
  if (game.forgeSettings) game.spider ??= spawnSpider();
}
export function enterForest(game, { quiet = false } = {}) {
  game.area = 'forest'; setArea('forest');
  Object.assign(game.player, { x: FOREST_ENTRY.x, y: FOREST_ENTRY.y, facing: 1, webbed: 0 });
  game.webs = []; game.pulse = 0; game.dashTime = 0; game.player.knock = null;
  game.safeTime = 0; game.safeReported = false; game.inWorkshop = false;
  if (game.treant) Object.assign(game.treant, { chasing: false, waiting: false, attack: null, shove: null });
  if (quiet) return;
  game.forestVisits++;
  game.texts.push({ x: FOREST_ENTRY.x + 70, y: FOREST_ENTRY.y - 44, text: game.pack ? 'Лес. Древень повержен: за пнём — проход' : 'Лес. Спасение — в свете фонарей', life: 3, color: '#dff5c8' });
  game.events.push('forest-enter');
}
export function leaveForest(game, { quiet = false } = {}) {
  game.area = 'island'; setArea('island'); game.player.knock = null;
  if (game.treant) Object.assign(game.treant, { chasing: false, waiting: false, attack: null, shove: null });
  Object.assign(game.player, { x: FORGE_SITE.gate.x - 48, y: FORGE_SITE.gate.y + 6, facing: -1 });
  if (!quiet) game.events.push('forest-leave');
}
export const playerInLight = game => game.area === 'forest' && inLight(activeLights(game), game.player);
// Свет леса: три фонаря и, в уроке 05, лампа мастерской. В свете Древень не нападает и из света не бьют.
export const activeLights = game => [...game.lanterns, ...(game.workshop ? [game.workshop.light] : []), ...(game.pack ? [game.pack.light] : [])];

// Урок 05: мастерская. Сохранение student/artifact.js собирает рой заново по объекту ученика; Древень обрастает корой.
export function setArtifact(game, raw) {
  const { settings, status, warnings, errors } = validateArtifact(raw);
  const artifactFunctions = Object.fromEntries(Object.entries(raw || {}).filter(([, value]) => typeof value === 'function'));
  Object.assign(game, { artifactModule: raw, artifactSettings: settings, artifactStatus: status, artifactWarnings: warnings, artifactFunctions, swarmWarning: '' });
  game.workshop ??= { ...WORKSHOP, light: { key: 'workshop', ...WORKSHOP.lamp, radius: WORKSHOP_LIGHT, name: 'Лампа мастерской' } };
  setWorkshopOpen(true);
  if (!game.forestCrystals.length) game.forestCrystals = FOREST_CRYSTALS.map((p, id) => ({ ...p, id, taken: false, respawn: 0 }));
  if (game.treant) { game.treant.bark = true; game.treant.burning ??= 0; game.treant.barkFlash ??= 0; }
  game.swarm = settings ? { item: { ...settings }, max: SWARM_MAX, label: '', flights: [], stingTimer: STING_INTERVAL, dart: 0, scatter: 0, lastSting: 0 } : null;
  if (!game.swarm) game.swarmReceived = false;
  relabelSwarm(game);
  return { warnings, errors, status };
}
export function removeArtifact(game) {
  Object.assign(game, { artifactModule: null, artifactSettings: null, artifactStatus: 'missing', artifactWarnings: [], artifactFunctions: null, workshop: null, forestCrystals: [], swarm: null, swarmReceived: false, swarmWarning: '', inWorkshop: false });
  if (game.treant) { game.treant.bark = false; game.treant.burning = 0; }
  setWorkshopOpen(false);
}
function relabelSwarm(game) {
  const s = game.swarm; if (!s) return;
  const { text, warning } = labelFor(game.artifactFunctions, s.item);
  s.label = text; if (warning) game.swarmWarning = warning;
}
export const swarmActive = game => Boolean(game.swarm && game.swarmReceived);
// Герой зашёл в мастерскую: банка со светлячками на верстаке открывается, рой летит к герою. Без объекта банка пуста.
export function enterWorkshop(game) {
  game.workshopVisits++;
  const door = WORKSHOP.door;
  if (!game.swarm) {
    game.texts.push({ x: door.x, y: door.y - 60, text: 'Банка пуста: напиши объект swarm', life: 2.4, color: '#f3dcae' });
    game.events.push({ type: 'workshop-enter', swarm: false });
    return;
  }
  if (!game.swarmReceived) {
    game.swarmReceived = true;
    const [color] = colorOf(game.swarm.item.color);
    burst(game, WORKSHOP.bench.x, WORKSHOP.bench.y - 20, color, 30);
    for (let i = 0; i < game.swarm.item.count; i++) game.swarm.flights.push({ x: WORKSHOP.bench.x, y: WORKSHOP.bench.y - 22, t: -i * 0.12, duration: 0.8, color });
    game.texts.push({ x: door.x, y: door.y - 60, text: `${game.swarm.item.name} — твои!`, life: 2.4, color });
    game.events.push({ type: 'swarm-received', name: game.swarm.item.name, count: game.swarm.item.count });
  }
  game.events.push({ type: 'workshop-enter', swarm: true });
}
function takeForestCrystal(game, crystal) {
  crystal.taken = true; crystal.respawn = CRYSTAL_RESPAWN;
  game.score += CRYSTAL_REWARD;
  burst(game, crystal.x, crystal.y, '#a4ffdf');
  game.texts.push({ x: crystal.x, y: crystal.y - 20, text: `+${CRYSTAL_REWARD}`, life: 1.1, color: '#c5ffe8' });
  game.events.push({ type: 'forest-crystal', id: crystal.id });
  joinSwarm(game, crystal);
}
// Кристалл леса зовёт onCrystal(swarm): новый светлячок летит от кристалла к герою. Предел ставит ученик; запасной — игра.
export function joinSwarm(game, source) {
  if (!swarmActive(game)) return;
  const s = game.swarm, p = game.player, before = s.item.count;
  const result = joinFor(game.artifactFunctions, s.item);
  if (result.missing) {
    game.swarmWarning = 'Рой не растёт: игра ждёт функцию onCrystal(swarm) в student/artifact.js.';
    game.texts.push({ x: p.x, y: p.y - 56, text: 'нужна onCrystal', life: 1.3, color: '#d8dccf' });
    game.events.push({ type: 'swarm-join', count: before, changed: false, missing: true });
    return;
  }
  if (result.warning) { game.swarmWarning = result.warning; game.events.push({ type: 'swarm-join', count: before, changed: false, failed: true }); return; }
  game.swarmWarning = '';
  s.item = result.item;
  const [color] = colorOf(s.item.color);
  if (result.changed) {
    s.flights.push({ x: source.x, y: source.y - 15, t: 0, duration: 0.7, color });
    game.texts.push({ x: p.x, y: p.y - 56, text: `✦ ${s.item.count}`, life: 1.2, color });
  } else {
    game.texts.push({ x: p.x, y: p.y - 56, text: result.capped ? `рой полон · предел игры ${SWARM_MAX}` : 'рой полон', life: 1.4, color: '#d8dccf' });
    game.events.push({ type: 'swarm-full', count: s.item.count, byGame: Boolean(result.capped) });
  }
  relabelSwarm(game);
  if (result.changed) game.events.push({ type: 'swarm-join', count: s.item.count, changed: true });
}
// Удар Древня по герою стряхивает рой: светлячки разлетаются, onShake(swarm) решает, сколько потеряно.
export function shakeSwarm(game) {
  if (!swarmActive(game)) return;
  const s = game.swarm, p = game.player, before = s.item.count;
  s.scatter = 1.2;
  const result = shakeFor(game.artifactFunctions, s.item);
  if (result.missing) { game.events.push({ type: 'swarm-shake', count: before, lost: 0 }); return; }
  if (result.warning) { game.swarmWarning = result.warning; game.events.push({ type: 'swarm-shake', count: before, lost: 0 }); return; }
  s.item = result.item; relabelSwarm(game);
  const lost = before - s.item.count;
  if (lost > 0) { const [color] = colorOf(s.item.color); burst(game, p.x, p.y - 24, color, 12); game.texts.push({ x: p.x, y: p.y - 62, text: `−${lost} ✦`, life: 1.3, color }); }
  game.events.push({ type: 'swarm-shake', count: s.item.count, lost });
}
// Рой жалит Древня раз в секунду, пока тот рядом: урон считает stingDamage(swarm), огонь коры решает canBurn(swarm).
function updateSting(game, dt) {
  const s = game.swarm, t = game.treant, p = game.player;
  if (!swarmActive(game) || !t || t.defeated) return;
  const near = distance(p, t) < STING_RANGE + t.radius * PHASE_STATS[t.phase].scale;
  if (!near || s.item.count <= 0 || s.scatter > 0) { s.stingTimer = Math.min(s.stingTimer, STING_INTERVAL * 0.5); return; }
  s.stingTimer -= dt;
  if (s.stingTimer > 0) return;
  s.stingTimer = STING_INTERVAL;
  const sting = stingFor(game.artifactFunctions, s.item);
  if (sting.missing) { game.swarmWarning = 'Рой кружит над Древнем, но не жалит: игра ждёт функцию stingDamage(swarm) в student/artifact.js.'; game.events.push({ type: 'swarm-idle' }); return; }
  if (sting.warning) { game.swarmWarning = sting.warning; return; }
  s.dart = 0.4; s.lastSting = sting.damage;
  const [color, light] = colorOf(s.item.color), scale = PHASE_STATS[t.phase].scale;
  const burn = burnFor(game.artifactFunctions, s.item);
  game.swarmWarning = burn.warning || '';
  if (burn.burns && t.bark) {
    if (t.burning <= 0) {
      burst(game, t.x, t.y - 36 * scale, '#ff9f43', 26);
      // Обгоревшие пластины коры отваливаются и падают: ствол открыт.
      chips(game, t.x, t.y - 30 * scale, 0, '#3a2418', 8, 5, 26 * scale);
      game.texts.push({ x: t.x, y: t.y - 80 * scale, text: 'КОРА ГОРИТ!', life: 1.8, color: '#ffb46a' }); game.events.push({ type: 'bark-burn', count: s.item.count });
    }
    t.burning = BURN_TIME;
  }
  if (sting.damage <= 0) return;
  t.health = Math.max(0, t.health - sting.damage); t.flash = 0.15; t.wobble = 0.35;
  burst(game, t.x, t.y - 34 * scale, light, 8);
  game.texts.push({ x: t.x + 18, y: t.y - 62 * scale, text: `-${sting.damage} · рой`, life: 1.1, color });
  game.events.push({ type: 'sting', damage: sting.damage, health: t.health, count: s.item.count, burning: t.burning > 0 });
  if (t.health > 0) updateTreantPhase(game); else defeatTreant(game);
}
function updateSwarm(game, dt) {
  const s = game.swarm; if (!s) return;
  s.dart = Math.max(0, s.dart - dt); s.scatter = Math.max(0, s.scatter - dt);
  for (const flight of s.flights) flight.t += dt / flight.duration;
  s.flights = s.flights.filter(flight => flight.t < 1);
}
// Фаза по функции ученика: проверяется при появлении и после каждого удара. Смена фазы видна и слышна.
export function updateTreantPhase(game, { announce = true } = {}) {
  const t = game.treant; if (!t) return;
  const { phase, warning } = phaseFor(game.forestFunctions, t.health);
  game.phaseWarning = warning;
  if (phase === t.phase) return;
  const from = t.phase; t.phase = phase; t.says = saysFor(game.forestFunctions, phase);
  if (phase === 'giant') t.grow = 0.8;
  if (!announce) return;
  const color = phase === 'angry' ? '#ff8f7a' : phase === 'giant' ? '#c8ffb0' : '#bfe6ff';
  burst(game, t.x, t.y - 30, color, 28);
  game.texts.push({ x: t.x, y: t.y - 76, text: `${PHASE_LABEL[phase].toUpperCase()} · "${phase}"`, life: 2.2, color });
  game.events.push({ type: 'treant-phase', from, to: phase, health: t.health });
}
function hitTreant(game, stats) {
  const t = game.treant, p = game.player;
  if (!t || t.defeated) return;
  const scale = PHASE_STATS[t.phase].scale;
  if (distance(p, t) >= stats.reach + t.radius * scale) return;
  // Из круга света удары по Древню не проходят: свет — убежище, а не укрытие для стрельбы.
  if (inLight(activeLights(game), p)) { game.texts.push({ x: p.x, y: p.y - 52, text: 'Выйди из круга, чтобы бить', life: 1.4, color: '#dff5c8' }); return; }
  game.pulseHits.push({ x: t.x, y: t.y - 30 * scale });
  shove(t, p, 10 * stats.push / PULSE_STATS.push);
  // Урок 05: кора. Пока рой её не поджёг, оружие стучит впустую — «0 · кора»: искры и щепки летят обратно к герою.
  if (t.bark && t.burning <= 0) {
    t.barkFlash = 0.3; t.wobble = 0.3;
    const side = p.x < t.x ? -1 : 1, hx = t.x + side * 12 * scale, hy = t.y - 26 * scale;
    chips(game, hx, hy, side, '#fff2b0', 10, 2, 0); chips(game, hx, hy, side, '#9c8a6c', 6, 4, 0);
    game.texts.push({ x: t.x, y: t.y - 56 * scale, text: '0 · кора', life: 1.3, color: '#d8dccf' });
    game.events.push({ type: 'treant-bark', health: t.health });
    return;
  }
  const damage = pulseDamage(game);
  // Древень не оглушается: удар только вспыхивает и чуть отодвигает его, погоня продолжается.
  t.health = Math.max(0, t.health - damage); t.hits++; t.flash = 0.2; t.wobble = 0.5;
  burst(game, t.x, t.y - 24 * scale, '#9fd8a0', 10);
  game.texts.push({ x: t.x, y: t.y - 56 * scale, text: damage ? `-${damage} · осталось ${t.health}` : '0 урона', life: 1.3, color: damage ? '#ffb27a' : '#d8dccf' });
  game.events.push({ type: 'treant-hit', hits: t.hits, health: t.health, damage });
  if (t.health > 0) { updateTreantPhase(game); return; }
  defeatTreant(game);
}
function defeatTreant(game) {
  const t = game.treant, scale = PHASE_STATS[t.phase].scale;
  t.defeated = true; t.respawn = TREANT.respawn; t.burning = 0;
  game.score += TREANT.reward; game.forestGlow = 1;
  burst(game, t.x, t.y - 30 * scale, '#ffe28a', 44);
  game.texts.push({ x: t.x, y: t.y - 74 * scale, text: `Древень побеждён! +${TREANT.reward}`, life: 2.6, color: '#ffe7a3' });
  game.events.push({ type: 'treant-defeated', hits: t.hits });
}
// Древень: заметив героя, гонится по всему лесу со скоростью героя. Круг света — убежище, не башня:
// пока герой в свете, Древень отходит дальше любого оружия и ждёт; бить его из света нельзя.
// Касание бьёт по фазе; после победы он возвращается через 20 секунд.
function updateForest(game, dt) {
  const p = game.player, t = game.treant;
  game.forestGlow = Math.max(0, game.forestGlow - dt / 25);
  if (p.x < FOREST_EXIT_X) { leaveForest(game); return; }
  if (game.workshop) {
    // Порог мастерской: первый шаг внутрь выпускает рой из банки. Кристаллы леса возвращаются через 25 секунд.
    if (distance(p, WORKSHOP.door) < 24) { if (!game.inWorkshop) { game.inWorkshop = true; enterWorkshop(game); } } else game.inWorkshop = false;
    for (const c of game.forestCrystals) {
      if (c.taken) { c.respawn -= dt; if (c.respawn <= 0) { c.taken = false; c.respawn = 0; } continue; }
      if (distance(p, c) < 23) takeForestCrystal(game, c);
    }
  }
  if (game.pack) updateTrail(game, dt);
  if (!t) return;
  t.flash = Math.max(0, t.flash - dt); t.wobble = Math.max(0, t.wobble - dt); t.grow = Math.max(0, t.grow - dt);
  const wasBurning = t.burning > 0;
  t.barkFlash = Math.max(0, (t.barkFlash ?? 0) - dt); t.burning = Math.max(0, (t.burning ?? 0) - dt); t.regrow = Math.max(0, (t.regrow ?? 0) - dt);
  // Огонь погас — кора нарастает обратно: оружие снова не берёт, пока рой не подожжёт её опять.
  if (wasBurning && t.burning === 0 && t.bark && !t.defeated) { t.regrow = 0.6; game.texts.push({ x: t.x, y: t.y - 70 * PHASE_STATS[t.phase].scale, text: 'кора снова цела', life: 1.4, color: '#d8dccf' }); }
  if (t.burning > 0 && Math.random() < 0.5) game.particles.push({ x: t.x - 14 + Math.random() * 28, y: t.y - 20 - Math.random() * 30, vx: (Math.random() - 0.5) * 10, vy: -25 - Math.random() * 25, life: 0.8, color: Math.random() < 0.5 ? '#ff9f43' : '#ffd36e', float: true });
  if (t.defeated) {
    t.respawn -= dt;
    if (t.respawn <= 0) {
      Object.assign(t, { defeated: false, health: t.maxHealth, hits: 0, x: t.home.x, y: t.home.y, stun: 0, chasing: false, attack: null, shove: null });
      updateTreantPhase(game, { announce: false }); t.says = saysFor(game.forestFunctions, t.phase);
    }
    return;
  }
  tickShove(t, dt, moveGuardian);
  t.attackCooldown = Math.max(0, (t.attackCooldown ?? 0) - dt);
  t.stun = Math.max(0, t.stun - dt);
  if (t.stun > 0) return;
  const stats = PHASE_STATS[t.phase];
  const lit = inLight(activeLights(game), p);
  // Замечает героя и в свете: тогда сразу отступает за край досягаемости и ждёт, когда тот выйдет.
  if (!t.chasing && distance(p, t) < TREANT.sight) t.chasing = true;
  if (t.chasing && !t.attack && Math.abs(p.x - t.x) > 4) t.facing = p.x > t.x ? 1 : -1;
  const chaseSpeed = game.config.playerSpeed * 60 * stats.chase * dt;
  const refuge = lanternLighting(activeLights(game), p);
  const inside = lanternLighting(activeLights(game), t);
  t.waiting = false;
  // Герой успел в круг света во время замаха — удар отменён: свет по-прежнему убежище.
  if (t.attack?.phase === 'windup' && refuge) { t.attack = null; t.attackCooldown = 0.3; }
  if (t.attack) treantAttack(game, t, dt, lit);
  else if (refuge && t.chasing) {
    // Герой в круге: Древень отступает за край досягаемости оружия и переминается, не спуская глаз.
    const keep = refuge.radius + TREANT.standoff, d = distance(t, refuge) || 1;
    if (d < keep) slideBody(t, (t.x - refuge.x) / d, (t.y - refuge.y) / d, chaseSpeed);
    else moveGuardian(t, Math.sin(game.time * 3) * 0.8, 0);
    t.waiting = true;
  } else if (inside) {
    // Оказался в свете (герой отступил в круг вплотную): выходит из круга прочь от фонаря, обходя чащу.
    const away = distance(t, inside) || 1;
    slideBody(t, (t.x - inside.x) / away, (t.y - inside.y) / away, chaseSpeed);
    t.waiting = true;
  } else if (t.chasing) {
    const td = distance(t, p), reach = p.radius + t.radius * stats.scale;
    if (td > reach) {
      const ux = (p.x - t.x) / td, uy = (p.y - t.y) / td;
      // Следующий шаг завёл бы в круг света — стоит у границы и топчется.
      if (lanternLighting(activeLights(game), { x: t.x + ux * chaseSpeed, y: t.y + uy * chaseSpeed })) { t.waiting = true; moveGuardian(t, Math.sin(game.time * 4) * 0.8, 0); }
      else slideBody(t, ux, uy, chaseSpeed);
    }
    // Догнал героя в темноте — замах: ветви поднимаются, круг на земле показывает, куда они упадут.
    if (!lit && t.attackCooldown === 0 && distance(t, p) < reach + 14 * stats.scale) {
      beginAttack(t, TREANT_ATTACK[t.phase] ?? ATTACKS.treantCalm, treantZone(t, p));
      game.events.push('treant-windup');
    }
  } else {
    const target = { x: t.home.x + Math.cos(game.time * 0.4) * 20, y: t.home.y + Math.sin(game.time * 0.5) * 14 };
    const td = distance(t, target);
    if (td > 3) { const s = game.config.monsterSpeed * stats.speed * 60 * 0.25 * dt; moveGuardian(t, (target.x - t.x) / td * s, (target.y - t.y) / td * s); }
  }
  // Свидетельство «Круг света»: герой три секунды в свете, пока Древень ждёт у границы.
  if (lit && t.waiting) { game.safeTime += dt; if (game.safeTime >= 3 && !game.safeReported) { game.safeReported = true; game.events.push({ type: 'lantern-safe' }); } } else if (!lit) game.safeTime = 0;
  updateSting(game, dt);
}
// Фаза меняет удар: спокойный замахивается долго, злой — быстро, великан бьёт шире и отбрасывает дальше.
const TREANT_ATTACK = { calm: ATTACKS.treantCalm, angry: ATTACKS.treantAngry, giant: ATTACKS.treantGiant };
const treantZone = (t, p) => {
  const scale = PHASE_STATS[t.phase].scale, d = distance(p, t) || 1, lean = Math.min(22 * scale, d * 0.7);
  return { x: t.x + (p.x - t.x) / d * lean, y: t.y + (p.y - t.y) / d * lean, r: 24 * scale };
};
// Ветви обрушиваются перед Древнем: трещины, пыль и листья. Герой в круге отлетает, рой разлетается.
function treantAttack(game, t, dt, lit) {
  const p = game.player, a = t.attack;
  if (aiming(a)) { a.zone = treantZone(t, p); if (Math.abs(p.x - t.x) > 4) t.facing = p.x > t.x ? 1 : -1; }
  if (tickAttack(t, dt) !== 'strike') return;
  const giant = t.phase === 'giant';
  game.shake = Math.max(game.shake, giant ? 0.2 : 0.12);
  slamMark(game, 'treant', a.zone);
  chips(game, a.zone.x, a.zone.y, 0, '#7a6a50', 10, 3, a.zone.r);
  chips(game, a.zone.x, a.zone.y - 8, 0, t.phase === 'angry' ? '#e0663a' : '#4aa062', 6, 3, a.zone.r);
  game.events.push({ type: 'treant-slam', phase: t.phase });
  const inside = inZone(a.zone, p), before = p.health;
  if (!lit && inside && game.dashTime === 0) {
    strikeHero(game, t, Math.round(TREANT.damage * PHASE_STATS[t.phase].damage), a.style.push, t.phase === 'calm' ? '#c8e6b0' : '#ff8f7a');
    if (p.health < before) shakeSwarm(game);
  } else missNear(game, a.zone, game.dashTime > 0);
}

// Шаг в сторону цели; если чаща или дерево не пускают — скользит вдоль препятствия, чтобы не застрять.
function slideBody(g, ux, uy, step) {
  const sx = g.x, sy = g.y;
  moveGuardian(g, ux * step, uy * step);
  if (Math.hypot(g.x - sx, g.y - sy) >= step * 0.5) return;
  for (const [px, py] of [[-uy, ux], [uy, -ux]]) {
    moveGuardian(g, px * step, py * step);
    if (Math.hypot(g.x - sx, g.y - sy) >= step * 0.5) return;
  }
}
// Большой хранитель сталкивается с деревьями как обычный: размер меняет вид и зону касания.
function moveGuardian(g, dx, dy) {
  const body = { x: g.x, y: g.y, radius: g.bodyRadius };
  moveBody(body, dx, dy);
  g.x = body.x; g.y = body.y;
}

function takeSecret(game) {
  const reward = game.guardianSettings.guardianReward;
  game.secret.taken = true;
  game.score += reward;
  burst(game, game.secret.x, game.secret.y, '#ffe28a', 28);
  game.texts.push({ x: game.secret.x, y: game.secret.y - 30, text: `+${reward} · секрет!`, life: 2, color: '#ffe7a3' });
  game.events.push({ type: 'secret', reward });
}

// ─── Урок 06: рюкзак ─────────────────────────────────────────────────────────────────────────────
// Древень повержен, за его пнём проход к тайнику: лианы, завал и дверь. Пояс героя — массив backpack из student/backpack.js,
// бомба — объект bomb. Игра зовёт canBreak, take, put и canOpen ученика; без функции говорит, чего ждёт.
const packRock = (key, site, radius) => ({ key, ...site, ...ROCKS[key], radius, broken: false, regrow: 0, flash: 0 });
function freshPack() {
  return {
    module: null, fns: {}, bomb: null, dynamite: null, warnings: [], errors: [], own: false, packed: false,
    belt: [...GAME_BELT], fileBelt: null, hand: undefined, handSlot: -1, lastSlot: null, note: '', cooldown: 0, potion: 0,
    bombs: [], blasts: [], flights: [], pickups: [], nextId: 1, near: null, atBench: false,
    rocks: { test: packRock('test', TENT.rock, 14), pile: packRock('pile', TRAIL.pile, 17), cliff: packRock('cliff', TRAIL.cliff, 17) },
    lianas: { ...TRAIL.lianas, radius: 17, hp: 3, cut: false, shake: 0 },
    // Зал плит: мини-уровень про номера слотов. Пока он не пройден, решётка на выходе из зала закрыта.
    grate: { ...TRAIL.grate, radius: 17, open: 0 },
    // done — текущая серия пройдена; passed — зал пройден хотя бы раз (решётка открыта навсегда); rune — руна повтора.
    drill: { round: 0, done: false, passed: false, replays: 0, plate: -1, dwell: 0, armed: true, flash: null, rounds: drillRounds(), rune: { dwell: 0, armed: true } },
    door: { ...TRAIL.door, radius: 17, open: false, shake: 0, ask: 0, glow: 0 },
    chest: { ...TRAIL.chest, open: false, t: 0 },
    monsters: TRAIL.monsters.map((m, id) => ({ ...m, home: { ...m }, id, type: 'slime', radius: 10, stun: 0, phase: id * 2.1 + 0.5, health: 40, maxHealth: 40, dead: false, respawn: 0 })),
    light: { key: 'tent', ...TENT.fire, radius: TENT_LIGHT, name: 'Костёр' },
    // Подземелье: камера едет за героем, когда он прошёл лианы; за завалом и за дверью — мгла, пока их не убрали.
    camera: 0, follow: false, entered: false, banner: null, reveal: { entry: 0, depths: 0, vault: 0 },
    torches: TRAIL.torches.map(torch => ({ ...torch, lit: 0 })),
  };
}
// Каждое сохранение student/backpack.js пересобирает бомбу и пояс. Пояс возвращается к списку из файла,
// только если ученик изменил сам список: правка функций не отнимает найденный ключ.
export function setBackpack(game, raw) {
  const v = validateBackpack(raw);
  const fns = Object.fromEntries(Object.entries(raw || {}).filter(([, value]) => typeof value === 'function'));
  const pack = game.pack ?? freshPack();
  const own = Boolean(v.belt.items), literal = own ? [...v.belt.items] : null;
  const sameLiteral = literal !== null && pack.fileBelt !== null && literal.every((item, i) => item === pack.fileBelt[i]);
  Object.assign(pack, { module: raw, fns, bomb: v.bomb.settings, dynamite: v.dynamite.status === 'ok' ? v.dynamite.settings : null, warnings: v.warnings, errors: v.errors, own, packed: own && v.belt.known });
  if (!own) { pack.belt = [...GAME_BELT]; pack.lastSlot = null; }
  else if (!sameLiteral) { pack.belt = literal; pack.lastSlot = null; }
  pack.fileBelt = literal;
  game.pack = pack; game.packWarning = '';
  // Древень побеждён в уроке 05: в лесу урока 06 его нет, на его месте пень.
  game.treant = null;
  syncTrail(game);
  game.forestCrystals = [...TRAIL_FOREST_CRYSTALS, ...TRAIL.crystals].map((p, id) => ({ ...p, id, taken: false, respawn: 0 }));
  restoreFinds(game);
  refreshHand(game);
  game.events.push({ type: 'pack-loaded', own, packed: pack.packed, bomb: Boolean(pack.bomb) });
  return v;
}
export function removeBackpack(game) {
  if (!game.pack) { setTrailOpen(false); return; }
  game.pack = null; game.packWarning = '';
  setTrailOpen(false);
  game.forestCrystals = game.workshop ? FOREST_CRYSTALS.map((p, id) => ({ ...p, id, taken: false, respawn: 0 })) : [];
}
// Карта прохода и то, что его сейчас закрывает: решает игра перед каждым шагом и кадром.
export function syncTrail(game) {
  const pack = game.pack;
  setTrailOpen(Boolean(pack));
  if (!pack) return;
  const blocks = Object.values(pack.rocks).filter(rock => !rock.broken);
  if (!pack.lianas.cut) blocks.push(pack.lianas);
  if (!pack.drill.passed) blocks.push(pack.grate);
  if (!pack.door.open) blocks.push(pack.door);
  setTrailBlocks(blocks);
}
// Зал плит: мини-уровень про номера слотов. Ответ нельзя прочитать с плиты — его надо вычислить.
// У вопроса два вида: «items» — над плитами висят предметы, номера стёрты (что вернёт код?);
// «numbers» — на плитах номера, предметы спрятаны (какой номер стоит вместо знака вопроса?).
const DRILL_ROUNDS = 5;
const DRILL_PLACES = [['Первый', 0], ['Второй', 1], ['Последний', 2]];
const pick = (random, count) => Math.min(count - 1, Math.floor(random() * count));
// Серия из пяти: слот по номеру, номер по предмету, а дальше в случайном порядке — номер в переменной slot,
// место предмета («первый», «последний») и слот за краем массива. Значения каждый раз новые.
// Нужны пять верных ответов подряд: ошибка сбрасывает серию и собирает новые вопросы — угадать или запомнить не выйдет.
export function drillRounds(random = Math.random) {
  const first = pick(random, 3), other = (first + 1 + pick(random, 2)) % 3;
  const tail = [{ kind: 'slot', index: other }, { kind: 'place', place: pick(random, 3) }, { kind: 'edge' }]
    .map(round => ({ round, key: random() })).sort((a, b) => a.key - b.key).map(entry => entry.round);
  return [{ kind: 'index', index: first }, { kind: 'find', item: pick(random, 3) }, ...tail];
}
export function drillQuestion(pack) {
  const belt = pack.belt, round = pack.drill.rounds[Math.min(pack.drill.round, DRILL_ROUNDS - 1)];
  // плиты с тем же значением, что в этом слоте: одинаковые предметы — одинаково верный ответ
  const same = index => [0, 1, 2, 3].filter(i => belt[i] === belt[index]);
  const filled = [0, 1, 2].filter(i => belt[i] !== undefined);
  const ask = (show, code, accept) => {
    const hint = show === 'items' ? 'Что вернёт код? Встань на плиту с ответом' : 'Какой номер вместо «?» — встань на него';
    return { show, code, hint, text: `${code} · ${hint}`, accept };
  };
  if (round.kind === 'find' && filled.length) { const index = filled[round.item % filled.length]; return ask('numbers', `backpack[?] → "${belt[index]}"`, same(index)); }
  if (round.kind === 'place') { const [word, index] = DRILL_PLACES[round.place]; return ask('numbers', `${word} предмет массива: backpack[?]`, [index === 2 && filled.length ? filled.at(-1) : index]); }
  if (round.kind === 'edge') return ask('items', 'backpack[3] → ?', same(3));
  if (round.kind === 'slot') return ask('items', `const slot = ${round.index};  backpack[slot] → ?`, same(round.index));
  return ask('items', `backpack[${round.index ?? 0}] → ?`, same(round.index ?? 0));
}
// Испытание идёт: герой в зале плит, на плитах массив ученика, решётка ещё закрыта.
export const drillActive = game => Boolean(game.pack?.own && !game.pack.drill.done && game.area === 'forest' && game.pack.camera > 60 && game.player.x < game.pack.grate.x + 30);
const plateText = (pack, index) => `backpack[${index}] → ${pack.belt[index] === undefined ? 'undefined' : describeAny(pack.belt[index])}`;
// Герой постоял на плите — это ответ. Верный двигает испытание дальше, неверный показывает, что лежит на этой плите.
function updateDrill(game, dt) {
  const pack = game.pack, p = game.player, drill = pack.drill;
  if (drill.flash) { drill.flash.t += dt; if (drill.flash.t > 1.4) drill.flash = null; }
  if (drill.done && !drill.passed) drill.passed = true; // зал, восстановленный после перезагрузки страницы
  if (drill.passed) pack.grate.open = Math.min(1, pack.grate.open + dt / 0.9);
  if (drill.done) { updateRune(game, dt); return; }
  const plate = TRAIL.plates.find(q => Math.hypot(p.x - q.x, p.y - q.y) < 17);
  if (!plate) { drill.plate = -1; drill.dwell = 0; drill.armed = true; return; }
  if (!drill.armed || (drill.plate = plate.index, drill.dwell += dt, drill.dwell < 0.4)) return;
  drill.armed = false; drill.dwell = 0;
  const say = (text, color) => game.texts.push({ x: plate.x, y: plate.y - 72, text, life: 2.6, color });
  if (!pack.own) { say('плиты пусты: напиши массив backpack', '#d8dccf'); game.events.push({ type: 'drill-answer', ok: false, empty: true }); return; }
  const question = drillQuestion(pack), ok = question.accept.includes(plate.index);
  drill.flash = { plate: plate.index, ok, t: 0 };
  say(`${ok ? '✔' : '✘ это'} ${plateText(pack, plate.index)}`, ok ? '#c8ffb0' : '#ffb4a2');
  game.events.push({ type: 'drill-answer', ok, round: drill.round, plate: plate.index });
  if (!ok) {
    // Ошибка: серия начинается заново, вопросы идут в новом порядке.
    if (drill.round > 0) game.texts.push({ x: plate.x, y: plate.y - 90, text: 'серия сброшена: нужно пять подряд', life: 2.6, color: '#ffb4a2' });
    drill.round = 0; drill.rounds = drillRounds();
    return;
  }
  drill.round++;
  if (drill.round < DRILL_ROUNDS) return;
  drill.done = true; drill.rune.armed = false; game.shake = Math.max(game.shake, 0.14);
  // Повтор: решётка уже открыта, зал просто пройден ещё раз.
  if (drill.passed) {
    burst(game, plate.x, plate.y - 20, '#ffe28a', 24);
    game.texts.push({ x: plate.x, y: plate.y - 108, text: 'Испытание пройдено ещё раз!', life: 3, color: '#ffe7a3' });
    game.events.push({ type: 'drill-again', replays: drill.replays });
    return;
  }
  drill.passed = true;
  burst(game, pack.grate.x, pack.grate.y - 12, '#ffe28a', 30);
  game.texts.push({ x: plate.x, y: plate.y - 108, text: 'Испытание пройдено!', life: 3, color: '#ffe7a3' });
  game.texts.push({ x: pack.grate.x - 30, y: pack.grate.y - 50, text: 'Решётка открыта', life: 3, color: '#c8ffb0' });
  game.events.push({ type: 'drill-done' });
}
// Руна повтора: зал пройден — герой постоял на руне, и испытание начинается заново с новыми вопросами.
// Решётка остаётся открытой: повтор — тренировка, пройденное не отнимается.
const RUNE_DWELL = 0.9;
function updateRune(game, dt) {
  const pack = game.pack, p = game.player, drill = pack.drill, rune = drill.rune;
  if (!pack.own || Math.hypot(p.x - TRAIL.rune.x, p.y - TRAIL.rune.y) > 16) { rune.dwell = 0; rune.armed = true; return; }
  if (!rune.armed || (rune.dwell += dt, rune.dwell < RUNE_DWELL)) return;
  rune.dwell = 0; rune.armed = false;
  Object.assign(drill, { done: false, round: 0, rounds: drillRounds(), plate: -1, dwell: 0, armed: true, flash: null, replays: drill.replays + 1 });
  burst(game, TRAIL.rune.x, TRAIL.rune.y - 8, '#6ff2ff', 22);
  game.texts.push({ x: TRAIL.rune.x, y: TRAIL.rune.y - 76, text: 'Зал плит: ещё раз. Пять верных подряд', life: 3, color: '#bfe6ff' });
  game.events.push({ type: 'drill-restart', replays: drill.replays });
}
export const runeProgress = pack => pack.drill.done && pack.own ? Math.min(1, pack.drill.rune.dwell / RUNE_DWELL) : 0;
// Мгла подземелья: что лежит за целыми лианами, за завалом и за закрытой дверью, игрок не видит.
export const shrouded = (pack, x) => (!pack.lianas.cut && x > pack.lianas.x + 16) || (!pack.rocks.pile.broken && x > pack.rocks.pile.x + 20) || (!pack.door.open && x > pack.door.x + 20);
const SCREEN = 960;
// Камера: на поляне стоит как раньше; за лианами плавно догоняет героя и ведёт его чуть левее центра — впереди видно больше.
function updateCamera(game, dt) {
  const pack = game.pack, p = game.player;
  if (!pack.follow && p.x > 864) {
    pack.follow = true;
    if (!pack.entered) { pack.entered = true; pack.banner = { text: 'ПОДЗЕМЕЛЬЕ ДРЕВНЯ', t: 0 }; game.events.push({ type: 'dungeon-enter' }); }
  } else if (pack.follow && p.x < 824) pack.follow = false;
  const target = pack.follow ? Math.min(WORLD_WIDTH - SCREEN, Math.max(0, p.x - SCREEN * 0.42)) : 0;
  pack.camera += (target - pack.camera) * Math.min(1, dt * 4.5);
  if (Math.abs(target - pack.camera) < 0.5) pack.camera = target;
  if (pack.banner) { pack.banner.t += dt; if (pack.banner.t > 3.4) pack.banner = null; }
  if (pack.lianas.cut) pack.reveal.entry = Math.min(1, pack.reveal.entry + dt / 0.9);
  if (pack.rocks.pile.broken) pack.reveal.depths = Math.min(1, pack.reveal.depths + dt / 1.3);
  if (pack.door.open) pack.reveal.vault = Math.min(1, pack.reveal.vault + dt / 1.8);
  for (const torch of pack.torches) {
    if (torch.lit > 0) { torch.lit = Math.min(1, torch.lit + dt * 2); continue; }
    if (p.x > torch.x - 36 && !shrouded(pack, torch.x)) { torch.lit = 0.01; burst(game, torch.x, torch.y - 6, '#ffb84a', 10); game.events.push('torch'); }
  }
}
// Ключ и зелье не теряются: если их нет ни в рюкзаке, ни на земле, они ждут на своём месте.
function restoreFinds(game) {
  const pack = game.pack, missing = name => !pack.belt.includes(name) && !pack.pickups.some(p => p.name === name);
  if (!pack.door.open && missing('key')) pack.pickups.push({ id: pack.nextId++, ...FINDS.key, ...TRAIL.key, fresh: false, age: 0 });
  if (pack.chest.open && missing('potion')) pack.pickups.push({ id: pack.nextId++, ...FINDS.potion, ...TRAIL.potion, fresh: false, age: 0 });
}
const handState = (pack, item) => item === undefined || item === 'empty' ? 'none' : item === 'dynamite' && !pack.dynamite ? 'unknown' : ITEMS[item] ? 'ok' : 'unknown';
// Что в руке: оружие бьёт, бомбу бросают, зелье пьют, ключ несут к двери. Без массива ученика — оружие игры.
function handKind(game) {
  const pack = game.pack;
  if (!pack || !pack.own) return 'weapon';
  const state = handState(pack, pack.hand);
  return state === 'ok' ? ITEMS[pack.hand].kind : state;
}
const handProblem = (pack, item) => item === undefined ? 'в руке пусто: undefined' : item === 'empty' ? 'в руке пусто: "empty"' : `"${item}" — такого предмета нет`;
function say(game, text, color = '#d8dccf', life = 1.6, lift = 58) {
  game.texts.push({ x: game.player.x, y: game.player.y - lift, text, life, color });
}
function setHand(game, item, slot, note, announce) {
  const pack = game.pack, state = handState(pack, item);
  pack.hand = item; pack.note = state === 'ok' ? note : handProblem(pack, item);
  pack.handSlot = slot !== null && pack.belt[slot] === item ? slot : pack.belt.indexOf(item);
  if (state === 'ok' && ITEMS[item].kind === 'weapon') game.weapon = item;
  if (announce) say(game, pack.note, state === 'ok' ? '#ffe7a3' : '#d8dccf');
  return state;
}
// Рука после сохранения файла и после put: слот, выбранный последней клавишей (без клавиши — слот 0), и ответ take(backpack, slot).
function refreshHand(game, announce = false) {
  const pack = game.pack;
  if (!pack.own) { pack.hand = game.weapon; pack.handSlot = GAME_BELT.indexOf(game.weapon); pack.note = ''; return; }
  const slot = pack.lastSlot ?? 0, taken = takeFor(pack.fns, pack.belt, slot);
  if (taken.missing || taken.warning) {
    pack.hand = undefined; pack.handSlot = -1; pack.note = taken.missing ? 'рука пуста: напиши take' : 'рука пуста: take ответила не словом';
    if (taken.warning) game.packWarning = taken.warning;
    return;
  }
  const state = setHand(game, taken.item, slot, `take(backpack, ${slot}) → ${describeAny(taken.item)}`, announce);
  game.events.push({ type: 'pack-hand', item: taken.item, ok: state === 'ok' });
}
// Находка под ногами героя; у верстака, когда put уже написана, — бомба с верстака.
function nearestPickup(game) {
  const pack = game.pack, p = game.player;
  if (game.area !== 'forest') return null;
  let near = null;
  // Только что выпавший предмет не подбирается, пока герой не отойдёт: клавиша после put снова достаёт из слота.
  for (const q of pack.pickups) { const d = distance(p, q); if (!q.fresh && d < 24 && (!near || d < distance(p, near))) near = q; }
  if (!near && pack.atBench && pack.bomb && pack.own && typeof pack.fns.put === 'function') near = { id: 'bench', name: 'bomb', color: pack.bomb.color, x: TENT.bench.x, y: TENT.bench.y - 14 };
  return near;
}
// Клавиши 1, 2, 3 (и 4 для быстрых): на находке — put в этот слот, иначе take из этого слота.
export function pressSlot(game, slot) {
  const pack = game.pack;
  if (!pack) return;
  if (!pack.own) { if (GAME_BELT[slot]) { selectWeapon(game, GAME_BELT[slot]); refreshHand(game); } return; }
  const near = nearestPickup(game);
  if (near && slot < BELT_SIZE) { putItem(game, near, slot); return; }
  // Зал плит: пока идёт испытание, клавиши не подсказывают, что лежит в слоте, — номер ученик считает сам.
  if (drillActive(game)) { pack.note = 'Зал плит: клавиши молчат — считай слоты сам'; say(game, 'клавиши молчат: считай сам', '#d8dccf'); return; }
  const taken = takeFor(pack.fns, pack.belt, slot);
  if (taken.missing) {
    // Функции take ещё нет: пояс показывает, что лежит в слоте с этим номером, — массив виден раньше, чем написан код.
    const value = pack.belt[slot], text = `backpack[${slot}] → ${value === undefined ? 'undefined' : describeAny(value)}`;
    pack.peek = { slot, t: 0 }; pack.note = `${text} · взять в руку — функция take`;
    say(game, text, value === undefined ? '#d8dccf' : '#bfe6ff');
    game.events.push({ type: 'pack-take', slot, missing: true }); return;
  }
  if (taken.warning) { game.packWarning = taken.warning; say(game, 'take ответила не словом'); game.events.push({ type: 'pack-take', slot, failed: true }); return; }
  game.packWarning = '';
  pack.lastSlot = slot;
  const state = setHand(game, taken.item, slot, `take(backpack, ${slot}) → ${describeAny(taken.item)}`, true);
  game.events.push({ type: 'pack-take', slot, item: taken.item, ok: state === 'ok' });
}
const countOf = (list, name) => list.filter(item => item === name).length;
// put(backpack, slot, item) ученика кладёт находку. Что исчезло из рюкзака — падает рядом и подбирается так же.
function putItem(game, pickup, slot, auto = false) {
  const pack = game.pack, p = game.player, item = { name: pickup.name, color: pickup.color };
  const result = putFor(pack.fns, pack.belt, slot, item);
  if (result.missing) { say(game, 'нужна функция put'); game.events.push({ type: 'pack-put', slot, item: item.name, missing: true }); return false; }
  if (result.warning) { game.packWarning = result.warning; say(game, 'put: рюкзак не понял ответ'); game.events.push({ type: 'pack-put', slot, item: item.name, failed: true }); return false; }
  game.packWarning = '';
  const before = pack.belt, after = result.belt;
  const placed = countOf(after, item.name) > countOf(before, item.name);
  const lost = [...new Set(before)].flatMap(name => Array(Math.max(0, countOf(before, name) - countOf(after, name))).fill(name)).filter(name => ITEMS[name]);
  pack.belt = after;
  if (placed) {
    if (pickup.id !== 'bench') pack.pickups = pack.pickups.filter(q => q.id !== pickup.id);
    pack.flights.push({ name: item.name, color: item.color, x: pickup.x, y: pickup.y - 10, slot: after.findIndex((name, i) => name === item.name && before[i] !== item.name), t: 0 });
  }
  const spots = [[-26, 12], [26, 12], [0, 26], [0, -24], [-26, -12], [26, -12]].map(([dx, dy]) => ({ x: p.x + dx, y: p.y + dy })).filter(spot => canStand(spot.x, spot.y, 6));
  lost.forEach((name, i) => {
    const spot = spots[i % Math.max(1, spots.length)] ?? { x: p.x, y: p.y };
    pack.pickups.push({ id: pack.nextId++, name, color: itemColor(name, pack.bomb, pack.dynamite), x: spot.x, y: spot.y, fresh: true, age: 0, from: { x: p.x, y: p.y - 18 } });
  });
  say(game, placed ? `put(backpack, ${slot}, ${item.name}) → ${describeAny(after)}` : 'put не положила находку в рюкзак', placed ? '#ffe7a3' : '#d8dccf', 2.4);
  game.events.push({ type: 'pack-put', slot, item: item.name, placed, auto, belt: [...after], dropped: lost });
  refreshHand(game);
  return placed;
}
// Пробел в уроке 06: у верстака — пробный бросок; бомба в руке — бросок; зелье — лечение. Оружие бьёт как раньше.
function packPulse(game) {
  const pack = game.pack, p = game.player, forest = game.area === 'forest';
  if (forest && pack.atBench) {
    if (pack.cooldown > 0) return true;
    if (pack.bomb) throwBomb(game, 'bomb', true);
    else pack.cooldown = 1; // подпись «Верстак пуст: напиши объект bomb» уже стоит над верстаком
    return true;
  }
  const kind = handKind(game);
  if (kind === 'weapon') return false;
  if (pack.cooldown > 0) return true;
  pack.cooldown = 0.8;
  if (kind === 'bomb') { if (forest) throwBomb(game, pack.hand, false); else say(game, 'бомба пригодится в лесу'); }
  else if (kind === 'potion') {
    if (pack.potion > 0) say(game, `зелье варится: ещё ${Math.ceil(pack.potion)} с`);
    else {
      const healed = Math.max(0, Math.min(POTION_HEAL, game.config.playerHealth - p.health));
      p.health += healed; pack.potion = POTION_COOLDOWN;
      burst(game, p.x, p.y - 18, '#ff8ad4', 22);
      say(game, healed ? `+${healed} здоровья` : 'здоровье полное', '#ffc7ea', 1.8);
      game.events.push({ type: 'potion', healed });
    }
  } else if (kind === 'key') say(game, 'ключ: поднеси к двери тайника', '#ffe7a3');
  else say(game, pack.hand === undefined && typeof pack.fns.take !== 'function' ? 'рука пуста: напиши take' : handProblem(pack, pack.hand));
  return true;
}
function throwBomb(game, name, test) {
  const pack = game.pack, p = game.player, source = name === 'dynamite' ? pack.dynamite : pack.bomb;
  if (!source) { pack.cooldown = 1; say(game, `в файле нет объекта ${name}`); return; }
  let to;
  if (test) to = { x: pack.rocks.test.x - 24, y: pack.rocks.test.y + 2 };
  else {
    // Цель — камень или слизень в той стороне, куда герой шёл последним: между завалом и скалой выбирает игрок, а не расстояние.
    const aimAt = p.aim ?? { x: p.facing, y: 0 };
    const ahead = o => { const d = distance(p, o) || 1; return ((o.x - p.x) * aimAt.x + (o.y - p.y) * aimAt.y) / d; };
    const byAim = (a, b) => ahead(b) - ahead(a) || distance(p, a) - distance(p, b);
    const rock = Object.values(pack.rocks).filter(r => !r.broken && distance(p, r) < 170 && ahead(r) > 0.3).sort(byAim)[0];
    const monster = pack.monsters.filter(m => !m.dead && distance(p, m) < 150 && ahead(m) > 0.3).sort(byAim)[0];
    if (rock) { const d = distance(p, rock) || 1, gap = Math.min(d, rock.radius + 8); to = { x: rock.x + (p.x - rock.x) / d * gap, y: rock.y + (p.y - rock.y) / d * gap }; }
    else if (monster) to = { x: monster.x, y: monster.y };
    else {
      const aim = p.aim ?? { x: p.facing, y: 0 };
      let reach = 100; to = { x: p.x + aim.x * reach, y: p.y + aim.y * reach };
      while (reach > 20 && !canStand(to.x, to.y, 5)) { reach -= 10; to = { x: p.x + aim.x * reach, y: p.y + aim.y * reach }; }
    }
  }
  pack.bombs.push({ kind: name, name: source.name, color: source.color, power: source.power, total: source.fuse, fuse: source.fuse, from: { x: p.x, y: p.y - 18 }, to, x: p.x, y: p.y - 18, t: 0, flight: 0.45, landed: false, test, radius: blastFor(pack.fns, { name: source.name, color: source.color, power: source.power, fuse: source.fuse }).radius });
  pack.cooldown = THROW_COOLDOWN;
  if (Math.abs(to.x - p.x) > 4) p.facing = to.x > p.x ? 1 : -1;
  game.events.push({ type: 'bomb-throw', test, kind: name });
}
// Взрыв: волна в цвете бомбы. Каждый камень в волне спрашивает canBreak(bomb, rock) ученика; слизни получают урон.
function explode(game, bomb) {
  const pack = game.pack, p = game.player;
  const object = { name: bomb.name, color: bomb.color, power: bomb.power, fuse: bomb.total };
  const blast = blastFor(pack.fns, object);
  if (blast.warning) game.packWarning = blast.warning;
  const [color, light] = colorOf(bomb.color);
  pack.blasts.push({ x: bomb.x, y: bomb.y, r: blast.radius, life: 0.6, max: 0.6, color: bomb.color });
  game.shake = Math.max(game.shake, bomb.kind === 'dynamite' ? 0.34 : 0.24);
  burst(game, bomb.x, bomb.y - 6, color, 26); burst(game, bomb.x, bomb.y - 6, light, 14);
  chips(game, bomb.x, bomb.y - 4, 0, '#3a3a3a', 8, 4, blast.radius * 0.6);
  game.texts.push({ x: bomb.x, y: bomb.y - 34, text: 'БУМ!', life: 1.1, color: light });
  game.events.push({ type: 'bomb-boom', test: bomb.test, kind: bomb.kind, radius: blast.radius, custom: blast.custom });
  for (const rock of Object.values(pack.rocks)) {
    if (rock.broken || distance(bomb, rock) >= blast.radius + rock.radius) continue;
    rock.flash = 0.3;
    const answer = canBreakFor(pack.fns, object, { name: rock.name, strength: rock.strength });
    const label = text => game.texts.push({ x: rock.x, y: rock.y - 44, text, life: 2.2, color: answer.breaks ? '#c8ffb0' : '#d8dccf' });
    if (answer.missing) { label('нужна canBreak'); game.events.push({ type: 'rock-hold', rock: rock.key, missing: true }); continue; }
    if (answer.warning) { game.packWarning = answer.warning; label('выдержал'); game.events.push({ type: 'rock-hold', rock: rock.key, failed: true }); continue; }
    game.packWarning = blast.warning || '';
    if (!answer.breaks) { label('выдержал · canBreak → false'); game.events.push({ type: 'rock-hold', rock: rock.key, power: bomb.power, strength: rock.strength, kind: bomb.kind }); continue; }
    rock.broken = true; rock.regrow = 4;
    chips(game, rock.x, rock.y - 10, 0, '#748584', 12, 5, 30); chips(game, rock.x, rock.y - 14, 0, '#9aa6a0', 8, 3, 22); burst(game, rock.x, rock.y - 10, '#c9d2cc', 18);
    label(rock.key === 'test' ? 'раскололся · canBreak → true' : rock.key === 'pile' ? 'Завал взорван!' : 'Скала взорвана!');
    game.events.push({ type: 'rock-break', rock: rock.key, power: bomb.power, strength: rock.strength });
  }
  for (const m of pack.monsters) if (!m.dead && distance(bomb, m) < blast.radius + m.radius) { m.stun = 1.5; shove(m, bomb, 26); hurtTrailMonster(game, m, blast.damage); }
  // Волна толкает героя, но не ранит: своя бомба — не враг.
  if (distance(bomb, p) < blast.radius) knockHero(game, bomb, 18);
}
function hurtTrailMonster(game, m, damage) {
  m.health = Math.max(0, m.health - damage);
  if (damage) game.texts.push({ x: m.x, y: m.y - 30, text: `-${damage}`, life: 0.9, color: '#ffd0a0' });
  game.events.push({ type: 'monster-hit', monster: m.type, damage });
  if (m.health > 0) return;
  m.dead = true; m.respawn = 25;
  burst(game, m.x, m.y - 8, '#7fd3a0', 22);
  game.texts.push({ x: m.x, y: m.y - 44, text: 'Слизень побеждён', life: 1.4, color: '#dff5c8' });
  game.events.push({ type: 'monster-defeated', monster: m.type });
}
// Оружие в проходе: лианы режет только топор, камень оно не берёт, слизни получают урон.
function hitTrail(game, stats) {
  const pack = game.pack, p = game.player;
  if (!pack) return;
  const l = pack.lianas;
  if (!l.cut && distance(p, l) < stats.reach * 0.75) {
    l.shake = 0.35; game.pulseHits.push({ x: l.x, y: l.y - 14 });
    if (game.pulseWeapon === 'axe') {
      l.hp--; chips(game, l.x, l.y - 12, p.x < l.x ? -1 : 1, '#5fbf6a', 8, 3, 0);
      if (l.hp <= 0) {
        l.cut = true; burst(game, l.x, l.y - 12, '#7fe08a', 26);
        game.texts.push({ x: l.x, y: l.y - 48, text: 'Лианы срезаны!', life: 2.2, color: '#c8ffb0' });
        game.events.push({ type: 'lianas-cut' });
      } else game.texts.push({ x: l.x, y: l.y - 48, text: `лианы · ещё ${l.hp}`, life: 1.2, color: '#c8ffb0' });
    } else {
      game.texts.push({ x: l.x, y: l.y - 48, text: '0 · лианы', life: 1.3, color: '#d8dccf' });
      game.events.push({ type: 'lianas-hold', weapon: game.pulseWeapon });
    }
  }
  for (const rock of Object.values(pack.rocks)) {
    if (rock.broken || distance(p, rock) >= 52 + rock.radius) continue;
    rock.flash = 0.2; game.pulseHits.push({ x: rock.x, y: rock.y - 14 });
    chips(game, rock.x, rock.y - 12, p.x < rock.x ? -1 : 1, '#fff2b0', 8, 2, 0);
    game.texts.push({ x: rock.x, y: rock.y - 44, text: '0 · камень', life: 1.3, color: '#d8dccf' });
    game.events.push({ type: 'rock-clang', rock: rock.key });
  }
  for (const m of pack.monsters) if (!m.dead && distance(p, m) < stats.reach) {
    m.stun = 1.6 * stats.stun; shove(m, p, stats.push); burst(game, m.x, m.y, '#d9ffae', 6);
    hurtTrailMonster(game, m, pulseDamage(game));
  }
}
function updateTrail(game, dt) {
  const pack = game.pack, p = game.player;
  updateCamera(game, dt); updateDrill(game, dt);
  pack.potion = Math.max(0, pack.potion - dt);
  if (pack.peek) { pack.peek.t += dt; if (pack.peek.t > 1.8) pack.peek = null; }
  // Палатка найдена, когда герой подошёл к верстаку или встал у входа.
  const atBench = distance(p, TENT.bench) < 34, atDoor = Math.hypot(p.x - TENT.hut.x, p.y - TENT.hut.y - 10) < 24;
  if ((atBench && !pack.atBench) || (atDoor && !pack.atDoor)) game.events.push({ type: 'tent-visit', bomb: Boolean(pack.bomb) });
  pack.atBench = atBench; pack.atDoor = atDoor;
  // Бомбы: полёт дугой, потом фитиль. Отсчёт идёт по отделению fuse ученика.
  for (const b of pack.bombs) {
    b.t += dt;
    if (b.t < b.flight) { const k = b.t / b.flight; b.x = b.from.x + (b.to.x - b.from.x) * k; b.y = b.from.y + (b.to.y - b.from.y) * k; continue; }
    if (!b.landed) { b.landed = true; b.x = b.to.x; b.y = b.to.y; game.events.push('bomb-land'); }
    b.fuse -= dt;
    if (Math.random() < 0.6) game.particles.push({ x: b.x + 5, y: b.y - 17, vx: (Math.random() - 0.5) * 30, vy: -20 - Math.random() * 20, life: 0.35, color: Math.random() < 0.5 ? '#ffd36e' : '#fff6cf', size: 2 });
  }
  for (const b of pack.bombs) if (b.landed && b.fuse <= 0) explode(game, b);
  pack.bombs = pack.bombs.filter(b => !(b.landed && b.fuse <= 0));
  for (const blast of pack.blasts) blast.life -= dt;
  pack.blasts = pack.blasts.filter(blast => blast.life > 0);
  for (const flight of pack.flights) flight.t += dt / 0.5;
  pack.flights = pack.flights.filter(flight => flight.t < 1);
  for (const rock of Object.values(pack.rocks)) {
    rock.flash = Math.max(0, rock.flash - dt);
    // Пробный камень срастается сам: испытание можно повторять сколько угодно.
    if (rock.broken && rock.key === 'test') { rock.regrow -= dt; if (rock.regrow <= 0 && distance(p, rock) > 44) { rock.broken = false; burst(game, rock.x, rock.y - 10, '#9aa6a0', 10); } }
  }
  pack.lianas.shake = Math.max(0, pack.lianas.shake - dt);
  const door = pack.door, chest = pack.chest;
  door.shake = Math.max(0, door.shake - dt); door.ask = Math.max(0, door.ask - dt);
  if (door.open) door.glow = Math.min(1, door.glow + dt * 1.4);
  // Находки: свежевыпавший предмет «остывает», пока герой не отойдёт, — иначе автоукладка гоняла бы его по кругу.
  for (const q of pack.pickups) { q.age += dt; if (q.fresh && distance(p, q) > 40) q.fresh = false; }
  pack.near = nearestPickup(game);
  const near = pack.near;
  if (near && near.id !== 'bench' && pack.own && typeof pack.fns.chooseSlot === 'function' && distance(p, near) < 22) {
    const choice = chooseSlotFor(pack.fns, pack.belt, { name: near.name, color: near.color });
    if (choice.warning) { game.packWarning = choice.warning; near.fresh = true; }
    else {
      say(game, `chooseSlot → ${choice.slot}`, '#bfe6ff', 2, 76);
      if (putItem(game, near, choice.slot, true)) game.events.push({ type: 'pack-auto', slot: choice.slot, item: near.name }); else near.fresh = true;
      pack.near = nearestPickup(game);
    }
  }
  // Дверь тайника спрашивает canOpen(hand, door): в руке должно быть то, что записано в её отделении need.
  if (!door.open && distance(p, door) < 36 && door.ask === 0) {
    door.ask = 1.8; door.shake = 0.3;
    const answer = canOpenFor(pack.fns, pack.belt, pack.lastSlot ?? 0, DOOR);
    const label = (text, color = '#d8dccf') => game.texts.push({ x: door.x, y: door.y - 50, text, life: 1.6, color });
    if (answer.missing) { label('заперто: нужна canOpen'); game.events.push({ type: 'door-locked', missing: true }); }
    else if (answer.warning) { game.packWarning = answer.warning; label('заперто'); game.events.push({ type: 'door-locked', failed: true }); }
    else if (!answer.opens) { label('заперто · canOpen → false'); game.events.push({ type: 'door-locked', hand: pack.hand }); }
    else {
      door.open = true; game.shake = Math.max(game.shake, 0.16);
      burst(game, door.x, door.y - 14, '#ffe28a', 34); chips(game, door.x, door.y - 6, 0, '#8a8f98', 8, 4, 26);
      label('Тайник открыт!', '#ffe7a3');
      game.events.push({ type: 'door-open', hand: pack.hand });
    }
  }
  if (door.open && !chest.open && distance(p, chest) < 38) {
    chest.open = true; chest.t = 0; game.score += 50; game.forestGlow = 1;
    burst(game, chest.x, chest.y - 16, '#ffe28a', 44); burst(game, chest.x, chest.y - 16, '#a4ffdf', 24);
    game.texts.push({ x: chest.x, y: chest.y - 54, text: 'Сундук Древня открыт! +50', life: 2.6, color: '#ffe7a3' });
    game.texts.push({ x: TRAIL.tablet.x + 30, y: TRAIL.tablet.y + 64, text: 'Руины — дальше на восток', life: 5, color: '#dfe6e2' });
    game.events.push({ type: 'vault-open' });
    restoreFinds(game);
  }
  if (chest.open) chest.t += dt;
  // Табличка у сундука: подошёл — прочитал.
  const atTablet = distance(p, TRAIL.tablet) < 34;
  if (atTablet && !pack.atTablet) game.texts.push({ x: TRAIL.tablet.x + 30, y: TRAIL.tablet.y - 34, text: 'Руины — дальше на восток', life: 3, color: '#dfe6e2' });
  pack.atTablet = atTablet;
  // Лесные слизни в комнате входа: держатся своего угла и гонятся, только пока герой в проходе.
  for (const m of pack.monsters) {
    if (m.dead) {
      m.respawn -= dt;
      if (m.respawn <= 0 && distance(p, m.home) > 130) Object.assign(m, { dead: false, x: m.home.x, y: m.home.y, health: m.maxHealth, stun: 1, shove: null });
      continue;
    }
    tickShove(m, dt, moveBody);
    m.squash = Math.max(0, (m.squash ?? 0) - dt); m.stun = Math.max(0, m.stun - dt);
    if (m.stun > 0) continue;
    const d = distance(p, m), chasing = d < 130 && p.x > pack.lianas.x + 16 && p.x < pack.rocks.pile.x;
    m.chasing = chasing;
    const target = chasing ? p : { x: m.home.x + Math.cos(game.time * 0.6 + m.phase) * 30, y: m.home.y + Math.sin(game.time * 0.7 + m.phase) * 18 };
    const td = distance(m, target);
    if (td > 3 && !(chasing && td < p.radius + m.radius)) {
      const s = game.config.monsterSpeed * 60 * (chasing ? 0.7 : 0.3) * dt;
      moveBody(m, (target.x - m.x) / td * s, (target.y - m.y) / td * s);
    }
    if (distance(p, m) < p.radius + m.radius + 2 && damagePlayer(game, 12)) { shove(m, p, 20, 0.25); knockHero(game, m, 14); m.squash = 0.3; }
  }
}
