import { describeValue, stripComments } from './guardian.js';
import { describeShort, explainCall, nearestName } from './forge.js';
import { describeAny, deepEqual, SWARM_COLORS, COLOR_NAMES, COLOR_ALIASES } from './artifact.js';

// Урок 06: рюкзак. В student/backpack.js живут объект bomb и массив backpack — пояс из трёх слотов.
// Игра читает bomb.name, color, power и fuse; зовёт canBreak(bomb, rock), take(backpack, slot),
// put(backpack, slot, item) и canOpen(backpack, slot, door). Камни, находки и дверь — объекты, которые даёт игра.
export const BACKPACK_FILE = 'student/backpack.js';
export const BELT_SIZE = 3;
export const GAME_BELT = ['sword', 'axe', 'hammer'];
// Предметы пояса: оружие бьёт, бомбу бросают, зелье лечит, ключ подносят к двери.
export const ITEMS = {
  sword: { title: 'меч', kind: 'weapon', color: 'white' }, axe: { title: 'топор', kind: 'weapon', color: 'white' }, hammer: { title: 'молот', kind: 'weapon', color: 'white' },
  bomb: { title: 'бомба', kind: 'bomb', color: 'red' }, dynamite: { title: 'динамит', kind: 'bomb', color: 'orange' },
  key: { title: 'ключ', kind: 'key', color: 'gold' }, potion: { title: 'зелье', kind: 'potion', color: 'pink' },
};
export const ITEM_NAMES = Object.keys(ITEMS);
export const BOMB_DEFAULTS = { name: 'Бомба', color: 'red', power: 20, fuse: 2 };
export const DYNAMITE_DEFAULTS = { name: 'Динамит', color: 'orange', power: 60, fuse: 3 };
export const BOMB_LIMITS = { power: [1, 50], fuse: [1, 5] };
export const DYNAMITE_LIMITS = { power: [1, 100], fuse: [1, 5] };
// Объекты игры: их отделения ученик читает через точку.
export const ROCKS = {
  test: { name: 'Пробный камень', strength: 30 },
  pile: { name: 'Завал', strength: 40 },
  cliff: { name: 'Скала', strength: 80 },
};
export const DOOR = { name: 'Тайник', need: 'key' };
export const FINDS = { key: { name: 'key', color: 'gold' }, potion: { name: 'potion', color: 'pink' } };
export const BLAST_RADIUS = 62;
export const BLAST_LIMITS = { radius: [30, 150], damage: [0, 500] };
export const THROW_COOLDOWN = 1.2;
export const POTION_COOLDOWN = 12;
export const POTION_HEAL = 40;
const NAME_LENGTH = 20;
const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const kindOf = value => Array.isArray(value) ? 'список в квадратных скобках' : value === null ? 'null' : typeof value === 'function' ? 'функция' : typeof value === 'object' ? 'объект' : describeValue(value);
const quoted = names => names.map(name => `"${name}"`).join(', ');
export const itemColor = (name, bomb, dynamite) => name === 'bomb' ? bomb?.color ?? ITEMS.bomb.color : name === 'dynamite' ? dynamite?.color ?? ITEMS.dynamite.color : ITEMS[name]?.color ?? 'white';

