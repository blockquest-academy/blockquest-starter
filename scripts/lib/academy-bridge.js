import { readFile, writeFile, mkdir, rename, rm, stat } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { randomUUID } from 'node:crypto';

// Мост игра ↔ расширение. Dev-сервер Vite принимает от игры свидетельства («вошёл в лес») и пишет их
// в .academy/progress.json, раздел game; расширение следит за файлом и ставит галочки шагам.
// Статус для игры: версия Академии, текущий урок и подключено ли расширение (по .academy/session.json).
export const PROGRESS_PATH = '.academy/progress.json';
export const SESSION_PATH = '.academy/session.json';
// Сброс прогресса урока преподавателем: отметка времени по уроку. Игра в браузере и панель видят новую отметку
// и забывают своё сохранённое состояние этого урока.
export const RESET_PATH = '.academy/reset.json';
export const SESSION_FRESH_MS = 90_000;
const LESSON = /^lesson-\d{2}$/, KEY = /^[A-Za-z][\w-]*(?:\.[A-Za-z][\w-]*)*$/, BODY_LIMIT = 2048;

async function readJson(root, path) {
  try { return JSON.parse(await readFile(resolve(root, path), 'utf8')); } catch { return null; }
}
export function normalizeProgress(raw) {
  const progress = { schema: 1, lessons: {}, game: {} };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return progress;
  if (raw.lessons && typeof raw.lessons === 'object' && !Array.isArray(raw.lessons)) progress.lessons = raw.lessons;
  if (raw.game && typeof raw.game === 'object' && !Array.isArray(raw.game)) progress.game = raw.game;
  return progress;
}
async function atomicWrite(root, path, text) {
  const target = resolve(root, path);
  await mkdir(dirname(target), { recursive: true });
  const temp = `${target}.${randomUUID().slice(0, 8)}.tmp`;
  try { await writeFile(temp, text, { flag: 'wx' }); await rename(temp, target); }
  finally { await rm(temp, { force: true }); }
}
// Проверяет тело запроса; бросает ошибку с понятным текстом при неверной форме.
export function parseEvidence(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Нужен объект { lesson, key, value }.');
  const { lesson, key, value, mode } = body;
  if (typeof lesson !== 'string' || !LESSON.test(lesson)) throw new Error('lesson — вида lesson-04.');
  if (typeof key !== 'string' || !KEY.test(key) || key.length > 64) throw new Error('key — латиницей, через точку для вложенности.');
  if (!['boolean', 'number', 'string'].includes(typeof value) || typeof value === 'string' && value.length > 64 || typeof value === 'number' && !Number.isFinite(value)) throw new Error('value — true, число или короткий текст.');
  if (mode !== undefined && mode !== 'count' && mode !== 'max') throw new Error('mode — count или max.');
  return { lesson, key, value: value === undefined ? true : value, mode };
}
// Записывает свидетельство: булево ставится, число — суммируется (count) или берётся максимум (max, по умолчанию).
// Записи идут по очереди: за один кадр игра может прислать несколько свидетельств, и чтение-изменение-запись не должны терять друг друга.
const queues = new Map();
export function applyEvidence(root, body) {
  const parsed = parseEvidence(body);
  const previous = queues.get(root) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(() => writeEvidence(root, parsed));
  queues.set(root, next);
  return next;
}
async function writeEvidence(root, { lesson, key, value, mode }) {
  const progress = normalizeProgress(await readJson(root, PROGRESS_PATH));
  const section = progress.game[lesson] = progress.game[lesson] && typeof progress.game[lesson] === 'object' ? progress.game[lesson] : {};
  const parts = key.split('.');
  let node = section;
  for (const part of parts.slice(0, -1)) node = node[part] = node[part] && typeof node[part] === 'object' ? node[part] : {};
  const last = parts.at(-1), previous = node[last];
  if (typeof value === 'number') node[last] = mode === 'count' ? (typeof previous === 'number' ? previous : 0) + value : Math.max(typeof previous === 'number' ? previous : -Infinity, value);
  else node[last] = value;
  if (typeof node[last] === 'number' && !Number.isFinite(node[last])) node[last] = value;
  section.updatedAt = new Date().toISOString();
  await atomicWrite(root, PROGRESS_PATH, JSON.stringify(progress, null, 2) + '\n');
  return { lesson, key, value: node[last] };
}
export async function readResets(root) {
  const raw = await readJson(root, RESET_PATH), resets = {};
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) for (const [lesson, at] of Object.entries(raw)) if (LESSON.test(lesson) && typeof at === 'string') resets[lesson] = at;
  return resets;
}
// Обнуляет прогресс одного урока: галочки шагов и подсказки панели (lessons), свидетельства игры (game)
// и ставит отметку сброса. Код ученика в student/ не трогает. Идёт в той же очереди, что и записи свидетельств.
export function resetProgress(root, lesson, now = new Date()) {
  if (typeof lesson !== 'string' || !LESSON.test(lesson)) throw new Error('Урок — вида lesson-06.');
  const previous = queues.get(root) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(async () => {
    const progress = normalizeProgress(await readJson(root, PROGRESS_PATH));
    const removed = { steps: 0, evidence: 0 };
    for (const id of Object.keys(progress.lessons)) {
      if (id !== lesson && !id.endsWith(`/${lesson}`)) continue;
      removed.steps += Object.values(progress.lessons[id]?.steps ?? {}).filter(step => step?.done).length;
      delete progress.lessons[id];
    }
    if (progress.game[lesson]) { removed.evidence = Object.keys(progress.game[lesson]).filter(key => key !== 'updatedAt').length; delete progress.game[lesson]; }
    await atomicWrite(root, PROGRESS_PATH, JSON.stringify(progress, null, 2) + '\n');
    const resets = await readResets(root); resets[lesson] = now.toISOString();
    await atomicWrite(root, RESET_PATH, JSON.stringify(resets, null, 2) + '\n');
    return { lesson, at: resets[lesson], ...removed };
  });
  queues.set(root, next);
  return next;
}
export async function readStatus(root, now = Date.now()) {
  const config = await readJson(root, 'academy.config.json');
  let lesson = null;
  try { lesson = Number(/lesson-(\d+)\.md/.exec(await readFile(resolve(root, 'teacher/lessons/current.md'), 'utf8'))?.[1]) || null; } catch { /* нет файла */ }
  const session = await readJson(root, SESSION_PATH);
  let fresh = false;
  if (session && typeof session.at === 'string') fresh = now - Date.parse(session.at) < SESSION_FRESH_MS;
  if (!fresh && session) { try { fresh = now - (await stat(resolve(root, SESSION_PATH))).mtimeMs < SESSION_FRESH_MS; } catch { fresh = false; } }
  return {
    version: typeof config?.version === 'string' ? config.version : null, lesson,
    extension: fresh ? 'connected' : 'absent', extensionVersion: fresh && typeof session?.extension === 'string' ? session.extension : null,
    extensionLesson: fresh && typeof session?.lesson === 'string' ? session.lesson : null, step: fresh && typeof session?.step === 'string' ? session.step : null,
    resets: await readResets(root),
  };
}
function readBody(req) {
  return new Promise((resolvePromise, reject) => {
    let data = '';
    req.on('data', chunk => { data += chunk; if (data.length > BODY_LIMIT) { reject(new Error('Слишком длинное тело запроса.')); req.destroy(); } });
    req.on('end', () => resolvePromise(data));
    req.on('error', reject);
  });
}
const send = (res, status, payload) => { res.statusCode = status; res.setHeader('content-type', 'application/json; charset=utf-8'); res.setHeader('cache-control', 'no-store'); res.end(JSON.stringify(payload)); };
// Плагин Vite: только dev-сервер и только локально. В сборке и preview маршрутов нет — игра это переживает.
export function academyBridge(root) {
  return {
    name: 'academy-bridge',
    apply: 'serve',
    configureServer(server) {
      // Преподаватель сбросил прогресс урока: открытая игра узнаёт об этом сразу, без перезагрузки страницы руками.
      const resetFile = resolve(root, RESET_PATH);
      const announce = file => { if (resolve(file) === resetFile) { try { server.ws.send({ type: 'custom', event: 'academy:reset' }); } catch { /* игра проверит отметку при следующей загрузке */ } } };
      try { server.watcher.add(resolve(root, '.academy')); server.watcher.on('add', announce); server.watcher.on('change', announce); } catch { /* без наблюдения игра узнаёт о сбросе при загрузке и возврате в окно */ }
      server.middlewares.use(async (req, res, next) => {
        const url = (req.url || '').split('?')[0];
        if (!url.startsWith('/__academy/')) return next();
        try {
          if (url === '/__academy/status' && req.method === 'GET') return send(res, 200, await readStatus(root));
          if (url === '/__academy/evidence' && req.method === 'POST') {
            const body = await readBody(req);
            return send(res, 200, await applyEvidence(root, JSON.parse(body || 'null')));
          }
          send(res, 404, { error: 'Нет такого маршрута.' });
        } catch (error) { send(res, 400, { error: error.message }); }
      });
    },
  };
}
