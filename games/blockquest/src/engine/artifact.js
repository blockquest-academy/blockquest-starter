import { describeValue, stripComments } from './guardian.js';
import { describeShort, explainCall, nearestName } from './forge.js';
import { helperInside } from './forest.js';

// Урок 05: мастерская в лесу. Рой светлячков — объект из student/artifact.js: одна коробка с подписанными отделениями.
// Игра читает name, color, count и power; зовёт describe(swarm), onCrystal(swarm), stingDamage(swarm), canBurn(swarm), onShake(swarm).
// Древень урока 05 оброс корой: оружие её не берёт, пока рой не жалит его. Без роя босса не пройти.
export const ARTIFACT_FILE = 'student/artifact.js';
export const SWARM_MAX = 9;           // предел игры, если ученик не написал свой (урок просит 5)
export const POWER_MAX = 20;
export const STING_RANGE = 120;       // рой жалит Древня, когда он ближе этого к герою
export const STING_INTERVAL = 1;      // секунд между укусами
export const BURN_TIME = 2.5;         // сколько горит кора после укуса, когда canBurn ответила да
export const CRYSTAL_RESPAWN = 25;
export const CRYSTAL_REWARD = 5;
export const SWARM_DEFAULTS = { name: 'Светлячки', color: 'gold', count: 0, power: 1 };
// Цвет пишется по-английски, как в коде, но понимаем и русские слова. [свечение, тельце]
export const SWARM_COLORS = {
  gold: ['#ffd36e', '#fff3c4'], red: ['#ff6b5a', '#ffd0c4'], blue: ['#6fb4ff', '#d6ecff'], green: ['#7fe08a', '#dcffdf'],
  purple: ['#c08cff', '#ecdcff'], white: ['#f4f7ff', '#ffffff'], orange: ['#ff9f43', '#ffe1c0'], pink: ['#ff8ad4', '#ffd9f1'], cyan: ['#6ff2ff', '#dcfcff'],
};
export const COLOR_ALIASES = { золотой: 'gold', жёлтый: 'gold', желтый: 'gold', красный: 'red', синий: 'blue', голубой: 'cyan', зелёный: 'green', зеленый: 'green', фиолетовый: 'purple', белый: 'white', оранжевый: 'orange', розовый: 'pink' };
export const COLOR_NAMES = Object.keys(SWARM_COLORS);
export const colorOf = color => SWARM_COLORS[color] ?? SWARM_COLORS.gold;
const NAME_LENGTH = 24, LABEL_LENGTH = 40;
const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const kindOf = value => Array.isArray(value) ? 'список в квадратных скобках' : value === null ? 'null' : typeof value === 'function' ? 'функция' : typeof value === 'object' ? 'объект' : describeValue(value);
const shownDefault = key => typeof SWARM_DEFAULTS[key] === 'string' ? `«${SWARM_DEFAULTS[key]}»` : SWARM_DEFAULTS[key];

