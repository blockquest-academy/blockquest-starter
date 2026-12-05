import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import * as template from '../scripts/templates/artifact.js';
import { LIMITS } from '../games/blockquest/src/engine/config.js';
import { createGame, startGame, updateGame, restartGame, setForge, setForest, setArtifact, removeArtifact, removeForest, enterForest, enterWorkshop, joinSwarm, shakeSwarm, activeLights, swarmActive } from '../games/blockquest/src/engine/game.js';
import { FORGE_DEFAULTS } from '../games/blockquest/src/engine/forge.js';
import { FOREST_DEFAULTS, TREANT } from '../games/blockquest/src/engine/forest.js';
import { validateArtifact, evaluateArtifact, labelFor, joinFor, stingFor, burnFor, shakeFor, deepEqual, describeAny, findSlotLine, SWARM_MAX, STING_INTERVAL, BURN_TIME, CRYSTAL_RESPAWN, COLOR_NAMES, runArtifactOrder, DESCRIBE_ORDER, STING_ORDER, BURN_ORDER, CAP_ORDER, SHAKE_ORDER } from '../games/blockquest/src/engine/artifact.js';
import { canStand, setArea, setWorkshopOpen, COLS, ROWS, TILE } from '../games/blockquest/src/world/island.js';
import { FOREST_ENTRY, WORKSHOP, FOREST_CRYSTALS } from '../games/blockquest/src/world/forest.js';
import { artifactMissions, evaluateArtifactMission, freshArtifactEvidence } from '../games/blockquest/src/ui/artifact-missions.js';
import { LESSONS, parseCurrentLesson } from '../games/blockquest/src/ui/guardian-missions.js';
import { EVIDENCE_KEYS } from '../games/blockquest/src/engine/evidence.js';
import { resetLesson } from '../scripts/reset-lesson.js';

const config = Object.fromEntries(Object.entries(LIMITS).map(([k, v]) => [k, v[2]]));
const templateSource = await readFile(new URL('../scripts/templates/artifact.js', import.meta.url), 'utf8');
const swarm = { name: 'Светлячки', color: 'gold', count: 2, power: 2 };
const describe = s => s.name + ' · светлячков ' + s.count;
const onCrystal = s => { s.count = s.count + 1; return s; };
const capped = s => { if (s.count < 5) s.count = s.count + 1; return s; };
const stingDamage = s => s.count * s.power;
const canBurn = s => s.count >= 3;
const onShake = s => { if (s.count > 0) s.count = s.count - 1; return s; };
const solved = { swarm, describe, onCrystal: capped, stingDamage, canBurn, onShake };
const solvedSource = 'export const swarm = { name: "Светлячки", color: "gold", count: 2, power: 2 };\nexport function describe(swarm) { return swarm.name + " · светлячков " + swarm.count; }\nfunction canJoin(swarm) { return swarm.count < 5; }\nexport function onCrystal(swarm) { if (canJoin(swarm)) { swarm.count = swarm.count + 1; } return swarm; }\nexport function stingDamage(swarm) { return swarm.count * swarm.power; }\nexport function canBurn(swarm) { return swarm.count >= 3; }\nexport function onShake(swarm) { if (swarm.count > 0) { swarm.count = swarm.count - 1; } return swarm; }\n';
function workshop(raw = solved, { inside = true, received = true } = {}) {
  const g = createGame(config);
  setForge(g, FORGE_DEFAULTS); g.weaponsReceived = true; g.weapon = 'hammer';
  setForest(g, FOREST_DEFAULTS); setArtifact(g, raw); startGame(g);
  if (inside) enterForest(g, { quiet: true });
  if (received && g.swarm) g.swarmReceived = true;
  return g;
}
function advance(g, input, seconds) { for (let t = 0; t < seconds - 0.0001; t += 1 / 60) updateGame(g, input, 1 / 60); }
const hit = g => { g.pulseCooldown = 0; updateGame(g, { pulse: true }, 1 / 60); };
const nearTreant = g => { g.player.x = g.treant.x - 50; g.player.y = g.treant.y; g.treant.chasing = true; g.player.invincible = 5; };
test.afterEach(() => { setArea('island'); setWorkshopOpen(false); });

