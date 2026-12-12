// Урок 04: лес за восточными воротами. Отдельная карта того же размера: тёмная чаща, поляна, три фонаря и Древень.
// Герой входит с запада (там, где на острове стоят ворота) и уходит обратно по той же тропе.
const T = 32;
// # — непроходимая чаща; . — мох; = — тропа от входа к поляне.
export const FOREST_MAP = [
  '##############################',
  '##############################',
  '####........######........####',
  '###..........####..........###',
  '##..........................##',
  '##....###..........###......##',
  '#.....###..........###.......#',
  '#............................#',
  '#............................#',
  '#..........................###',
  '==.......................#####',
  '#..........................###',
  '#............................#',
  '#.....###..........###.......#',
  '##....###..........###......##',
  '##..........................##',
  '###..........####..........###',
  '####........######........####',
  '##############################',
  '##############################',
];
const at = ([x, y]) => ({ x: x * T + 16, y: y * T + 16 });
// Вход у западной тропы; выход — шаг назад на запад от входа.
export const FOREST_ENTRY = { x: 2 * T + 16, y: 10 * T + 16 };
export const FOREST_EXIT_X = 24;
// Фонари стоят на поляне: малый у входа, средний на севере, большой на юге. Яркость задаёт ученик.
export const LANTERN_SITES = {
  lanternSmall: { ...at([7, 8]), name: 'Малый фонарь', size: 2 },
  lanternMedium: { ...at([15, 5]), name: 'Средний фонарь', size: 4 },
  lanternBig: { ...at([14, 14]), name: 'Большой фонарь', size: 6 },
};
export const TREANT_HOME = at([21, 10]);
export const FOREST_SIGN = { x: FOREST_ENTRY.x + 20, y: FOREST_ENTRY.y - 40 };
// Деревья поляны: редкие стволы, чтобы было где спрятаться, но Древень не застревал.
export const forestObstacles = [
  ...[[5, 3], [9, 6], [12, 3], [18, 3], [22, 4], [26, 6], [4, 7], [26, 12], [4, 13], [9, 16], [13, 17], [19, 17], [24, 15], [27, 9], [18, 8], [11, 11]]
    .map(p => ({ ...at(p), radius: 12, kind: 'tree' })),
  ...[[6, 11], [20, 6], [16, 12], [24, 8]].map(p => ({ ...at(p), radius: 11, kind: 'rock' })),
  ...Object.values(LANTERN_SITES).map(l => ({ x: l.x, y: l.y, radius: 7, kind: 'lantern' })),
];
export const forestTileAt = (col, row) => FOREST_MAP[row]?.[col] ?? '#';

// Урок 05: мастерская на севере поляны, северо-восточнее малого фонаря. Дверь — вход; лампа над дверью светит кругом, Древень туда не заходит.
export const WORKSHOP = {
  hut: { x: 320, y: 104 }, door: { x: 320, y: 120 }, bench: { x: 372, y: 130 }, sign: { x: 268, y: 150 }, lamp: { x: 320, y: 110 },
};
export const WORKSHOP_LIGHT = 78;
export const workshopObstacles = [
  { x: 320, y: 64, radius: 38, kind: 'hut' }, { x: 282, y: 78, radius: 24, kind: 'hut' }, { x: 358, y: 78, radius: 24, kind: 'hut' },
  { ...WORKSHOP.bench, radius: 10, kind: 'bench' }, { ...WORKSHOP.sign, radius: 6, kind: 'sign' },
];
// Кристаллы леса: зовут светлячков в рой. Разбросаны по поляне и чаще, Древень мешает их собирать.
export const FOREST_CRYSTALS = [[5, 12], [11, 6], [19, 4], [25, 13], [8, 15]].map(at);