// Объект бомбы: не объект, пропавшее отделение и неверный тип — ошибки (игра останавливается панелью, как в уроках 02–05).
// Незнакомый цвет, длинное имя и числа за пределами — мягкие предупреждения с безопасным значением.
export function validateBomb(value, key = 'bomb') {
  const defaults = key === 'dynamite' ? DYNAMITE_DEFAULTS : BOMB_DEFAULTS, limits = key === 'dynamite' ? DYNAMITE_LIMITS : BOMB_LIMITS;
  const example = `export const ${key} = { name: "${defaults.name}", color: "${defaults.color}", power: ${defaults.power}, fuse: ${defaults.fuse} };`;
  const warnings = [], errors = [];
  if (value === undefined) return { settings: null, status: 'missing', warnings, errors, example };
  if (!isPlainObject(value)) {
    errors.push({ key, text: `${key}: ${kindOf(value)} — а здесь нужен объект в фигурных скобках: { name: "${defaults.name}", color: "${defaults.color}", power: ${defaults.power}, fuse: ${defaults.fuse} }.` });
    return { settings: null, status: 'invalid', warnings, errors, example };
  }
  const settings = { ...defaults };
  const fail = (slot, text) => errors.push({ key, slot, text });
  const shown = slot => typeof defaults[slot] === 'string' ? `«${defaults[slot]}»` : defaults[slot];
  const lost = (slot, sample) => `${key}.${slot}: в объекте нет такого отделения. Добавь внутри фигурных скобок ${sample}. Пока игра берёт ${shown(slot)}.`;
  const wrong = (slot, got, need) => `${key}.${slot}: ${describeValue(got)} — а здесь нужно ${need}. Пока игра берёт ${shown(slot)}.`;
  const name = value.name;
  if (name === undefined) fail('name', lost('name', `name: "${defaults.name}",`));
  else if (typeof name !== 'string') fail('name', wrong('name', name, `текст в кавычках, например "${defaults.name}"`));
  else if (!name.trim()) warnings.push(`${key}.name: пустой текст. Напиши имя в кавычках. Пока игра берёт «${defaults.name}».`);
  else { settings.name = name.trim().slice(0, NAME_LENGTH); if (name.trim().length > NAME_LENGTH) warnings.push(`${key}.name: имя длиннее ${NAME_LENGTH} символов, на верстаке показано начало.`); }
  const color = value.color, colorKey = typeof color === 'string' ? color.trim().toLowerCase() : '';
  if (color === undefined) fail('color', lost('color', `color: "${defaults.color}",`));
  else if (typeof color !== 'string') fail('color', wrong('color', color, `текст в кавычках, например "${defaults.color}"`));
  else if (SWARM_COLORS[colorKey]) settings.color = colorKey;
  else if (COLOR_ALIASES[colorKey]) settings.color = COLOR_ALIASES[colorKey];
  else warnings.push(`${key}.color: игра не знает цвет «${color}». Можно: ${quoted(COLOR_NAMES)}.`);
  for (const slot of ['power', 'fuse']) {
    const number = value[slot], [min, max] = limits[slot];
    if (number === undefined) fail(slot, lost(slot, `${slot}: ${defaults[slot]}`));
    else if (typeof number !== 'number' || !Number.isFinite(number)) fail(slot, wrong(slot, number, typeof number === 'string' ? 'число: убери кавычки' : 'число'));
    else {
      settings[slot] = slot === 'fuse' ? Math.round(Math.min(max, Math.max(min, number)) * 10) / 10 : Math.round(Math.min(max, Math.max(min, number)));
      if (settings[slot] !== number) warnings.push(`${key}.${slot}: применено ${settings[slot]} вместо ${number}. ${slot === 'power' ? 'Сила' : 'Фитиль'} — число от ${min} до ${max}.${key === 'bomb' && slot === 'power' && number > max ? ' Сильнее бомбы только динамит: второй объект dynamite, задание «Для быстрых».' : ''}`);
    }
  }
  return { settings, status: errors.length ? 'invalid' : 'ok', warnings, errors, example };
}
// Пояс: список из трёх текстов. Не список и не текст в слоте — ошибки; незнакомое слово — слот «?» и подсказка.
export function validateBelt(value, { dynamite = false } = {}) {
  const warnings = [], errors = [];
  const example = 'export const backpack = ["sword", "axe", "hammer"];';
  if (value === undefined) return { items: null, status: 'missing', warnings, errors, example, known: false };
  if (!Array.isArray(value)) {
    errors.push({ key: 'backpack', text: `backpack: ${kindOf(value)} — а здесь нужен список в квадратных скобках: ["sword", "axe", "hammer"].` });
    return { items: null, status: 'invalid', warnings, errors, example, known: false };
  }
  value.slice(0, BELT_SIZE).forEach((item, index) => {
    if (typeof item !== 'string') errors.push({ key: 'backpack', slot: index, text: `backpack[${index}]: ${kindOf(item)} — а в слоте нужен текст в кавычках, например "axe".` });
  });
  if (errors.length) return { items: null, status: 'invalid', warnings, errors, example, known: false };
  if (value.length !== BELT_SIZE) warnings.push(`backpack: в списке ${value.length}, а слотов на поясе три. ${value.length > BELT_SIZE ? 'Лишние предметы не поместились.' : 'Пустые слоты ждут предмет.'}`);
  const items = Array.from({ length: BELT_SIZE }, (_, index) => value[index]);
  let known = value.length === BELT_SIZE;
  items.forEach((item, index) => {
    if (item === undefined) { known = false; return; }
    if (item === 'dynamite' && !dynamite) { known = false; warnings.push('backpack: "dynamite" есть в рюкзаке, а объекта dynamite в файле нет. Напиши export const dynamite = { ... }.'); return; }
    if (ITEMS[item]) return;
    known = false;
    const near = nearestName(item, ITEM_NAMES);
    warnings.push(`backpack[${index}]: игра не знает предмет "${item}".${near ? ` Может быть, "${near}"?` : ''} Можно: ${quoted(ITEM_NAMES.filter(name => name !== 'dynamite'))}.`);
  });
  return { items, status: 'ok', warnings, errors, example, known };
}
export function validateBackpack(raw = {}) {
  const bomb = validateBomb(raw?.bomb, 'bomb'), dynamite = validateBomb(raw?.dynamite, 'dynamite');
  const belt = validateBelt(raw?.backpack, { dynamite: Boolean(dynamite.settings) && dynamite.status === 'ok' });
  return { bomb, dynamite, belt, warnings: [...bomb.warnings, ...dynamite.warnings, ...belt.warnings], errors: [...bomb.errors, ...dynamite.errors, ...belt.errors] };
}
// Строка в файле для панели ошибки: строка, где объявлен объект или массив.
export function findPackLine(source = '', key) {
  const index = source.split('\n').findIndex(line => new RegExp(`^\\s*(?:export\\s+)?(?:const|let)\\s+${key}\\b`).test(line));
  return index >= 0 ? index + 1 : null;
}
export const packExample = key => key === 'backpack' ? 'export const backpack = ["sword", "axe", "hammer"];' : validateBomb(undefined, key).example;

