import { readFile, readdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';
import { realpathSync } from 'node:fs';
import { resetProgress } from './academy-bridge.js';
import { resetLesson } from '../reset-lesson.js';

// Сброс прогресса одного урока — инструмент преподавателя, чтобы пройти урок заново с первого шага.
// Файл лежит в scripts/lib/, а не рядом с reset-lesson.js: установщик в уже выданных ученических копиях принимает
// новые файлы только из известных ему папок, и новый скрипт в scripts/ ломает им обновление.
// Обнуляет галочки и подсказки панели, свидетельства игры и ставит отметку, по которой открытая игра
// забывает своё сохранённое состояние урока (зал плит, заказы лаборатории). С --code возвращает ещё и заготовку файла.
const usage = 'Как вызвать: npm run reset:progress -- [--lesson 06] [--code] [--yes]. Без --lesson берётся текущий урок.';

export function parseLesson(value) {
  const number = Number(/^(?:lesson-)?0?(\d{1,2})$/.exec(String(value ?? '').trim())?.[1]);
  if (!Number.isInteger(number) || number < 1) throw new Error(`Урок «${value}» не понял. ${usage}`);
  return number;
}
// Текущий урок — тот, на который указывает teacher/lessons/current.md.
export async function currentLesson(root) {
  try { return Number(/lesson-(\d+)\.md/.exec(await readFile(resolve(root, 'teacher/lessons/current.md'), 'utf8'))?.[1]) || null; }
  catch { return null; }
}
// Файл ученика для урока — из lesson.json; у уроков без манифеста (01, 02) его нет.
export async function lessonExercise(root, number) {
  const folder = `lesson-${String(number).padStart(2, '0')}`;
  let seasons = [];
  try { seasons = (await readdir(resolve(root, 'curriculum'))).filter(name => name.startsWith('season-')).sort(); } catch { /* нет curriculum */ }
  for (const season of seasons) {
    try {
      const file = JSON.parse(await readFile(resolve(root, 'curriculum', season, folder, 'lesson.json'), 'utf8')).file;
      const exercise = /^student\/([A-Za-z0-9_-]+)\.js$/.exec(file ?? '')?.[1];
      if (exercise) return exercise;
    } catch { /* в этом сезоне урока нет */ }
  }
  return null;
}

export async function resetLessonProgress(root, { lesson, code = false, confirmed = false, now = new Date() } = {}) {
  if (!confirmed) throw new Error('Сброс требует подтверждения.');
  const number = lesson === undefined || lesson === null ? await currentLesson(root) : parseLesson(lesson);
  if (!number) throw new Error(`Не знаю, какой урок сбросить: в teacher/lessons/current.md нет ссылки на урок. ${usage}`);
  const key = `lesson-${String(number).padStart(2, '0')}`;
  // Сначала всё, что может не получиться: имя файла для --code узнаём до того, как трогаем прогресс.
  const exercise = code ? await lessonExercise(root, number) : null;
  if (code && !exercise) throw new Error(`У урока ${key} нет lesson.json с файлом ученика. Заготовку верни отдельно: npm run reset:lesson -- --exercise <имя>.`);
  const backup = exercise ? await resetLesson(root, { confirmed: true, exercise }) : null;
  const result = await resetProgress(root, key, now);
  return { ...result, number, exercise, backup };
}

async function main() {
  const args = process.argv.slice(2);
  const index = args.indexOf('--lesson');
  const unknown = args.find((arg, i) => !['--lesson', '--code', '--yes'].includes(arg) && i !== index + 1);
  if (unknown || index >= 0 && args[index + 1] === undefined) throw new Error(usage);
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
  const code = args.includes('--code');
  const number = index >= 0 ? parseLesson(args[index + 1]) : await currentLesson(root);
  if (!number) throw new Error(`Не знаю, какой урок сбросить. ${usage}`);
  const name = String(number).padStart(2, '0');
  let confirmed = args.includes('--yes');
  if (!confirmed && process.stdin.isTTY) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question(`Обнулить прогресс урока ${name}${code ? ' и вернуть заготовку файла (работа сохранится в backups/)' : ''}? Введите «да»: `);
    rl.close(); confirmed = ['да', 'yes'].includes(answer.trim().toLowerCase());
  }
  if (!confirmed) { console.log('Сброс отменён. Для явного подтверждения: npm run reset:progress -- --yes'); return; }
  const result = await resetLessonProgress(root, { lesson: number, code, confirmed });
  console.log(`Прогресс урока ${name} обнулён: шагов в панели — ${result.steps}, свидетельств игры — ${result.evidence}.`);
  if (result.backup) console.log(`Файл student/${result.exercise}.js возвращён к заготовке. Прежняя работа: ${result.backup}`);
  else console.log('Код в student/ не тронут: шаги, которые проверяются по коду, панель отметит снова. Чтобы начать с заготовки, добавь --code.');
  console.log('Открытая игра перезагрузится сама и забудет сохранённое состояние урока. Панель BlockQuest обновится сама; если нет — нажми «Обновить» в её заголовке.');
}
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