test('заготовка мастерской: без объекта, с меткой «РОЙ»; объект в файле без export игра не видит', () => {
  assert.deepEqual(Object.keys(template), []);
  assert.match(templateSource, /РОЙ/);
  assert.equal(validateArtifact(template).status, 'missing');
  assert.equal(evaluateArtifact(template, templateSource).object.status, 'missing');
  assert.match(evaluateArtifact(template, 'const swarm = { name: "x", color: "gold", count: 2, power: 2 };').object.message, /нужен export перед const/);
});
test('объект роя: четыре отделения; не объект, пропавшее отделение и неверный тип — ошибки, незнакомый цвет — предупреждение', () => {
  assert.deepEqual(validateArtifact({ swarm }), { settings: { ...swarm }, status: 'ok', warnings: [], errors: [] });
  assert.match(validateArtifact({ swarm: 'Светлячки' }).errors[0].text, /текст "Светлячки" — а здесь нужен объект в фигурных скобках/);
  assert.match(validateArtifact({ swarm: [1, 2] }).errors[0].text, /список в квадратных скобках/);
  const noColor = validateArtifact({ swarm: { name: 'X', count: 2, power: 2 } });
  assert.equal(noColor.errors[0].key, 'color'); assert.match(noColor.errors[0].text, /нет такого отделения.*color: "gold"/);
  const text = validateArtifact({ swarm: { ...swarm, count: '2' } });
  assert.equal(text.errors[0].key, 'count'); assert.match(text.errors[0].text, /текст "2" — а здесь нужно число: убери кавычки/);
  const noPower = validateArtifact({ swarm: { name: 'X', color: 'gold', count: 2 } });
  assert.equal(noPower.errors[0].key, 'power');
  const color = validateArtifact({ swarm: { ...swarm, color: 'rainbow' } });
  assert.deepEqual(color.errors, []); assert.equal(color.settings.color, 'gold'); assert.match(color.warnings[0], /не знает цвет «rainbow»/);
  assert.equal(validateArtifact({ swarm: { ...swarm, color: 'синий' } }).settings.color, 'blue');
  const many = validateArtifact({ swarm: { ...swarm, count: 42.7, power: 100 } });
  assert.equal(many.settings.count, SWARM_MAX); assert.equal(many.settings.power, 20); assert.equal(many.warnings.length, 2);
  assert.ok(COLOR_NAMES.includes('white') && COLOR_NAMES.includes('gold'));
  assert.equal(findSlotLine(solvedSource, 'swarm'), 1);
  assert.equal(findSlotLine('export const swarm = { name: "X", count: "2" };', 'count'), 1, 'объект в одну строку — строка объекта');
  assert.equal(findSlotLine('export const swarm = {\n  name: "X",\n  count: 2\n};', 'count'), 3);
});
test('заказы мастерской: подпись по кусочкам, объект после onCrystal, число жала, да/нет огня, потеря; скрытые случаи', () => {
  const results = evaluateArtifact(solved, solvedSource);
  assert.deepEqual(['object', 'describe', 'join', 'cap', 'sting', 'burn', 'shake'].map(k => results[k].status), Array(7).fill('passed'));
  assert.equal(results.helper, 'canJoin');
  const noName = runArtifactOrder(DESCRIBE_ORDER, { describe: s => 'светлячков ' + s.count });
  assert.equal(noName.status, 'failed'); assert.match(noName.message, /describe\(\{ name: "Искры", color: "red", count: 7, power: 2 \}\): в ответе "светлячков 7" не хватает "Искры"/);
  const noReturn = evaluateArtifact({ swarm, onCrystal: s => { s.count++; } }, '').join;
  assert.equal(noReturn.status, 'failed'); assert.match(noReturn.message, /ничего не вернула — верни swarm в конце/);
  const noCap = runArtifactOrder(CAP_ORDER, { onCrystal });
  assert.equal(noCap.status, 'failed'); assert.match(noCap.message, /count: 5, power: 2 \}\): жду .*count: 5.*получил .*count: 6/);
  const plus = runArtifactOrder(STING_ORDER, { stingDamage: s => s.count + s.power });
  assert.equal(plus.status, 'failed'); assert.match(plus.message, /stingDamage\(\{ name: "Светлячки", color: "gold", count: 3, power: 2 \}\): жду 6, получил 5/);
  assert.match(runArtifactOrder(STING_ORDER, { stingDamage: s => s.cont * s.power }).message, /получилось NaN/);
  assert.match(runArtifactOrder(STING_ORDER, { stingDamage: () => 'много' }).message, /нужно число, а получилось "много"/);
  const strict = runArtifactOrder(BURN_ORDER, { canBurn: s => s.count > 3 });
  assert.equal(strict.status, 'failed'); assert.match(strict.message, /count: 3, power: 2 \}\): жду true, получил false/);
  assert.match(runArtifactOrder(BURN_ORDER, { canBurn: s => s.count }).message, /жду true или false, получил 3/);
  assert.match(runArtifactOrder(BURN_ORDER, { canBurn: () => {} }).message, /где return сравнение/);
  const faked = runArtifactOrder(BURN_ORDER, { canBurn: s => s.count === 3 || s.count === 5 });
  assert.match(faked.message, /Проверка на другом объекте/);
  const negative = runArtifactOrder(SHAKE_ORDER, { onShake: s => { s.count--; return s; } });
  assert.equal(negative.status, 'failed'); assert.match(negative.message, /count: 0, power: 2 \}\): жду .*count: 0.*получил .*count: -1/);
  assert.match(runArtifactOrder(BURN_ORDER, {}, 'function canBurn(swarm) { return true; }').message, /нужен export перед function/);
  assert.match(runArtifactOrder(BURN_ORDER, { canBurm: canBurn }).message, /а в файле есть canBurm/);
  assert.ok(deepEqual({ a: 1, b: [1, 2] }, { b: [1, 2], a: 1 })); assert.ok(!deepEqual({ a: 1 }, { a: 1, b: 2 }));
  assert.equal(describeAny({ name: 'X', count: 3, deep: { a: 1 } }), '{ name: "X", count: 3, deep: {…} }');
});
test('в игре: подпись, новичок, жало, огонь и потеря через функции ученика; без функций — поведение по умолчанию и предупреждение', () => {
  assert.deepEqual(labelFor({}, swarm), { text: 'Светлячки ✦ 2', warning: '' });
  assert.equal(labelFor({ describe }, swarm).text, 'Светлячки · светлячков 2');
  assert.match(labelFor({ describe: () => 5 }, swarm).warning, /вернула 5, а нужен текст/);
  assert.equal(joinFor({}, swarm).missing, true);
  assert.deepEqual([joinFor({ onCrystal }, swarm).item.count, joinFor({ onCrystal }, swarm).changed], [3, true]);
  assert.match(joinFor({ onCrystal: s => { s.count++; } }, swarm).warning, /верни swarm в конце/);
  const over = joinFor({ onCrystal }, { ...swarm, count: SWARM_MAX });
  assert.deepEqual([over.item.count, over.changed, over.capped], [SWARM_MAX, false, true]);
  assert.equal(stingFor({}, swarm).missing, true);
  assert.deepEqual(stingFor({ stingDamage }, { ...swarm, count: 3 }), { damage: 6, warning: '' });
  assert.match(stingFor({ stingDamage: () => {} }, swarm).warning, /где return\? Рой не жалит/);
  assert.match(stingFor({ stingDamage: s => s.cont * 2 }, swarm).warning, /NaN/);
  assert.equal(stingFor({ stingDamage: () => -4 }, swarm).damage, 0);
  assert.equal(burnFor({}, swarm).missing, true);
  assert.deepEqual([burnFor({ canBurn }, { ...swarm, count: 3 }).burns, burnFor({ canBurn }, swarm).burns], [true, false]);
  assert.match(burnFor({ canBurn: () => 'да' }, swarm).warning, /нужно true или false/);
  assert.equal(shakeFor({}, swarm).missing, true);
  assert.deepEqual([shakeFor({ onShake }, swarm).item.count, shakeFor({ onShake }, { ...swarm, count: 0 }).item.count], [1, 0]);
});
test('мастерская на поляне: дверь и кристаллы достижимы; лампа — четвёртый круг света; Древень в коре только с мастерской', () => {
  const g = workshop(undefined, { received: false });
  assert.equal(g.area, 'forest'); assert.equal(g.treant.bark, true);
  assert.ok(canStand(WORKSHOP.door.x, WORKSHOP.door.y), 'порог мастерской свободен');
  assert.ok(!canStand(WORKSHOP.hut.x, WORKSHOP.hut.y - 30), 'в стену мастерской не пройти');
  const step = 8, key = (x, y) => `${Math.round(x)},${Math.round(y)}`;
  const seen = new Set([key(FOREST_ENTRY.x, FOREST_ENTRY.y)]), queue = [FOREST_ENTRY];
  for (let i = 0; i < queue.length; i++) for (const [dx, dy] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
    const x = queue[i].x + dx, y = queue[i].y + dy;
    if (x < 0 || y < 0 || x >= COLS * TILE || y >= ROWS * TILE || seen.has(key(x, y)) || !canStand(x, y)) continue;
    seen.add(key(x, y)); queue.push({ x, y });
  }
  const reachable = (x, y) => [...seen].some(k => { const [sx, sy] = k.split(',').map(Number); return Math.hypot(sx - x, sy - y) < 24; });
  assert.ok(reachable(WORKSHOP.door.x, WORKSHOP.door.y), 'дверь мастерской недостижима');
  for (const c of FOREST_CRYSTALS) assert.ok(reachable(c.x, c.y), `кристалл леса ${c.x},${c.y} недостижим`);
  assert.equal(g.forestCrystals.length, 5); assert.equal(activeLights(g).length, 4); assert.equal(g.lanterns.length, 3, 'фонари урока 04 не тронуты');
  removeArtifact(g); assert.equal(activeLights(g).length, 3); assert.equal(g.forestCrystals.length, 0); assert.equal(g.treant.bark, false, 'без мастерской Древень как в уроке 04');
  setArea('island');
});
test('вход в мастерскую выпускает рой из банки; без объекта банка пуста; рой остаётся после новой попытки', () => {
  const g = workshop(undefined, { received: false });
  assert.equal(swarmActive(g), false);
  g.player.x = WORKSHOP.door.x; g.player.y = WORKSHOP.door.y + 36;
  advance(g, { up: true }, 0.6);
  assert.equal(g.swarmReceived, true); assert.ok(g.events.some(e => e.type === 'swarm-received' && e.name === 'Светлячки' && e.count === 2));
  assert.ok(g.events.some(e => e.type === 'workshop-enter' && e.swarm)); assert.equal(g.workshopVisits, 1);
  assert.equal(g.swarm.label, 'Светлячки · светлячков 2'); assert.equal(g.swarm.flights.length, 2, 'оба светлячка летят из банки');
  advance(g, {}, 0.2); assert.equal(g.workshopVisits, 1, 'стоя на пороге, второй раз не входим');
  const again = restartGame(g);
  assert.equal(again.swarmReceived, true); assert.equal(again.area, 'forest'); assert.ok(again.workshop); assert.equal(again.treant.bark, true);
  const empty = workshop({}, { received: false });
  empty.player.x = WORKSHOP.door.x; empty.player.y = WORKSHOP.door.y; enterWorkshop(empty);
  assert.equal(empty.swarm, null); assert.ok(empty.texts.some(t => /Банка пуста/.test(t.text)));
  assert.ok(empty.events.some(e => e.type === 'workshop-enter' && e.swarm === false));
});
test('кристалл леса зовёт светлячка; предел игры 9; свой предел 5 говорит «рой полон»; кристалл возвращается', () => {
  const g = workshop({ ...solved, onCrystal });
  const c = g.forestCrystals[0];
  g.player.x = c.x; g.player.y = c.y; updateGame(g, {}, 1 / 60);
  assert.equal(c.taken, true); assert.equal(g.score, 5);
  assert.equal(g.swarm.item.count, 3); assert.equal(g.swarm.label, 'Светлячки · светлячков 3');
  assert.ok(g.events.some(e => e.type === 'forest-crystal')); assert.ok(g.events.some(e => e.type === 'swarm-join' && e.changed && e.count === 3));
  assert.ok(g.texts.some(t => t.text === '✦ 3'));
  g.player.x = FOREST_ENTRY.x + 40; g.player.y = FOREST_ENTRY.y;
  advance(g, {}, CRYSTAL_RESPAWN + 0.5); assert.equal(c.taken, false, 'кристалл леса вернулся');
  for (let i = 0; i < 12; i++) joinSwarm(g, c);
  assert.equal(g.swarm.item.count, SWARM_MAX); assert.ok(g.events.some(e => e.type === 'swarm-full' && e.byGame));
  const own = workshop();
  for (let i = 0; i < 7; i++) joinSwarm(own, own.forestCrystals[1]);
  assert.equal(own.swarm.item.count, 5);
  assert.ok(own.events.some(e => e.type === 'swarm-full' && !e.byGame)); assert.ok(own.texts.some(t => t.text === 'рой полон'));
  const silent = workshop({ swarm, describe });
  joinSwarm(silent, silent.forestCrystals[0]);
  assert.equal(silent.swarm.item.count, 2); assert.match(silent.swarmWarning, /ждёт функцию onCrystal/); assert.ok(silent.events.some(e => e.type === 'swarm-join' && e.missing));
});
test('кора: оружие стучит впустую, рой жалит раз в секунду, от трёх светлячков кора горит и молот снова бьёт', () => {
  const g = workshop(); nearTreant(g);
  hit(g);
  assert.equal(g.treant.health, 140, 'по коре урона нет'); assert.ok(g.texts.some(t => t.text === '0 · кора')); assert.ok(g.events.some(e => e.type === 'treant-bark'));
  // Два светлячка жалят на 4, но кору не поджигают.
  advance(g, {}, STING_INTERVAL + 0.05);
  assert.equal(g.treant.health, 136); assert.ok(g.events.some(e => e.type === 'sting' && e.damage === 4 && !e.burning)); assert.equal(g.treant.burning, 0);
  assert.ok(g.texts.some(t => t.text === '-4 · рой'));
  // Третий светлячок: укус 6, «КОРА ГОРИТ!», молот проходит.
  joinSwarm(g, g.forestCrystals[0]); nearTreant(g); g.player.invincible = 5;
  advance(g, {}, STING_INTERVAL + 0.05);
  assert.ok(g.events.some(e => e.type === 'bark-burn' && e.count === 3)); assert.ok(g.treant.burning > 0); assert.ok(g.texts.some(t => t.text === 'КОРА ГОРИТ!'));
  const before = g.treant.health; hit(g);
  assert.equal(g.treant.health, before - FORGE_DEFAULTS.hammerDamage, 'горящая кора пропускает молот');
  advance(g, {}, BURN_TIME + 0.2);
  // Без укусов кора гаснет; но рой рядом жалит снова, так что отойдём.
  g.player.x = 80; g.player.y = g.treant.y; g.treant.chasing = false; advance(g, {}, BURN_TIME + 0.2);
  assert.equal(g.treant.burning, 0); nearTreant(g); hit(g); assert.ok(g.texts.some(t => t.text === '0 · кора'), 'погасла — снова кора');
  // Без stingDamage рой кружит, но не жалит.
  const idle = workshop({ swarm: { ...swarm, count: 3 }, describe, onCrystal, canBurn }); nearTreant(idle);
  advance(idle, {}, STING_INTERVAL + 0.05);
  assert.equal(idle.treant.health, 140); assert.ok(idle.events.some(e => e.type === 'swarm-idle')); assert.match(idle.swarmWarning, /stingDamage/);
  // Без canBurn жалит, но кора не горит никогда.
  const noBurn = workshop({ swarm: { ...swarm, count: 5 }, describe, onCrystal, stingDamage }); nearTreant(noBurn);
  advance(noBurn, {}, STING_INTERVAL + 0.05);
  assert.equal(noBurn.treant.health, 130); assert.equal(noBurn.treant.burning, 0); noBurn.pulseCooldown = 0; hit(noBurn); assert.equal(noBurn.treant.health, 130);
  // Рой добивает сам: Древень побеждён укусами.
  const slow = workshop({ swarm: { ...swarm, count: 9, power: 20 }, describe, stingDamage }); nearTreant(slow); slow.player.invincible = 99;
  advance(slow, {}, STING_INTERVAL + 0.05);
  assert.equal(slow.treant.defeated, true); assert.ok(slow.events.some(e => e.type === 'treant-defeated'));
});
test('удар Древня разгоняет рой; onShake отнимает светлячка; без неё рой только разлетается', () => {
  const untilHit = g => { for (let i = 0; i < 90 && g.player.health === 100; i++) updateGame(g, {}, 1 / 60); };
  const g = workshop({ ...solved, swarm: { ...swarm, count: 3 } });
  g.player.x = g.treant.x - 20; g.player.y = g.treant.y; g.player.invincible = 0; g.treant.chasing = true;
  untilHit(g);
  assert.ok(g.player.health < 100, 'удар прошёл: рой не щит'); assert.equal(g.swarm.item.count, 2); assert.ok(g.swarm.scatter > 0);
  assert.ok(g.events.some(e => e.type === 'swarm-shake' && e.lost === 1 && e.count === 2)); assert.ok(g.texts.some(t => t.text === '−1 ✦'));
  const keep = workshop({ swarm: { ...swarm, count: 3 }, describe, onCrystal, stingDamage, canBurn });
  keep.player.x = keep.treant.x - 20; keep.player.y = keep.treant.y; keep.player.invincible = 0; keep.treant.chasing = true;
  untilHit(keep);
  assert.equal(keep.swarm.item.count, 3); assert.ok(keep.events.some(e => e.type === 'swarm-shake' && e.lost === 0));
  shakeSwarm(workshop(undefined, { received: false }));
});
test('сохранение файла пересобирает рой; рой в руке остаётся; без объекта — банка пуста', () => {
  const g = workshop();
  setArtifact(g, { ...solved, swarm: { ...swarm, count: 4, power: 5 } });
  assert.equal(g.swarm.item.count, 4); assert.equal(g.swarm.item.power, 5); assert.equal(g.swarmReceived, true, 'выпущенный рой остаётся с героем');
  setArtifact(g, {}); assert.equal(g.swarm, null); assert.equal(g.swarmReceived, false); assert.equal(g.artifactStatus, 'missing');
  const bad = setArtifact(g, { swarm: 'нет' }); assert.equal(bad.status, 'invalid'); assert.equal(g.swarm, null);
  removeForest(g); assert.equal(g.workshop, null);
});
test('маршруты урока 05: объект и подпись → мастерская; новичок и жало → укус; огонь → кора горела', () => {
  const fresh = freshArtifactEvidence();
  const none = evaluateArtifact(template, templateSource);
  assert.deepEqual(evaluateArtifactMission('easy', none, fresh), { configured: false, tested: false });
  const half = evaluateArtifact({ swarm, describe }, '');
  assert.deepEqual(evaluateArtifactMission('easy', half, fresh), { configured: true, tested: false });
  assert.equal(evaluateArtifactMission('easy', half, { ...fresh, workshop: true }).tested, true);
  assert.equal(evaluateArtifactMission('easy', half, { ...fresh, workshop: true }, ['warning']).tested, false);
  assert.equal(evaluateArtifactMission('normal', half, fresh).configured, false);
  const full = evaluateArtifact(solved, solvedSource);
  assert.deepEqual(evaluateArtifactMission('normal', full, { ...fresh, stings: 1 }), { configured: true, tested: true });
  assert.deepEqual(evaluateArtifactMission('challenge', full, fresh), { configured: true, tested: false });
  assert.equal(evaluateArtifactMission('challenge', full, { ...fresh, burned: true }).tested, true);
  assert.deepEqual(Object.keys(artifactMissions), ['easy', 'normal', 'challenge']);
  assert.ok(LESSONS.includes(5)); assert.equal(parseCurrentLesson('Сейчас изучаем [урок 05 — Мастерская](lesson-05.md).'), 5);
  assert.deepEqual(EVIDENCE_KEYS['lesson-05'], ['workshop', 'joined', 'stings', 'burned', 'full', 'treantDefeated']);
});
test('сброс мастерской возвращает заготовку и сохраняет копию в lesson-05; полный сброс включает artifact.js', async t => {
  const root = await mkdtemp(resolve(tmpdir(), 'blockquest-artifact-reset-')); t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(resolve(root, 'student')); await mkdir(resolve(root, 'scripts/templates'), { recursive: true });
  for (const name of ['config', 'rules', 'artifact']) {
    await writeFile(resolve(root, `scripts/templates/${name}.js`), `template ${name}`);
    await writeFile(resolve(root, `student/${name}.js`), `my ${name}`);
  }
  const backup = await resetLesson(root, { confirmed: true, exercise: 'artifact' });
  assert.match(backup, /lesson-05-/);
  assert.equal(await readFile(resolve(root, 'student/artifact.js'), 'utf8'), 'template artifact');
  assert.equal(await readFile(resolve(backup, 'artifact.js'), 'utf8'), 'my artifact');
  await writeFile(resolve(root, 'student/artifact.js'), 'again');
  await resetLesson(root, { confirmed: true });
  assert.equal(await readFile(resolve(root, 'student/artifact.js'), 'utf8'), 'template artifact');
});