// Вызовы функций ученика из игры. Без функции — missing: игра говорит, чего ждёт. Неверный ответ — предупреждение.
const copyBelt = belt => [...belt];
const fail = (name, error) => `Не удалось выполнить ${name} в ${BACKPACK_FILE}: ${explainCall(error)}`;
export function canBreakFor(fns, bomb, rock) {
  const fn = fns?.canBreak;
  if (typeof fn !== 'function') return { breaks: false, missing: true, warning: '' };
  let value;
  try { value = fn({ ...bomb }, { ...rock }); }
  catch (error) { return { breaks: false, warning: fail('canBreak', error) }; }
  if (typeof value !== 'boolean') return { breaks: false, warning: value === undefined ? 'canBreak(bomb, rock) ничего не вернула — где return сравнение? Камень выдержал.' : `canBreak(bomb, rock) вернула ${describeAny(value)}, а нужно true или false. Камень выдержал.` };
  return { breaks: value, warning: '' };
}
function readItem(fns, name, args, callText) {
  const fn = fns?.[name];
  if (typeof fn !== 'function') return { item: undefined, missing: true, warning: '' };
  let value;
  try { value = fn(...args); }
  catch (error) { return { item: undefined, failed: true, warning: fail(name, error) }; }
  if (value !== undefined && typeof value !== 'string') return { item: undefined, failed: true, warning: `${callText} вернула ${describeAny(value)}, а в руке может быть только слово из рюкзака.` };
  return { item: value, warning: '' };
}
export const takeFor = (fns, belt, slot) => readItem(fns, 'take', [copyBelt(belt), slot], `take(backpack, ${slot})`);
// put меняет слот и возвращает рюкзак. Игра принимает только список из трёх слов: объект в слоте — подсказка про item.name.
export function putFor(fns, belt, slot, item) {
  const fn = fns?.put, callText = `put(backpack, ${slot}, ${item.name})`;
  if (typeof fn !== 'function') return { belt: null, missing: true, warning: '' };
  let value;
  try { value = fn(copyBelt(belt), slot, { ...item }); }
  catch (error) { return { belt: null, warning: fail('put', error) }; }
  if (value === undefined) return { belt: null, warning: `${callText} ничего не вернула — верни backpack в конце.` };
  if (!Array.isArray(value)) return { belt: null, warning: `${callText} вернула ${describeAny(value)}, а нужен список backpack.` };
  const boxed = value.findIndex(isPlainObject);
  if (boxed >= 0) return { belt: null, warning: `${callText}: в слоте ${boxed} лежит объект, а в рюкзаке лежат слова. Положи имя находки: item.name.` };
  if (value.length !== BELT_SIZE || value.some(entry => typeof entry !== 'string')) return { belt: null, warning: `${callText} вернула ${describeAny(value)}, а на поясе три слота со словами.` };
  return { belt: [...value], changed: !deepEqual(value, belt), warning: '' };
}
// Дверь спрашивает canOpen(backpack, slot, door): что в руке, ученик узнаёт своей же take(backpack, slot).
export function canOpenFor(fns, belt, slot, door) {
  const fn = fns?.canOpen;
  if (typeof fn !== 'function') return { opens: false, missing: true, warning: '' };
  let value;
  try { value = fn(copyBelt(belt), slot, { ...door }); }
  catch (error) { return { opens: false, warning: fail('canOpen', error) }; }
  if (typeof value !== 'boolean') return { opens: false, warning: value === undefined ? 'canOpen(backpack, slot, door) ничего не вернула — где return сравнение? Дверь заперта.' : `canOpen(backpack, slot, door) вернула ${describeAny(value)}, а нужно true или false. Дверь заперта.` };
  return { opens: value, warning: '' };
}
// Для быстрых: правило ученика само выбирает слот для находки.
export function chooseSlotFor(fns, belt, item) {
  const fn = fns?.chooseSlot;
  if (typeof fn !== 'function') return { slot: null, missing: true, warning: '' };
  let value;
  try { value = fn(copyBelt(belt), { ...item }); }
  catch (error) { return { slot: null, warning: fail('chooseSlot', error) }; }
  if (!Number.isInteger(value) || value < 0 || value >= BELT_SIZE) return { slot: null, warning: value === undefined ? 'chooseSlot(backpack, item) ничего не вернула — верни номер слота: 0, 1 или 2.' : `chooseSlot(backpack, item) вернула ${describeAny(value)}, а слоты — 0, 1 и 2.` };
  return { slot: value, warning: '' };
}
// Для быстрых: blast(bomb) возвращает новый объект { damage, radius }. Без функции взрыв обычный.
export function blastFor(fns, bomb) {
  const base = { radius: BLAST_RADIUS, damage: bomb.power, custom: false, warning: '' };
  const fn = fns?.blast;
  if (typeof fn !== 'function') return base;
  let value;
  try { value = fn({ ...bomb }); }
  catch (error) { return { ...base, warning: fail('blast', error) }; }
  if (!isPlainObject(value)) return { ...base, warning: value === undefined ? 'blast(bomb) ничего не вернула — верни объект { damage: ..., radius: ... }.' : `blast(bomb) вернула ${describeAny(value)}, а нужен объект { damage: ..., radius: ... }.` };
  const number = slot => typeof value[slot] === 'number' && Number.isFinite(value[slot]);
  if (!number('damage') || !number('radius')) return { ...base, warning: `blast(bomb) вернула ${describeAny(value)}: в объекте нужны числа damage и radius.` };
  const clamp = (slot, raw) => Math.round(Math.min(BLAST_LIMITS[slot][1], Math.max(BLAST_LIMITS[slot][0], raw)));
  return { radius: clamp('radius', value.radius), damage: clamp('damage', value.damage), custom: true, warning: '' };
}

