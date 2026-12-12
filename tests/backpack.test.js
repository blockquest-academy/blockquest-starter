import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createGame, startGame, updateGame, setForge, setForest, setArtifact, setBackpack, removeBackpack, enterForest, pressSlot, heldWeapon, activeLights, shrouded, drillQuestion, drillRounds } from '../games/blockquest/src/engine/game.js';
import { validateBomb, validateBelt, validateBackpack, canBreakFor, takeFor, putFor, canOpenFor, chooseSlotFor, blastFor, evaluateBackpack, findPackLine, packExample, ROCKS, DOOR, FINDS, BLAST_RADIUS, PACK_ORDERS } from '../games/blockquest/src/engine/backpack.js';
import { TENT, TRAIL, TRAIL_MAP, FOREST_MAP, WORLD_COLS, WORLD_WIDTH, DUNGEON_X } from '../games/blockquest/src/world/forest.js';
import { canStand, setArea, isTrailOpen } from '../games/blockquest/src/world/island.js';
import { EVIDENCE_KEYS } from '../games/blockquest/src/engine/evidence.js';
import { LESSONS, parseCurrentLesson } from '../games/blockquest/src/ui/guardian-missions.js';
import { backpackMissions, evaluatePackMission, freshPackEvidence } from '../games/blockquest/src/ui/backpack-missions.js';
import * as config from '../scripts/templates/config.js';
import * as forge from '../scripts/templates/forge.js';
import * as forest from '../scripts/templates/forest.js';

const solution = (extra = {}) => ({
  bomb: { name: 'Бомба', color: 'red', power: 40, fuse: 1 },
  canBreak: (bomb, rock) => bomb.power >= rock.strength,
  backpack: ['sword', 'axe', 'bomb'],
  take: (backpack, slot) => backpack[slot],
  put: (backpack, slot, item) => { backpack[slot] = item.name; return backpack; },
  canOpen: (backpack, slot, door) => backpack[slot] === door.need,
  ...extra,
});
const swarm = { swarm: { name: 'Светлячки', color: 'gold', count: 2, power: 2 }, onCrystal: s => { s.count = s.count + 1; return s; } };
// По умолчанию зал плит уже пройден (решётка открыта): остальные тесты идут дальше по подземелью.
function forestGame(module, { drill = true } = {}) {
  const game = createGame(config, () => undefined);
  setForge(game, forge); game.weaponsReceived = true; setForest(game, forest);
  setBackpack(game, module);
  if (drill) { Object.assign(game.pack.drill, { done: true, passed: true, round: 5 }); game.pack.grate.open = 1; }
  enterForest(game, { quiet: true }); startGame(game);
  game.events.length = 0;
  return game;
}
const tick = (game, input = {}, frames = 1) => { for (let i = 0; i < frames; i++) updateGame(game, input, 1 / 60); };
const place = (game, x, y) => Object.assign(game.player, { x, y, invincible: 99 });
const said = game => game.texts.map(t => t.text);
const events = game => game.events.map(e => typeof e === 'string' ? e : e.type);
const noSlimes = game => { for (const m of game.pack.monsters) { m.dead = true; m.respawn = 9999; } };