// Объект роя: не объект, пропавшее отделение и неверный тип — ошибки (игра останавливается панелью, как в уроках 02–04).
// Незнакомый цвет, длинное имя, пределы — мягкие предупреждения с безопасным значением.
export function validateArtifact(raw = {}) {
  const swarm = raw?.swarm;
  const warnings = [], errors = [];
  if (swarm === undefined) return { settings: null, status: 'missing', warnings, errors };
  if (!isPlainObject(swarm)) {
    errors.push({ key: 'swarm', text: `swarm: ${kindOf(swarm)} — а здесь нужен объект в фигурных скобках: { name: "Светлячки", color: "gold", count: 2, power: 2 }.` });
    return { settings: null, status: 'invalid', warnings, errors };
  }
  const settings = { ...SWARM_DEFAULTS };
  const fail = (key, text) => errors.push({ key, text });
  const slot = (key, example) => `swarm.${key}: в объекте нет такого отделения. Добавь внутри фигурных скобок строку ${example}. Пока игра берёт ${shownDefault(key)}.`;
  const wrong = (key, value, need) => `swarm.${key}: ${describeValue(value)} — а здесь нужно ${need}. Пока игра берёт ${shownDefault(key)}.`;
  const name = swarm.name;
  if (name === undefined) fail('name', slot('name', 'name: "Светлячки",'));
  else if (typeof name !== 'string') fail('name', wrong('name', name, 'текст в кавычках, например "Светлячки"'));
  else if (!name.trim()) warnings.push('swarm.name: пустой текст. Напиши имя в кавычках. Пока игра берёт «Светлячки».');
  else { settings.name = name.trim().slice(0, NAME_LENGTH); if (name.trim().length > NAME_LENGTH) warnings.push(`swarm.name: имя длиннее ${NAME_LENGTH} символов, над героем показано начало.`); }
  const color = swarm.color, colorKey = typeof color === 'string' ? color.trim().toLowerCase() : '';
  if (color === undefined) fail('color', slot('color', 'color: "gold",'));
  else if (typeof color !== 'string') fail('color', wrong('color', color, 'текст в кавычках, например "gold"'));
  else if (SWARM_COLORS[colorKey]) settings.color = colorKey;
  else if (COLOR_ALIASES[colorKey]) settings.color = COLOR_ALIASES[colorKey];
  else warnings.push(`swarm.color: игра не знает цвет «${color}». Можно: ${COLOR_NAMES.map(c => `"${c}"`).join(', ')}.`);
  const count = swarm.count;
  if (count === undefined) fail('count', slot('count', 'count: 2,'));
  else if (typeof count !== 'number' || !Number.isFinite(count)) fail('count', wrong('count', count, typeof count === 'string' ? 'число: убери кавычки' : 'число'));
  else {
    settings.count = Math.round(Math.min(SWARM_MAX, Math.max(0, count)));
    if (settings.count !== count) warnings.push(`swarm.count: применено ${settings.count} вместо ${count}. Светлячков — целое число от 0 до ${SWARM_MAX}.`);
  }
  const power = swarm.power;
  if (power === undefined) fail('power', slot('power', 'power: 2'));
  else if (typeof power !== 'number' || !Number.isFinite(power)) fail('power', wrong('power', power, typeof power === 'string' ? 'число: убери кавычки' : 'число'));
  else {
    settings.power = Math.round(Math.min(POWER_MAX, Math.max(0, power)));
    if (settings.power !== power) warnings.push(`swarm.power: применено ${settings.power} вместо ${power}. Сила укуса — целое число от 0 до ${POWER_MAX}.`);
  }
  return { settings, status: errors.length ? 'invalid' : 'ok', warnings, errors };
}
// Строка в файле для панели ошибки: отделение на своей строке — её номер; объект в одну строку — строка объекта.
export function findSlotLine(source = '', key) {
  const lines = source.split('\n');
  const objectLine = lines.findIndex(line => /^\s*export\s+const\s+swarm\b/.test(line));
  const slotLine = key === 'swarm' ? -1 : lines.findIndex(line => !line.trimStart().startsWith('//') && new RegExp(`(^|[{,])\\s*${key}\\s*:`).test(line));
  const index = slotLine >= 0 ? slotLine : objectLine;
  return index >= 0 ? index + 1 : null;
}

