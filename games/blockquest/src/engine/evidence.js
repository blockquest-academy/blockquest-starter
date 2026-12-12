// Свидетельства для панели BlockQuest в VS Code: игра сообщает dev-серверу о шагах («вошёл в лес», «победил Древня»),
// а тот записывает их в .academy/progress.json, раздел game. Расширение следит за файлом и ставит галочки само.
// Работает только в dev-режиме Vite; в сборке и в тестах — тишина.
const enabled = typeof window !== 'undefined' && typeof fetch === 'function' && Boolean(import.meta.env?.DEV);
let failed = false;
export function report(lesson, key, value = true, mode) {
  if (!enabled || failed) return;
  try {
    fetch('/__academy/evidence', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ lesson, key, value, mode }), keepalive: true })
      .then(response => { if (response.status === 404) failed = true; })
      .catch(() => { failed = true; });
  } catch { failed = true; }
}
// Ключи по урокам: их же знает линтер уроков и lesson.json (check.type === "game", key "lesson-04.entered").
export const EVIDENCE_KEYS = {
  'lesson-01': ['collected', 'shield', 'heal', 'won'],
  'lesson-02': ['guardianHits', 'guardianDefeated', 'secret', 'rage'],
  'lesson-03': ['received', 'weaponHits', 'dummyHits', 'spider', 'orders.armor', 'orders.spark', 'orders.lightning'],
  'lesson-04': ['entered', 'treantHits', 'phaseSeen.angry', 'phaseSeen.giant', 'lanternSafe', 'treantDefeated'],
  'lesson-05': ['workshop', 'joined', 'stings', 'burned', 'full', 'treantDefeated'],
  'lesson-06': ['tent', 'tests', 'cracked', 'packed', 'drill', 'hand', 'takes', 'lianas', 'rocks', 'puts', 'key', 'vault', 'auto', 'cliff'],
};