// Таблицы «вызов / ждём / получили» для лаборатории в игре: те же случаи, что в панели VS Code.
const B = (power, fuse = 2, name = 'Бомба', color = 'red') => ({ name, color, power, fuse });
const c = (args, expected) => ({ args, expected });
export const PACK_ORDERS = {
  canBreak: { title: 'Хватит ли силы', fn: 'canBreak', params: 'bomb, rock', kind: 'boolean', done: 'Камень слушает твою функцию: брось бомбу и смотри.',
    cases: [c([B(20), ROCKS.test], false), c([B(30), ROCKS.test], true), c([B(50), ROCKS.cliff], false)], hidden: [c([B(45), ROCKS.pile], true)] },
  take: { title: 'Клавиши 1-2-3', fn: 'take', params: 'backpack, slot', kind: 'equal', done: 'Клавиши 1, 2 и 3 достают предмет из своего слота.',
    cases: [c([['sword', 'axe', 'hammer'], 0], 'sword'), c([['sword', 'axe', 'hammer'], 2], 'hammer'), c([['bomb', 'key', 'potion'], 1], 'key')], hidden: [c([['axe', 'bomb', 'sword'], 2], 'sword')] },
  put: { title: 'Положи находку', fn: 'put', params: 'backpack, slot, item', kind: 'equal', done: 'Находка ложится в слот, который ты выбрал клавишей.',
    cases: [c([['sword', 'axe', 'bomb'], 0, FINDS.key], ['key', 'axe', 'bomb']), c([['sword', 'axe', 'bomb'], 2, FINDS.potion], ['sword', 'axe', 'potion'])], hidden: [c([['key', 'axe', 'bomb'], 1, { name: 'hammer', color: 'white' }], ['key', 'hammer', 'bomb'])] },
  canOpen: { title: 'Дверь тайника', fn: 'canOpen', params: 'backpack, slot, door', kind: 'boolean', done: 'Дверь открывается только тем, что записано в её отделении need.',
    cases: [c([['key', 'axe', 'bomb'], 0, DOOR], true), c([['key', 'axe', 'bomb'], 2, DOOR], false), c([['sword', 'axe', 'bomb'], 1, { name: 'Лианы', need: 'axe' }], true)],
    hidden: [c([['sword', 'key', 'bomb'], 1, DOOR], true), c([['sword', 'axe', 'bomb'], 0, { name: 'Лианы', need: 'axe' }], false)] },
};
const definedInSource = (source, fn) => new RegExp(`\\bfunction\\s+${fn}\\s*\\(`).test(stripComments(source));
const clone = value => Array.isArray(value) ? [...value] : isPlainObject(value) ? { ...value } : value;
function runCase(order, fn, { args, expected }) {
  const row = { call: `${order.fn}(${args.map(describeAny).join(', ')})`, expected: describeAny(expected), got: '', ok: false, note: '', error: false };
  let got;
  try { got = fn(...args.map(clone)); }
  catch (error) { row.error = true; row.got = 'ошибка'; row.note = explainCall(error); return row; }
  row.got = got === undefined ? 'ничего' : describeAny(got);
  if (got === undefined) { row.note = `функция ничего не вернула — где return?`; return row; }
  if (order.kind === 'boolean' && typeof got !== 'boolean') { row.note = `жду true или false, получил ${describeAny(got)}`; return row; }
  row.ok = deepEqual(got, expected);
  if (!row.ok) row.note = `жду ${describeAny(expected)}, получил ${describeAny(got)}`;
  return row;
}
export function runPackOrder(order, module, source = '') {
  const fn = module?.[order.fn];
  if (fn === undefined) {
    const near = nearestName(order.fn, Object.entries(module || {}).filter(([, value]) => typeof value === 'function').map(([name]) => name));
    const message = definedInSource(source, order.fn) ? `Функция ${order.fn} есть в файле, но игра её не видит: нужен export перед function.`
      : near ? `Жду функцию ${order.fn}, а в файле есть ${near}. Проверь буквы.` : `Жду функцию ${order.fn} в ${BACKPACK_FILE}: export function ${order.fn}(${order.params}) { ... }`;
    return { status: 'missing', message, rows: [] };
  }
  if (typeof fn !== 'function') return { status: 'invalid', message: `${order.fn} — не функция. Нужно: export function ${order.fn}(${order.params}) { ... }`, rows: [] };
  const rows = order.cases.map(testCase => runCase(order, fn, testCase));
  const hidden = order.hidden.map(testCase => ({ ...runCase(order, fn, testCase), hidden: true }));
  const failed = [...rows, ...hidden].find(row => !row.ok);
  if (!failed) return { status: 'passed', message: order.done, rows };
  const message = failed.error ? `${failed.call} остановилась с ошибкой: ${failed.note}` : failed.hidden ? `Проверка на других данных — ${failed.call}: ${failed.note}.` : `${failed.call}: ${failed.note}`;
  return { status: failed.error ? 'error' : 'failed', message, rows: failed.hidden ? [...rows, failed] : rows };
}
function objectCard(result, key, source) {
  if (result.status === 'missing') {
    const declared = new RegExp(`^\\s*(?:const|let)\\s+${key}\\b`, 'm').test(stripComments(source));
    return { status: 'missing', message: declared ? `${key} есть в файле, но игра его не видит: нужен export перед const.` : `Жду объект ${key} в ${BACKPACK_FILE} с отделениями name, color, power и fuse.`, rows: [] };
  }
  if (!result.settings) return { status: 'invalid', message: result.errors[0]?.text ?? `${key} — не объект.`, rows: [] };
  const rows = [['name', 'текст'], ['color', 'текст'], ['power', 'число'], ['fuse', 'число']].map(([slot, expected]) => ({ call: slot, expected, got: describeShort(result.settings[slot]), ok: !result.errors.some(error => error.slot === slot) }));
  if (result.errors.length) return { status: 'failed', message: result.errors[0].text, rows };
  return { status: 'passed', message: `Объект ${key} на месте: «${result.settings.name}», цвет ${result.settings.color}, power ${result.settings.power}, fuse ${result.settings.fuse}.`, rows };
}
function beltCard(result, source) {
  if (result.status === 'missing') {
    const declared = /^\s*(?:const|let)\s+backpack\b/m.test(stripComments(source));
    return { status: 'missing', message: declared ? 'backpack есть в файле, но игра его не видит: нужен export перед const.' : `Жду массив backpack в ${BACKPACK_FILE}: export const backpack = ["sword", "axe", "hammer"];`, rows: [] };
  }
  if (!result.items) return { status: 'invalid', message: result.errors[0]?.text ?? 'backpack — не список.', rows: [] };
  const rows = result.items.map((item, index) => ({ call: `backpack[${index}]`, expected: 'предмет', got: item === undefined ? 'пусто' : describeShort(item), ok: Boolean(ITEMS[item]) }));
  if (!result.known) return { status: 'failed', message: result.warnings[0] ?? 'В рюкзаке есть слот, который игра не знает.', rows };
  return { status: 'passed', message: `Рюкзак на поясе: ${result.items.map(item => `"${item}"`).join(', ')}.`, rows };
}
// Состояние файла для карточек лаборатории.
export function evaluateBackpack(module, source = '') {
  const validation = validateBackpack(module);
  return {
    bomb: objectCard(validation.bomb, 'bomb', source), belt: beltCard(validation.belt, source),
    ...Object.fromEntries(Object.entries(PACK_ORDERS).map(([key, order]) => [key, runPackOrder(order, module, source)])),
  };
}