// Короткая запись объекта для таблиц: { name: "Искра", count: 3 }.
export function describeAny(value) {
  if (isPlainObject(value)) {
    const entries = Object.entries(value).slice(0, 6).map(([k, v]) => `${k}: ${isPlainObject(v) ? '{…}' : describeShort(v)}`);
    const text = `{ ${entries.join(', ')} }`;
    return text.length > 72 ? `${text.slice(0, 70)}…` : text;
  }
  if (Array.isArray(value)) return `[${value.slice(0, 5).map(describeShort).join(', ')}]`;
  return describeShort(value);
}
const same = (a, b) => Object.is(a, b) || typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 1e-9;
export function deepEqual(a, b) {
  if (same(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
  if (isPlainObject(a) && isPlainObject(b)) {
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) if (!deepEqual(a[key], b[key])) return false;
    return true;
  }
  return false;
}
const clone = value => isPlainObject(value) ? { ...value } : value;
const call = (fn, args) => `${fn}(${args.map(describeAny).join(', ')})`;

// Заказы мастерской: игра зовёт функцию ученика с объектом. Виды проверки: текст с нужными кусочками,
// возвращённый объект, число и ответ да/нет.
const S = (count, power = 2, name = 'Светлячки', color = 'gold') => ({ name, color, count, power });
const c = (args, expected) => ({ args: [].concat(args), expected });
export const DESCRIBE_ORDER = {
  title: 'Подпись роя', fn: 'describe', params: 'swarm', item: 'Подпись', file: ARTIFACT_FILE, kind: 'contains',
  story: 'Игра зовёт describe(swarm) каждый раз, когда рой меняется, и пишет ответ над героем.',
  goal: 'Напиши функцию describe(swarm), которая склеивает имя и число светлячков в подпись: describe({ name: "Искры", count: 7 }) → "Искры · светлячков 7".',
  cases: [c(S(7, 2, 'Искры', 'red'), ['Искры', '7']), c(S(2), ['Светлячки', '2'])],
  hidden: [c(S(12, 3, 'Лучи', 'blue'), ['Лучи', '12'])],
  done: 'Подпись над героем — ответ твоей функции.',
  hints: ['Отделения открываются через точку: swarm.name — имя, swarm.count — сколько светлячков.', 'Склеивай текст плюсом, как guardianSays в уроке 02: swarm.name + " · светлячков " + swarm.count.', 'export function describe(swarm) {\n  return swarm.name + " · светлячков " + swarm.count;\n}'],
};
export const JOIN_ORDER = {
  title: 'Кристалл зовёт светлячка', fn: 'onCrystal', params: 'swarm', item: 'Новичок', file: ARTIFACT_FILE, kind: 'object',
  story: 'Каждый кристалл леса зовёт onCrystal(swarm). Функция меняет отделение count и возвращает тот же объект.',
  goal: 'Напиши функцию onCrystal(swarm), которая прибавляет к swarm.count единицу и возвращает swarm. Потом добавь предел: больше пяти светлячков рой не слушается.',
  cases: [c(S(2), S(3)), c(S(0), S(1))],
  hidden: [c(S(4, 3, 'Лучи', 'blue'), S(5, 3, 'Лучи', 'blue'))],
  done: 'Кристаллы леса зовут светлячков: иди собирать.',
  hints: ['Отделение можно изменить так же, как коробку let в уроке 03: swarm.count = swarm.count + 1;', 'В конце верни объект: return swarm; — иначе игра получит «ничего».', 'export function onCrystal(swarm) {\n  swarm.count = swarm.count + 1;\n  return swarm;\n}'],
};
export const CAP_ORDER = {
  title: 'Предел роя', fn: 'onCrystal', params: 'swarm', item: 'Предел', file: ARTIFACT_FILE, kind: 'object',
  story: 'Больше пяти светлячков рой не слушается: шестой кристалл никого не зовёт.',
  goal: 'Внутри onCrystal прибавляй светлячка только если их меньше 5. Условие удобно назвать: function canJoin(swarm) { return swarm.count < 5; }',
  cases: [c(S(4), S(5)), c(S(5), S(5))],
  hidden: [c(S(7, 3, 'Лучи', 'blue'), S(7, 3, 'Лучи', 'blue'))],
  done: 'Пять светлячков — и рой полон. Шестой кристалл гаснет.',
  hints: ['Граница снова: 4 → 5 можно, 5 → 5 нельзя. Какой знак: < или <=?', 'Помощник без export, как isDanger: function canJoin(swarm) { return swarm.count < 5; }', 'if (canJoin(swarm)) {\n  swarm.count = swarm.count + 1;\n}\nreturn swarm;'],
};
export const STING_ORDER = {
  title: 'Жало роя', fn: 'stingDamage', params: 'swarm', item: 'Жало', file: ARTIFACT_FILE, kind: 'number',
  story: 'Когда Древень рядом, рой жалит его раз в секунду. Урон укуса считает твоя функция: каждый светлячок бьёт на power.',
  goal: 'Напиши функцию stingDamage(swarm), которая возвращает swarm.count × swarm.power: stingDamage({ count: 3, power: 2 }) → 6.',
  cases: [c(S(3, 2), 6), c(S(0, 2), 0), c(S(2, 5), 10)],
  hidden: [c(S(5, 4, 'Лучи', 'blue'), 20)],
  done: 'Рой жалит: подойди к Древню и смотри на цифры.',
  hints: ['Формула из двух отделений, как рецепт кузнеца из одного числа.', 'return swarm.count * swarm.power;', 'export function stingDamage(swarm) {\n  return swarm.count * swarm.power;\n}'],
};
export const BURN_ORDER = {
  title: 'Кора горит', fn: 'canBurn', params: 'swarm', item: 'Огонь', file: ARTIFACT_FILE, kind: 'boolean',
  story: 'Кора Древня не горит от пары светлячков. Твоя функция решает, достаточно ли роя, чтобы кора вспыхнула и оружие снова било.',
  goal: 'Напиши функцию canBurn(swarm), которая отвечает да или нет: светлячков три и больше — true, иначе false.',
  cases: [c(S(3), true), c(S(2), false), c(S(5), true)],
  hidden: [c(S(0), false), c(S(9, 1, 'Лучи', 'blue'), true)],
  done: 'От трёх светлячков кора горит, и молот снова проходит.',
  hints: ['Функция отвечает да/нет, как isDanger в уроке 04: return сравнение;', 'Граница: 3 — уже да, 2 — ещё нет. Знак >= или >?', 'export function canBurn(swarm) {\n  return swarm.count >= 3;\n}'],
};
export const SHAKE_ORDER = {
  title: 'Древень стряхивает рой', fn: 'onShake', params: 'swarm', item: 'Потеря', file: ARTIFACT_FILE, kind: 'object',
  story: 'Удар Древня по герою стряхивает одного светлячка. Игра зовёт onShake(swarm) и ждёт объект обратно.',
  goal: 'Напиши функцию onShake(swarm): если светлячки есть — отними одного; верни swarm. Меньше нуля быть не может.',
  cases: [c(S(3), S(2)), c(S(0), S(0))],
  hidden: [c(S(1, 2, 'Лучи', 'blue'), S(0, 2, 'Лучи', 'blue'))],
  done: 'Удары Древня разгоняют рой: береги светлячков.',
  hints: ['Условие внутри: if (swarm.count > 0) { swarm.count = swarm.count - 1; }', 'В конце return swarm; — в любом случае.', 'export function onShake(swarm) {\n  if (swarm.count > 0) {\n    swarm.count = swarm.count - 1;\n  }\n  return swarm;\n}'],
};
export const ARTIFACT_CARDS = { describe: DESCRIBE_ORDER, join: JOIN_ORDER, cap: CAP_ORDER, sting: STING_ORDER, burn: BURN_ORDER, shake: SHAKE_ORDER };

const definedInSource = (source, fn) => new RegExp(`\\bfunction\\s+${fn}\\s*\\(`).test(stripComments(source));
const exportedFunctions = module => Object.entries(module || {}).filter(([, value]) => typeof value === 'function').map(([name]) => name);
function missingMessage(order, module, source) {
  if (definedInSource(source, order.fn)) return `Функция ${order.fn} есть в файле, но игра её не видит: нужен export перед function.`;
  const near = nearestName(order.fn, exportedFunctions(module));
  if (near) return `Жду функцию ${order.fn}, а в файле есть ${near}. Проверь буквы.`;
  return `Жду функцию ${order.fn} в ${ARTIFACT_FILE}: export function ${order.fn}(${order.params}) { ... }`;
}
function runCase(order, fn, { args, expected }) {
  const shownArgs = args.map(clone), live = args.map(clone);
  const row = { call: call(order.fn, shownArgs), expected: order.kind === 'contains' ? expected.join(' + ') : describeAny(expected), got: '', ok: false, note: '', error: false };
  let got;
  try { got = fn(...live); }
  catch (error) { row.error = true; row.got = 'ошибка'; row.note = explainCall(error); return row; }
  row.got = describeAny(got);
  if (order.kind === 'contains') {
    if (typeof got !== 'string') { row.note = got === undefined ? 'функция ничего не вернула — где return?' : `нужен текст в кавычках, а получилось ${describeAny(got)}`; return row; }
    const lack = expected.find(part => !got.includes(part));
    row.ok = !lack;
    if (lack) row.note = `в ответе ${describeShort(got)} не хватает "${lack}"`;
    return row;
  }
  if (order.kind === 'object') {
    if (got === undefined) { row.note = `функция ничего не вернула — верни ${order.params} в конце`; return row; }
    row.ok = deepEqual(got, expected);
    if (!row.ok) row.note = !isPlainObject(got) ? `жду объект ${describeAny(expected)}, получил ${describeAny(got)}` : `жду ${describeAny(expected)}, получил ${describeAny(got)}`;
    return row;
  }
  if (order.kind === 'number') {
    if (got === undefined) { row.note = 'функция ничего не вернула — где return?'; return row; }
    if (typeof got === 'number' && Number.isNaN(got)) { row.note = 'получилось NaN: в вычислении не число. Имена отделений написаны без ошибок?'; return row; }
    if (typeof got !== 'number') { row.note = `нужно число, а получилось ${describeAny(got)}`; return row; }
    row.ok = same(got, expected);
    if (!row.ok) row.note = `жду ${expected}, получил ${got}`;
    return row;
  }
  // boolean
  if (got === undefined) { row.note = 'функция ничего не вернула — где return сравнение?'; return row; }
  if (typeof got !== 'boolean') { row.note = `жду true или false, получил ${describeAny(got)}`; return row; }
  row.ok = got === expected;
  if (!row.ok) row.note = `жду ${expected}, получил ${got}`;
  return row;
}
export function runArtifactOrder(order, module, source = '') {
  const fn = module?.[order.fn];
  if (fn === undefined) return { status: 'missing', message: missingMessage(order, module, source), rows: [] };
  if (typeof fn !== 'function') return { status: 'invalid', message: `${order.fn} — не функция. Нужно: export function ${order.fn}(${order.params}) { ... }`, rows: [] };
  const rows = order.cases.map(testCase => runCase(order, fn, testCase));
  const hidden = order.hidden.map(testCase => ({ ...runCase(order, fn, testCase), hidden: true }));
  const failed = [...rows, ...hidden].find(row => !row.ok);
  if (!failed) return { status: 'passed', message: order.done, rows };
  const message = failed.error ? `${failed.call} остановилась с ошибкой: ${failed.note}`
    : failed.hidden ? `Проверка на другом объекте — ${failed.call}: ${failed.note}.` : `${failed.call}: ${failed.note}`;
  return { status: failed.error ? 'error' : 'failed', message, rows: failed.hidden ? [...rows, failed] : rows };
}
// Карточка объекта: что игра прочитала из swarm.
export function objectCard(validation, source = '') {
  const { settings, status, errors } = validation;
  if (status === 'missing') {
    const declared = /^\s*(?:const|let)\s+swarm\b/m.test(stripComments(source));
    return { status: 'missing', message: declared ? 'swarm есть в файле, но игра его не видит: нужен export перед const.' : `Жду объект swarm в ${ARTIFACT_FILE}: export const swarm = { name: "...", color: "...", count: 2, power: 2 };`, rows: [] };
  }
  if (!settings) return { status: 'invalid', message: errors[0]?.text ?? 'swarm — не объект.', rows: [] };
  const rows = [['name', 'текст', settings.name], ['color', 'текст', settings.color], ['count', 'число', settings.count], ['power', 'число', settings.power]].map(([key, expected, value]) => ({ call: key, expected, got: describeShort(value), ok: !errors.some(error => error.key === key) }));
  if (errors.length) return { status: 'failed', message: errors[0].text, rows };
  return { status: 'passed', message: `Объект swarm на месте: «${settings.name}», цвет ${settings.color}, светлячков ${settings.count}, сила ${settings.power}.`, rows };
}
// Состояние файла для карточек: объект, подпись, новичок, предел, жало, огонь, потеря и помощник внутри onCrystal.
export function evaluateArtifact(module, source = '') {
  const validation = validateArtifact(module);
  return {
    object: objectCard(validation, source),
    describe: runArtifactOrder(DESCRIBE_ORDER, module, source),
    join: runArtifactOrder(JOIN_ORDER, module, source),
    cap: runArtifactOrder(CAP_ORDER, module, source),
    sting: runArtifactOrder(STING_ORDER, module, source),
    burn: runArtifactOrder(BURN_ORDER, module, source),
    shake: runArtifactOrder(SHAKE_ORDER, module, source),
    helper: helperInside(source, 'onCrystal'),
  };
}

// В игре: подпись, новичок, жало, огонь и потеря — через функции ученика. Без функции — поведение по умолчанию и мягкое предупреждение.
const clampCount = value => Math.round(Math.min(SWARM_MAX, Math.max(0, value)));
export function labelFor(fns, item) {
  const fn = fns?.describe;
  if (typeof fn !== 'function') return { text: `${item.name} ✦ ${item.count}`, warning: '' };
  let value;
  try { value = fn({ ...item }); }
  catch (error) { return { text: `${item.name} ✦ ${item.count}`, warning: `Не удалось выполнить describe в ${ARTIFACT_FILE}: ${explainCall(error)}` }; }
  if (typeof value === 'string' && value.trim()) return { text: value.trim().slice(0, LABEL_LENGTH), warning: '' };
  return { text: `${item.name} ✦ ${item.count}`, warning: value === undefined ? 'describe(swarm) ничего не вернула — где return? Над героем подпись по умолчанию.' : `describe(swarm) вернула ${describeAny(value)}, а нужен текст в кавычках.` };
}
// Общий ход для функций, которые меняют объект и возвращают его: onCrystal и onShake.
function mutate(fns, name, item) {
  const fn = fns?.[name];
  if (typeof fn !== 'function') return { item, changed: false, missing: true, warning: '' };
  const live = { ...item };
  let value;
  try { value = fn(live); }
  catch (error) { return { item, changed: false, warning: `Не удалось выполнить ${name} в ${ARTIFACT_FILE}: ${explainCall(error)}` }; }
  if (value === undefined) return { item, changed: false, warning: `${name}(swarm) ничего не вернула — верни swarm в конце.` };
  if (!isPlainObject(value)) return { item, changed: false, warning: `${name}(swarm) вернула ${describeAny(value)}, а нужен объект swarm.` };
  const count = value.count;
  if (typeof count !== 'number' || !Number.isFinite(count)) return { item, changed: false, warning: `После ${name} в отделении count ${describeValue(count)}, а нужно число.` };
  const next = { ...item, ...value, count: clampCount(count) };
  return { item: next, changed: next.count !== item.count, capped: count > SWARM_MAX, warning: '' };
}
export const joinFor = (fns, item) => mutate(fns, 'onCrystal', item);
export const shakeFor = (fns, item) => mutate(fns, 'onShake', item);
export function stingFor(fns, item) {
  const fn = fns?.stingDamage;
  if (typeof fn !== 'function') return { damage: 0, missing: true, warning: '' };
  let value;
  try { value = fn({ ...item }); }
  catch (error) { return { damage: 0, warning: `Не удалось выполнить stingDamage в ${ARTIFACT_FILE}: ${explainCall(error)}` }; }
  if (typeof value !== 'number' || !Number.isFinite(value)) return { damage: 0, warning: value === undefined ? 'stingDamage(swarm) ничего не вернула — где return? Рой не жалит.' : typeof value === 'number' ? 'stingDamage(swarm) дала NaN: в вычислении не число. Имена отделений написаны без ошибок?' : `stingDamage(swarm) вернула ${describeAny(value)}, а нужно число. Рой не жалит.` };
  return { damage: Math.max(0, Math.round(value)), warning: '' };
}
export function burnFor(fns, item) {
  const fn = fns?.canBurn;
  if (typeof fn !== 'function') return { burns: false, missing: true, warning: '' };
  let value;
  try { value = fn({ ...item }); }
  catch (error) { return { burns: false, warning: `Не удалось выполнить canBurn в ${ARTIFACT_FILE}: ${explainCall(error)}` }; }
  if (typeof value !== 'boolean') return { burns: false, warning: value === undefined ? 'canBurn(swarm) ничего не вернула — где return сравнение? Кора не горит.' : `canBurn(swarm) вернула ${describeAny(value)}, а нужно true или false. Кора не горит.` };
  return { burns: value, warning: '' };
}