// Урок 06: Древень повержен. Лес продолжается на восток подземельем: карта шире экрана, камера едет за героем.
// Вход — открытый туннель в восточной стене поляны (ряд 10). Дальше по порядку: зал плит (мини-уровень про номера слотов),
// решётка и лианы, зал со слизнями, теснина с завалом, зал ключа (в северной стене — скала и ниша с кристаллами), дверь, зал тайника.
export const DUNGEON_COL = 30;   // с этой колонки земля и стены каменные
const DUNGEON_ROWS = (() => {
  const wall = '#'.repeat(40);
  const rooms = '#' + '.'.repeat(7) + '###' + '.'.repeat(6) + '###' + '.'.repeat(8) + '###' + '.'.repeat(8) + '#';
  const wide = '#'.repeat(20) + '.'.repeat(8) + '###' + '.'.repeat(8) + '#';
  const niche = '#'.repeat(21) + '.'.repeat(5) + '#'.repeat(14);
  const gap = '#'.repeat(23) + '.' + '#'.repeat(16);
  return [wall, wall, wall, niche, niche, gap, wide, rooms, rooms, rooms, '='.repeat(39) + '#', rooms, rooms, rooms, wide, wall, wall, wall, wall, wall];
})();
export const TRAIL_MAP = FOREST_MAP.map((row, i) => (i === 10 ? row.slice(0, 25) + '=====' : row) + DUNGEON_ROWS[i]);
export const WORLD_COLS = TRAIL_MAP[0].length;
export const WORLD_WIDTH = WORLD_COLS * T;
export const DUNGEON_X = DUNGEON_COL * T;
const cx = col => col * T + 16;
// Палатка исследователя — на юго-западе поляны: верстак и костёр (пятый круг света). Пробный камень стоит восточнее,
// под большим фонарём: бомба летит к нему через поляну, а взрыв и подписи не закрывают верстак.
export const TENT = {
  hut: { x: 232, y: 508 }, bench: { x: 304, y: 520 }, rock: { x: 492, y: 500 }, fire: { x: 266, y: 556 }, sign: { x: 168, y: 546 },
};
export const TENT_LIGHT = 86;
export const TRAIL = {
  stump: { x: 676, y: 296 },
  // Зал плит: четыре плиты в ряд, номера 0–3. На первых трёх лежит то, что ученик написал в массиве; четвёртая пустая.
  plates: [0, 1, 2, 3].map(index => ({ index, x: 1022 + index * 50, y: cx(8) })),
  // руна повтора в южной части зала плит: после пройденного испытания зал можно пройти ещё раз
  rune: { x: 1097, y: cx(12) },
  grate: { x: cx(38), y: cx(10) }, lianas: { x: cx(40), y: cx(10) }, pile: { x: cx(48), y: cx(10) }, door: { x: cx(59), y: cx(10) }, cliff: { x: cx(53), y: cx(5) },
  key: { x: cx(54), y: cx(8) }, chest: { x: cx(67), y: cx(10) }, tablet: { x: cx(63), y: cx(7) - 4 }, potion: { x: cx(65), y: cx(13) - 8 },
  monsters: [{ x: cx(43), y: cx(8) }, { x: cx(45), y: cx(12) }],
  crystals: [{ x: cx(51) + 10, y: cx(4) }, { x: cx(53), y: cx(3) + 6 }, { x: cx(55) - 10, y: cx(4) }],
  // Факелы на северных стенах: загораются, когда герой проходит мимо, — путь за спиной остаётся освещён.
  torches: [[32, 7], [36, 7], [42, 7], [45, 7], [51, 6], [56, 6], [62, 6], [67, 6]].map(([col, row]) => ({ x: cx(col), y: row * T - 6 })),
  pillars: [[31, 13], [37, 13], [61, 6], [68, 6], [61, 14], [68, 14]].map(([col, row]) => ({ x: cx(col), y: cx(row) })),
};
export const tentObstacles = [
  { x: 232, y: 482, radius: 26, kind: 'tent' }, { x: 206, y: 492, radius: 18, kind: 'tent' }, { x: 258, y: 492, radius: 18, kind: 'tent' },
  { ...TENT.bench, radius: 10, kind: 'bench' }, { ...TENT.sign, radius: 6, kind: 'sign' }, { x: TENT.fire.x, y: TENT.fire.y, radius: 8, kind: 'fire' },
  { ...TRAIL.stump, radius: 12, kind: 'stump' }, { ...TRAIL.chest, radius: 12, kind: 'chest' }, { ...TRAIL.tablet, radius: 8, kind: 'tablet' },
  ...TRAIL.pillars.map(p => ({ ...p, radius: 9, kind: 'pillar' })),
];
// Дерево на месте верстака и всё, что стояло у пня, в уроке 06 убрано.
const cleared = o => (Math.abs(o.x - 304) < 20 && Math.abs(o.y - 528) < 20) || (Math.abs(o.x - TRAIL.stump.x) < 34 && Math.abs(o.y - TRAIL.stump.y) < 34);
export const trailForestObstacles = forestObstacles.filter(o => !cleared(o));
export const TRAIL_FOREST_CRYSTALS = FOREST_CRYSTALS.filter(c => !(Math.abs(c.x - 272) < 20 && Math.abs(c.y - 496) < 20));