test('урок 06: объект bomb — пропажа, не объект, типы и пределы', () => {
  assert.equal(validateBomb(undefined).status, 'missing');
  assert.match(validateBomb('бомба').errors[0].text, /нужен объект в фигурных скобках/);
  assert.match(validateBomb([1, 2]).errors[0].text, /список в квадратных скобках/);
  const typed = validateBomb({ name: 'Бомба', color: 'red', power: '20' });
  assert.equal(typed.status, 'invalid'); assert.deepEqual(typed.errors.map(e => e.slot), ['power', 'fuse']);
  assert.match(typed.errors[0].text, /убери кавычки/); assert.match(typed.errors[1].text, /нет такого отделения/);
  const ok = validateBomb({ name: ' Бабах ', color: 'Красный', power: 60, fuse: 0 });
  assert.equal(ok.status, 'ok'); assert.deepEqual(ok.settings, { name: 'Бабах', color: 'red', power: 50, fuse: 1 }); assert.equal(ok.warnings.length, 2);
  assert.match(validateBomb({ name: 'Б', color: 'серый', power: 20, fuse: 2 }).warnings[0], /не знает цвет/);
  assert.equal(validateBomb({ name: 'Д', color: 'orange', power: 80, fuse: 3 }, 'dynamite').settings.power, 80);
  assert.equal(findPackLine('// x\nexport const bomb = {\n  power: 1 };\nexport const backpack = [];', 'backpack'), 4);
  assert.match(packExample('backpack'), /\["sword", "axe", "hammer"\]/); assert.match(packExample('bomb'), /export const bomb = \{/);
});

test('урок 06: массив backpack — не список, не текст, опечатка, длина, динамит без объекта', () => {
  assert.equal(validateBelt(undefined).status, 'missing');
  assert.match(validateBelt({ a: 1 }).errors[0].text, /нужен список в квадратных скобках/);
  assert.match(validateBelt(['sword', 5, 'axe']).errors[0].text, /backpack\[1\].*текст в кавычках/);
  const typo = validateBelt(['sowrd', 'axe', 'bomb']);
  assert.equal(typo.known, false); assert.match(typo.warnings[0], /не знает предмет "sowrd".*"sword"/);
  const short = validateBelt(['sword', 'axe']);
  assert.deepEqual(short.items, ['sword', 'axe', undefined]); assert.equal(short.known, false); assert.match(short.warnings[0], /слотов на поясе три/);
  assert.deepEqual(validateBelt(['sword', 'axe', 'bomb', 'key']).items, ['sword', 'axe', 'bomb']);
  assert.match(validateBelt(['sword', 'axe', 'dynamite']).warnings[0], /объекта dynamite в файле нет/);
  assert.equal(validateBelt(['sword', 'axe', 'dynamite'], { dynamite: true }).known, true);
  const all = validateBackpack(solution());
  assert.deepEqual(all.errors, []); assert.deepEqual(all.warnings, []); assert.equal(all.belt.known, true);
});

test('урок 06: вызовы функций ученика — нет функции, не тот ответ, верный ответ', () => {
  const s = solution(), bomb = s.bomb;
  assert.equal(canBreakFor({}, bomb, ROCKS.test).missing, true);
  assert.equal(canBreakFor(s, bomb, ROCKS.test).breaks, true); assert.equal(canBreakFor(s, bomb, ROCKS.cliff).breaks, false);
  assert.match(canBreakFor({ canBreak: () => 1 }, bomb, ROCKS.test).warning, /true или false/);
  assert.match(canBreakFor({ canBreak: () => {} }, bomb, ROCKS.test).warning, /где return/);
  assert.match(canBreakFor({ canBreak: () => stone.strength }, bomb, ROCKS.test).warning, /имя stone не найдено/);
  assert.equal(takeFor(s, ['sword', 'axe', 'bomb'], 2).item, 'bomb'); assert.equal(takeFor(s, ['sword', 'axe', 'bomb'], 3).item, undefined);
  assert.match(takeFor({ take: () => 7 }, ['sword'], 0).warning, /только слово из рюкзака/);
  const belt = ['sword', 'axe', 'bomb'];
  assert.deepEqual(putFor(s, belt, 1, FINDS.key).belt, ['sword', 'key', 'bomb']); assert.deepEqual(belt, ['sword', 'axe', 'bomb'], 'игра отдаёт функции копию пояса');
  assert.equal(putFor({}, belt, 0, FINDS.key).missing, true);
  assert.match(putFor({ put: (b, slot, item) => { b[slot] = item.name; } }, belt, 0, FINDS.key).warning, /верни backpack/);
  assert.match(putFor({ put: (b, slot, item) => { b[slot] = item; return b; } }, belt, 0, FINDS.key).warning, /item\.name/);
  assert.match(putFor({ put: b => { b[3] = 'key'; return b; } }, belt, 0, FINDS.key).warning, /три слота/);
  const keyBelt = ['key', 'axe', 'bomb'];
  assert.equal(canOpenFor(s, keyBelt, 0, DOOR).opens, true); assert.equal(canOpenFor(s, keyBelt, 2, DOOR).opens, false); assert.equal(canOpenFor(s, keyBelt, 3, DOOR).opens, false);
  assert.equal(canOpenFor({}, keyBelt, 0, DOOR).missing, true);
  // canOpen зовёт take ученика: одна функция, два вызывающих — игра и свой код
  const take = (backpack, slot) => backpack[slot];
  assert.equal(canOpenFor({ take, canOpen: (backpack, slot, door) => { const hand = take(backpack, slot); return hand === door.need; } }, keyBelt, 0, DOOR).opens, true);
  assert.equal(chooseSlotFor({ chooseSlot: (b, item) => item.name === 'key' ? 0 : 2 }, belt, FINDS.potion).slot, 2);
  assert.match(chooseSlotFor({ chooseSlot: () => 3 }, belt, FINDS.key).warning, /слоты — 0, 1 и 2/);
  assert.deepEqual(blastFor({}, bomb), { radius: BLAST_RADIUS, damage: 40, custom: false, warning: '' });
  assert.deepEqual(blastFor({ blast: b => ({ damage: b.power * 2, radius: b.power + 40 }) }, bomb), { radius: 80, damage: 80, custom: true, warning: '' });
  assert.equal(blastFor({ blast: () => ({ damage: 1, radius: 9999 }) }, bomb).radius, 150);
  assert.match(blastFor({ blast: () => 5 }, bomb).warning, /нужен объект/);
});

test('урок 06: таблицы лаборатории ловят готовые числа и слова вместо отделений и имён из скобок', () => {
  const good = evaluateBackpack(solution(), '');
  for (const key of ['bomb', 'belt', ...Object.keys(PACK_ORDERS)]) assert.equal(good[key].status, 'passed', key);
  const literal = evaluateBackpack(solution({ canBreak: bomb => bomb.power >= 30, take: backpack => backpack[0], put: (b, slot, item) => { b[2] = item.name; return b; }, canOpen: (backpack, slot) => backpack[slot] === 'key' }), '');
  for (const key of Object.keys(PACK_ORDERS)) assert.equal(literal[key].status, 'failed', key);
  assert.match(literal.canBreak.message, /canBreak\(.*Скала.*\): жду false, получил true/);
  const blank = evaluateBackpack({}, 'function take(backpack, slot) { return backpack[slot]; }\nconst bomb = {};');
  assert.equal(blank.bomb.status, 'missing'); assert.match(blank.bomb.message, /нужен export перед const/);
  assert.match(blank.take.message, /нужен export перед function/); assert.match(blank.put.message, /export function put\(backpack, slot, item\)/);
  assert.match(evaluateBackpack({ tke: () => 1 }, '').take.message, /а в файле есть tke/);
  assert.equal(evaluatePackMission('easy', good, { ...freshPackEvidence(), cracked: true }).tested, true);
  assert.equal(evaluatePackMission('normal', good, freshPackEvidence()).tested, false);
  assert.equal(evaluatePackMission('challenge', literal, { ...freshPackEvidence(), vault: true }).configured, false);
  assert.equal(Object.keys(backpackMissions).join(), 'easy,normal,challenge');
});

test('урок 06: Древня нет, проход закрыт стеной чащи с лианами, палатка светит костром', () => {
  const game = forestGame(solution());
  assert.equal(game.treant, null); assert.equal(isTrailOpen(), true);
  assert.equal(TRAIL_MAP.length, FOREST_MAP.length); assert.ok(TRAIL_MAP.every(row => row.length === WORLD_COLS)); assert.equal(WORLD_WIDTH, WORLD_COLS * 32); assert.ok(WORLD_WIDTH > 960 * 2 - 1);
  setArea('forest');
  assert.equal(canStand(TRAIL.lianas.x, TRAIL.lianas.y), false, 'лианы закрывают проход');
  assert.equal(canStand(TRAIL.pile.x, TRAIL.pile.y), false); assert.equal(canStand(TRAIL.door.x, TRAIL.door.y), false);
  assert.equal(canStand(TRAIL.lianas.x - 34, TRAIL.lianas.y), true); assert.equal(canStand(TRAIL.key.x, TRAIL.key.y + 8), true);
  assert.equal(canStand(TENT.bench.x - 18, TENT.bench.y + 16), true); assert.equal(canStand(TENT.rock.x - 24, TENT.rock.y + 2), true);
  assert.ok(activeLights(game).some(light => light.key === 'tent'));
  assert.deepEqual(game.pack.pickups.map(p => p.name), ['key']);
  removeBackpack(game); tick(game);
  assert.equal(isTrailOpen(), false); assert.equal(game.pack, null);
});

test('урок 06: без массива ученика пояс игры работает как раньше; с массивом клавиши показывают слот, а в руку достаёт take', () => {
  const blank = forestGame({});
  assert.equal(blank.pack.own, false); assert.deepEqual(blank.pack.belt, ['sword', 'axe', 'hammer']); assert.equal(heldWeapon(blank), 'sword');
  pressSlot(blank, 2); assert.equal(blank.weapon, 'hammer'); assert.equal(blank.pack.handSlot, 2);
  const noTake = forestGame({ backpack: ['sword', 'axe', 'hammer'] });
  assert.equal(noTake.pack.own, true); assert.equal(noTake.pack.packed, true); assert.equal(heldWeapon(noTake), null); assert.equal(noTake.pack.note, 'рука пуста: напиши take');
  place(noTake, 300, 300); tick(noTake, { pulse: true }); assert.ok(said(noTake).includes('рука пуста: напиши take')); assert.ok(!events(noTake).includes('pulse'));
  pressSlot(noTake, 1); assert.ok(said(noTake).includes('backpack[1] → "axe"')); assert.equal(noTake.pack.peek.slot, 1); assert.equal(heldWeapon(noTake), null, 'показать слот — ещё не взять в руку');
  pressSlot(noTake, 3); assert.ok(said(noTake).includes('backpack[3] → undefined'));
  // первая версия take с цифрой: любая клавиша достаёт слот 0
  const first = forestGame({ backpack: ['axe', 'sword', 'hammer'], take: backpack => backpack[0] });
  assert.equal(heldWeapon(first), 'axe'); assert.equal(first.pack.note, 'take(backpack, 0) → "axe"'); assert.equal(first.pack.handSlot, 0);
  pressSlot(first, 2); assert.equal(first.pack.note, 'take(backpack, 2) → "axe"'); assert.equal(first.pack.handSlot, 0, 'нажал 3, а горит слот 0: функция не слушает клавишу');
  const typo = forestGame({ backpack: ['sowrd', 'axe', 'bomb'], take: (b, slot) => b[slot] });
  assert.equal(typo.pack.packed, false); assert.equal(typo.pack.note, '"sowrd" — такого предмета нет'); assert.equal(heldWeapon(typo), null);
  pressSlot(typo, 3); assert.equal(typo.pack.note, 'в руке пусто: undefined');
  pressSlot(typo, 1); assert.equal(typo.pack.note, 'take(backpack, 1) → "axe"'); assert.equal(heldWeapon(typo), 'axe');
});

test('урок 06: пробный бросок у верстака — фитиль, взрыв и ответ canBreak', () => {
  const weak = forestGame(solution({ bomb: { name: 'Бомба', color: 'red', power: 20, fuse: 1 } }));
  place(weak, TENT.bench.x - 18, TENT.bench.y + 16); tick(weak);
  assert.ok(events(weak).includes('tent-visit'));
  tick(weak, { pulse: true }); assert.equal(weak.pack.bombs.length, 1); assert.equal(weak.pack.bombs[0].test, true);
  tick(weak, {}, 40); assert.equal(weak.pack.bombs[0].landed, true); assert.ok(weak.pack.bombs[0].fuse < 1);
  tick(weak, {}, 70);
  assert.equal(weak.pack.bombs.length, 0); assert.equal(weak.pack.rocks.test.broken, false);
  assert.ok(said(weak).includes('БУМ!')); assert.ok(said(weak).includes('выдержал · canBreak → false'));
  const none = forestGame({ bomb: { name: 'Бомба', color: 'red', power: 50, fuse: 1 } });
  place(none, TENT.bench.x - 18, TENT.bench.y + 16); tick(none); tick(none, { pulse: true }); tick(none, {}, 110);
  assert.ok(said(none).includes('нужна canBreak')); assert.equal(none.pack.rocks.test.broken, false);
  const strong = forestGame(solution());
  place(strong, TENT.bench.x - 18, TENT.bench.y + 16); tick(strong); tick(strong, { pulse: true }); tick(strong, {}, 110);
  assert.equal(strong.pack.rocks.test.broken, true); assert.ok(said(strong).includes('раскололся · canBreak → true'));
  assert.ok(strong.events.some(e => e.type === 'rock-break' && e.rock === 'test'));
  place(strong, TENT.bench.x - 18, TENT.bench.y + 16); tick(strong, {}, 300);
  assert.equal(strong.pack.rocks.test.broken, false, 'пробный камень срастается');
  const empty = forestGame({});
  place(empty, TENT.bench.x - 18, TENT.bench.y + 16); tick(empty); tick(empty, { pulse: true });
  assert.equal(empty.pack.bombs.length, 0); assert.ok(!events(empty).includes('pulse'), 'у верстака пробел не бьёт оружием');
});

test('урок 06: лианы режет только топор, завал берёт только бомба с нужной силой', () => {
  const game = forestGame(solution()); noSlimes(game);
  place(game, TRAIL.lianas.x - 40, TRAIL.lianas.y); tick(game);
  tick(game, { pulse: true }); assert.ok(said(game).includes('0 · лианы')); assert.equal(game.pack.lianas.hp, 3);
  pressSlot(game, 1); assert.equal(heldWeapon(game), 'axe');
  for (let i = 0; i < 3; i++) { tick(game, {}, 70); tick(game, { pulse: true }); }
  assert.equal(game.pack.lianas.cut, true); assert.ok(said(game).includes('Лианы срезаны!'));
  tick(game); setArea('forest'); assert.equal(canStand(TRAIL.lianas.x, TRAIL.lianas.y), true);
  place(game, TRAIL.pile.x - 44, TRAIL.pile.y); tick(game, {}, 70); tick(game, { pulse: true });
  assert.ok(said(game).includes('0 · камень'));
  // герой шёл на восток: бомба летит в завал перед ним
  place(game, TRAIL.pile.x - 90, TRAIL.pile.y); tick(game, { right: true }, 6);
  pressSlot(game, 2); assert.equal(game.pack.hand, 'bomb'); assert.equal(heldWeapon(game), null);
  game.pack.cooldown = 0; tick(game, { pulse: true }); assert.equal(game.pack.bombs.length, 1); assert.equal(game.pack.bombs[0].test, false);
  tick(game, {}, 110);
  assert.equal(game.pack.rocks.pile.broken, true); assert.equal(game.pack.rocks.cliff.broken, false); assert.ok(said(game).includes('Завал взорван!'));
  assert.equal(canStand(TRAIL.pile.x, TRAIL.pile.y), true);
  // обычная бомба скалу не берёт: strength 80
  place(game, TRAIL.cliff.x, TRAIL.cliff.y + 76); tick(game, { up: true }, 6); game.pack.cooldown = 0; tick(game, { pulse: true }); tick(game, {}, 110);
  assert.equal(game.pack.rocks.cliff.broken, false); assert.ok(said(game).includes('выдержал · canBreak → false'));
});

test('урок 06: put кладёт находку в выбранный слот, вытесненный предмет падает рядом; canOpen открывает дверь', () => {
  const game = forestGame(solution()); noSlimes(game);
  Object.assign(game.pack.lianas, { cut: true }); game.pack.rocks.pile.broken = true;
  place(game, TRAIL.key.x + 4, TRAIL.key.y + 8); tick(game, {}, 3);
  assert.equal(game.pack.near?.name, 'key');
  pressSlot(game, 0); tick(game);
  assert.deepEqual(game.pack.belt, ['key', 'axe', 'bomb']); assert.deepEqual(game.pack.pickups.map(p => p.name), ['sword']);
  assert.ok(said(game).includes('put(backpack, 0, key) → ["key", "axe", "bomb"]'));
  assert.ok(game.events.some(e => e.type === 'pack-put' && e.placed && e.slot === 0 && e.dropped[0] === 'sword'));
  // только что выпавший меч не подбирается: клавиша снова достаёт из слота
  assert.equal(game.pack.near, null); pressSlot(game, 0); assert.equal(game.pack.hand, 'key'); assert.deepEqual(game.pack.belt, ['key', 'axe', 'bomb']);
  // дверь: с топором заперта, с ключом открыта
  pressSlot(game, 1); place(game, TRAIL.door.x - 32, TRAIL.door.y); tick(game);
  assert.ok(said(game).includes('заперто · canOpen → false')); assert.equal(game.pack.door.open, false);
  place(game, TRAIL.door.x - 70, TRAIL.door.y); tick(game, {}, 120); pressSlot(game, 0); place(game, TRAIL.door.x - 32, TRAIL.door.y); tick(game);
  assert.equal(game.pack.door.open, true); assert.ok(said(game).includes('Тайник открыт!'));
  place(game, TRAIL.chest.x - 30, TRAIL.chest.y); tick(game);
  assert.equal(game.pack.chest.open, true); assert.ok(game.pack.pickups.some(p => p.name === 'potion')); assert.ok(events(game).includes('vault-open'));
  // зелье: подобрать во второй слот, выпить — лечит и перезаряжается
  place(game, TRAIL.potion.x, TRAIL.potion.y + 6); tick(game, {}, 3); pressSlot(game, 1); pressSlot(game, 1);
  assert.equal(game.pack.hand, 'potion'); game.player.health = 50; game.pack.cooldown = 0; tick(game, { pulse: true });
  assert.equal(game.player.health, 90); assert.ok(game.pack.potion > 11);
  const locked = forestGame(solution({ canOpen: undefined }));
  place(locked, TRAIL.door.x - 32, TRAIL.door.y); tick(locked); assert.ok(said(locked).includes('заперто: нужна canOpen'));
  const noPut = forestGame(solution({ put: undefined }));
  place(noPut, TRAIL.key.x + 4, TRAIL.key.y + 8); tick(noPut, {}, 3); pressSlot(noPut, 0);
  assert.ok(said(noPut).includes('нужна функция put')); assert.deepEqual(noPut.pack.belt, ['sword', 'axe', 'bomb']);
});

test('урок 06: сохранение функций не отнимает ключ, а новый список в файле собирает пояс заново', () => {
  const game = forestGame(solution());
  place(game, TRAIL.key.x + 4, TRAIL.key.y + 8); tick(game, {}, 3); pressSlot(game, 2);
  assert.deepEqual(game.pack.belt, ['sword', 'axe', 'key']);
  setBackpack(game, solution({ canOpen: () => false }));
  assert.deepEqual(game.pack.belt, ['sword', 'axe', 'key'], 'список в файле тот же — пояс остался');
  setBackpack(game, solution({ backpack: ['hammer', 'axe', 'bomb'] }));
  assert.deepEqual(game.pack.belt, ['hammer', 'axe', 'bomb']);
  assert.equal(game.pack.pickups.filter(p => p.name === 'key').length, 1, 'ключ вернулся на место');
  assert.equal(game.treant, null);
  setForest(game, forest); assert.equal(game.treant, null, 'сохранение forest.js не возвращает Древня в урок 06');
  removeBackpack(game); setForest(game, forest); assert.ok(game.treant, 'в уроках 04–05 Древень на месте');
});

test('урок 06: для быстрых — chooseSlot, blast, dynamite и скала', () => {
  const auto = forestGame(solution({ chooseSlot: (backpack, item) => item.name === 'key' ? 0 : 2 }));
  place(auto, TRAIL.key.x + 2, TRAIL.key.y + 4); tick(auto, {}, 3);
  assert.deepEqual(auto.pack.belt, ['key', 'axe', 'bomb']); assert.ok(said(auto).includes('chooseSlot → 0')); assert.ok(events(auto).includes('pack-auto'));
  tick(auto, {}, 30); assert.deepEqual(auto.pack.belt, ['key', 'axe', 'bomb'], 'выпавший меч не подбирается по кругу');
  const wide = forestGame(solution({ blast: bomb => ({ damage: bomb.power * 2, radius: bomb.power + 40 }) }));
  place(wide, TENT.bench.x - 18, TENT.bench.y + 16); tick(wide); tick(wide, { pulse: true });
  assert.equal(wide.pack.bombs[0].radius, 80);
  const boom = forestGame(solution({ dynamite: { name: 'Динамит', color: 'orange', power: 80, fuse: 1 }, backpack: ['sword', 'axe', 'dynamite'] })); noSlimes(boom);
  assert.equal(boom.pack.packed, true);
  place(boom, TRAIL.cliff.x, TRAIL.cliff.y + 76); tick(boom, { up: true }, 6); pressSlot(boom, 2); boom.pack.cooldown = 0; tick(boom, { pulse: true }); tick(boom, {}, 110);
  assert.equal(boom.pack.rocks.cliff.broken, true); assert.ok(said(boom).includes('Скала взорвана!'));
});

test('урок 06: подземелье — продолжение карты; камера едет за героем за лианами, мгла уходит после завала и двери', () => {
  const game = forestGame(solution()); noSlimes(game);
  place(game, TENT.bench.x, TENT.bench.y + 30); tick(game, {}, 30);
  assert.equal(game.pack.camera, 0, 'на поляне камера стоит'); assert.equal(game.pack.reveal.entry, 0);
  assert.equal(shrouded(game.pack, TRAIL.key.x), true); assert.equal(shrouded(game.pack, TRAIL.chest.x), true); assert.equal(shrouded(game.pack, TRAIL.pile.x - 30), true, 'за целыми лианами — мгла');
  assert.equal(shrouded(game.pack, TRAIL.plates[3].x), false, 'зал плит виден сразу');
  game.pack.lianas.cut = true; place(game, TRAIL.lianas.x + 30, TRAIL.lianas.y); tick(game, {}, 120);
  assert.ok(game.pack.camera > 300, 'камера догнала героя'); assert.equal(game.pack.reveal.entry, 1); assert.equal(shrouded(game.pack, TRAIL.pile.x - 30), false); assert.ok(events(game).includes('dungeon-enter')); assert.ok(game.pack.banner || game.pack.entered);
  place(game, DUNGEON_X + 120, TRAIL.pile.y); tick(game, {}, 60);
  assert.ok(game.pack.torches[0].lit > 0, 'факел у входа загорелся'); assert.equal(game.pack.torches.at(-1).lit, 0, 'факел в тайнике ещё тёмный');
  game.pack.rocks.pile.broken = true; tick(game, {}, 120);
  assert.equal(game.pack.reveal.depths, 1); assert.equal(shrouded(game.pack, TRAIL.key.x), false); assert.equal(shrouded(game.pack, TRAIL.chest.x), true, 'тайник скрыт, пока дверь закрыта');
  game.pack.door.open = true; place(game, TRAIL.chest.x - 80, TRAIL.chest.y); tick(game, {}, 150);
  assert.equal(game.pack.reveal.vault, 1); assert.equal(shrouded(game.pack, TRAIL.chest.x), false);
  assert.equal(game.pack.camera, WORLD_WIDTH - 960, 'у тайника камера упёрлась в край мира');
  place(game, TENT.bench.x, TENT.bench.y + 30); tick(game, {}, 200);
  assert.equal(game.pack.camera, 0, 'вернулся на поляну — камера на месте');
});

test('урок 06: зал плит — пять верных ответов подряд открывают решётку, ошибка сбрасывает серию', () => {
  // сойти с плиты и встать на плиту с этим номером: постоял — ответил
  const answer = (game, index) => { place(game, TRAIL.plates[0].x, TRAIL.plates[0].y + 60); tick(game, {}, 2); place(game, TRAIL.plates[index].x, TRAIL.plates[index].y); tick(game, {}, 30); };
  const right = game => drillQuestion(game.pack).accept[0];
  const blank = forestGame({}, { drill: false });
  answer(blank, 0); assert.ok(said(blank).includes('плиты пусты: напиши массив backpack')); assert.equal(blank.pack.drill.round, 0);
  const game = forestGame(solution(), { drill: false });
  tick(game); setArea('forest'); assert.equal(canStand(TRAIL.grate.x, TRAIL.grate.y), false, 'решётка закрыта');
  answer(game, right(game)); answer(game, right(game));
  assert.equal(game.pack.drill.round, 2); assert.ok(said(game).some(text => text.startsWith('✔ backpack[')));
  tick(game, {}, 60); assert.equal(game.pack.drill.round, 2, 'стоять на плите дальше — не новый ответ');
  answer(game, [0, 1, 2, 3].find(index => !drillQuestion(game.pack).accept.includes(index)));
  assert.equal(game.pack.drill.round, 0, 'ошибка сбрасывает серию'); assert.ok(said(game).some(text => text.startsWith('✘ это backpack['))); assert.ok(said(game).includes('серия сброшена: нужно пять подряд'));
  for (let i = 0; i < 5; i++) { assert.equal(game.pack.drill.done, false); answer(game, right(game)); }
  assert.equal(game.pack.drill.done, true); assert.ok(events(game).includes('drill-done')); assert.ok(said(game).includes('Испытание пройдено!'));
  tick(game, {}, 70); setArea('forest'); assert.equal(game.pack.grate.open, 1); assert.equal(canStand(TRAIL.grate.x, TRAIL.grate.y), true, 'решётка ушла в пол');
  // руна повтора: постоял на ней — зал начинается заново с новой серией, решётка остаётся открытой
  assert.equal(game.pack.drill.passed, true);
  place(game, TRAIL.rune.x, TRAIL.rune.y); tick(game, {}, 30); assert.equal(game.pack.drill.done, true, 'короткая остановка на руне зал не перезапускает');
  tick(game, {}, 40); assert.equal(game.pack.drill.done, false); assert.equal(game.pack.drill.round, 0); assert.equal(game.pack.drill.replays, 1);
  assert.ok(events(game).includes('drill-restart')); assert.ok(said(game).includes('Зал плит: ещё раз. Пять верных подряд'));
  setArea('forest'); assert.equal(canStand(TRAIL.grate.x, TRAIL.grate.y), true, 'повтор не закрывает решётку');
  tick(game, {}, 120); assert.equal(game.pack.drill.replays, 1, 'стоять на руне дальше — не новый перезапуск');
  answer(game, [0, 1, 2, 3].find(index => !drillQuestion(game.pack).accept.includes(index))); assert.equal(game.pack.drill.round, 0); assert.equal(game.pack.drill.passed, true);
  game.events.length = 0;
  for (let i = 0; i < 5; i++) answer(game, right(game));
  assert.equal(game.pack.drill.done, true); assert.ok(said(game).includes('Испытание пройдено ещё раз!')); assert.ok(events(game).includes('drill-again')); assert.ok(!events(game).includes('drill-done'), 'повтор не шлёт свидетельство второй раз');
  const untouched = forestGame(solution(), { drill: false }); place(untouched, TRAIL.rune.x, TRAIL.rune.y); tick(untouched, {}, 120);
  assert.equal(untouched.pack.drill.replays, 0, 'пока зал не пройден, руна молчит');
  // серия: слот по номеру, номер по предмету, потом в случайном порядке slot, место предмета и слот за краем
  const rounds = drillRounds(() => 0.5);
  assert.deepEqual(rounds, [{ kind: 'index', index: 1 }, { kind: 'find', item: 1 }, { kind: 'slot', index: 0 }, { kind: 'place', place: 1 }, { kind: 'edge' }]);
  for (let seed = 0; seed < 40; seed++) {
    let n = seed; const random = () => (n = (n * 9301 + 49297) % 233280) / 233280, series = drillRounds(random);
    assert.deepEqual(series.map(r => r.kind).slice(0, 2), ['index', 'find']); assert.deepEqual(series.map(r => r.kind).slice(2).sort(), ['edge', 'place', 'slot']);
    assert.notEqual(series.find(r => r.kind === 'slot').index, series[0].index, 'slot спрашивает другой слот, не тот, что в первом вопросе');
  }
  // ответ нельзя прочитать с плиты: вопрос показывает либо предметы, либо номера
  const asked = forestGame(solution({ backpack: ['bomb', 'axe', 'bomb'] }), { drill: false });
  const ask = round => { asked.pack.drill.round = 0; asked.pack.drill.rounds = [round, { kind: 'edge' }, { kind: 'edge' }, { kind: 'edge' }, { kind: 'edge' }]; return drillQuestion(asked.pack); };
  assert.deepEqual(ask({ kind: 'index', index: 1 }), { show: 'items', code: 'backpack[1] → ?', hint: 'Что вернёт код? Встань на плиту с ответом', text: 'backpack[1] → ? · Что вернёт код? Встань на плиту с ответом', accept: [1] });
  assert.deepEqual(ask({ kind: 'index', index: 0 }).accept, [0, 2], 'одинаковые предметы — одинаково верный ответ');
  const slot = ask({ kind: 'slot', index: 2 }); assert.equal(slot.code, 'const slot = 2;  backpack[slot] → ?'); assert.equal(slot.show, 'items'); assert.deepEqual(slot.accept, [0, 2]);
  const find = ask({ kind: 'find', item: 1 }); assert.equal(find.code, 'backpack[?] → "axe"'); assert.equal(find.show, 'numbers'); assert.equal(find.hint, 'Какой номер вместо «?» — встань на него'); assert.deepEqual(find.accept, [1]);
  assert.deepEqual(ask({ kind: 'find', item: 0 }).accept, [0, 2]);
  assert.deepEqual([0, 1, 2].map(place => { const q = ask({ kind: 'place', place }); return [q.code, q.show, q.accept]; }), [['Первый предмет массива: backpack[?]', 'numbers', [0]], ['Второй предмет массива: backpack[?]', 'numbers', [1]], ['Последний предмет массива: backpack[?]', 'numbers', [2]]]);
  const edge = ask({ kind: 'edge' }); assert.equal(edge.code, 'backpack[3] → ?'); assert.equal(edge.show, 'items'); assert.deepEqual(edge.accept, [3]);
  answer(asked, 2); assert.equal(asked.pack.drill.round, 0, 'плита с предметом — не ответ на backpack[3]'); assert.ok(said(asked).includes('✘ это backpack[2] → "bomb"'));
  ask({ kind: 'edge' }); answer(asked, 3); assert.equal(asked.pack.drill.round, 1); assert.ok(said(asked).includes('✔ backpack[3] → undefined'));
  // в списке два предмета: последний — слот 1, а пустой третий слот отвечает так же, как слот за краем
  const short = forestGame(solution({ backpack: ['sword', 'axe'] }), { drill: false });
  short.pack.drill.rounds = [{ kind: 'place', place: 2 }, { kind: 'edge' }, { kind: 'find', item: 2 }, { kind: 'edge' }, { kind: 'edge' }];
  assert.deepEqual(drillQuestion(short.pack).accept, [1]); short.pack.drill.round = 1; assert.deepEqual(drillQuestion(short.pack).accept, [2, 3]);
  short.pack.drill.round = 2; assert.equal(drillQuestion(short.pack).code, 'backpack[?] → "sword"');
});

test('урок 06: рой урока 05 остаётся с героем, кристаллы леса зовут onCrystal', () => {
  const game = createGame(config, () => undefined);
  setForge(game, forge); game.weaponsReceived = true; setForest(game, forest); setArtifact(game, swarm); game.swarmReceived = true;
  setBackpack(game, solution()); enterForest(game, { quiet: true }); startGame(game);
  assert.equal(game.treant, null); assert.ok(game.forestCrystals.length >= 6);
  const crystal = game.forestCrystals[0]; place(game, crystal.x, crystal.y); tick(game);
  assert.equal(game.swarm.item.count, 3);
});

test('урок 06: заготовка, ключи свидетельств, урок в списке и шаги lesson.json сходятся с решением', async () => {
  const template = await readFile(new URL('../scripts/templates/backpack.js', import.meta.url), 'utf8');
  assert.match(template, /БОМБА/); assert.match(template, /РЮКЗАК/); assert.doesNotMatch(template, /^\s*export /m);
  assert.doesNotMatch(template, /export const (bomb|backpack)/, 'комментарий заготовки не должен совпадать с якорем шага');
  assert.deepEqual(EVIDENCE_KEYS['lesson-06'], ['tent', 'tests', 'cracked', 'packed', 'drill', 'hand', 'takes', 'lianas', 'rocks', 'puts', 'key', 'vault', 'auto', 'cliff']);
  assert.ok(LESSONS.includes(6)); assert.equal(parseCurrentLesson('Сейчас изучаем [урок 06 — Рюкзак](lesson-06.md).'), 6);
  const lesson = JSON.parse(await readFile(new URL('../curriculum/season-1/lesson-06/lesson.json', import.meta.url), 'utf8'));
  const main = lesson.steps.filter(step => step.track === 'main');
  assert.deepEqual(main.map(step => step.id), ['enter-tent', 'bomb-object', 'can-break', 'backpack-array', 'slot-drill', 'take-first', 'take', 'pack-bomb', 'put', 'can-open', 'open-vault', 'explain-finish']);
  assert.doesNotMatch(JSON.stringify(lesson), /inHand/, 'inHand убрана из урока');
  for (const step of lesson.steps) if (step.check.type === 'game') assert.ok(EVIDENCE_KEYS['lesson-06'].includes(step.check.key.replace('lesson-06.', '')), step.check.key);
  assert.equal(main.filter(step => step.check.type === 'self').length, 1, 'самоотметка только у «Расскажи»');
  const fns = solution();
  for (const step of main.filter(step => step.check.type === 'run')) {
    for (const [args, expected] of [...step.check.cases, ...(step.check.hidden ?? [])]) assert.deepEqual(fns[step.check.fn](...structuredClone(args)), expected, `${step.id}: ${JSON.stringify(args)}`);
  }
});
