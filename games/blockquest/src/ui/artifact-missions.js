import { ARTIFACT_CARDS } from '../engine/artifact.js';

// Урок 05: вкладки лаборатории. Подробные шаги — в панели BlockQuest в VS Code; здесь коротко, что проверяет игра.
export const artifactMissions = {
  easy: {
    label: 'Easy', title: 'Рой — объект', tag: '06–30 минут', file: 'artifact.js',
    story: 'Древень оброс корой: оружие её не берёт. На поляне открылась мастерская, а в ней пустая банка: светлячки появятся, когда ты опишешь рой объектом.',
    goal: 'Напиши export const swarm = { name: "Светлячки", color: "gold", count: 2, power: 2 }; и функцию describe(swarm), которая склеивает подпись из swarm.name и swarm.count. Зайди в мастерскую и выпусти рой.',
    purpose: 'Объект — одна коробка с подписанными отделениями, вместо отдельных имён из урока 02. Отделение открывается через точку: swarm.count. describe вызывает игра, поэтому у неё export.',
    hints: ['Объект пишется в фигурных скобках: имя отделения, двоеточие, значение, запятая между отделениями.', 'export const swarm = { name: "Светлячки", color: "gold", count: 2, power: 2 };', 'export function describe(swarm) {\n  return swarm.name + " · светлячков " + swarm.count;\n}'],
    check: 'Что лежит в отделении count? Как прочитать имя из объекта? Почему describe получает swarm в скобках?',
    success: 'Рой собран и выпущен из банки, подпись — твоя.',
    testInstruction: 'Объект и подпись готовы. Зайди в дверь мастерской на поляне леса.',
    waiting: 'Жду объект swarm и функцию describe в student/artifact.js.',
    matches: results => results.object.status === 'passed' && results.describe.status === 'passed',
    tested: evidence => evidence.workshop,
  },
  normal: {
    label: 'Normal', title: 'Новички и жало', tag: '30–62 минуты', file: 'artifact.js',
    story: 'Кристаллы леса зовут onCrystal(swarm), а рядом с Древнем рой жалит его раз в секунду: урон считает stingDamage(swarm).',
    goal: 'Напиши onCrystal(swarm): прибавь единицу к swarm.count и верни swarm. Напиши stingDamage(swarm): верни swarm.count × swarm.power. Собери кристаллы и подведи рой к Древню.',
    purpose: 'Память живёт в объекте, а не в let снаружи, как в уроке 03. Формула из двух отделений — как рецепт кузнеца, только числа берутся из коробки.',
    hints: ['Изменить отделение: swarm.count = swarm.count + 1; В конце верни объект: return swarm;', 'return swarm.count * swarm.power;', 'Два светлячка по 2 — укус на 4. Три — на 6. Проверь в таблице.'],
    check: 'Кто вызывает onCrystal? Почему stingDamage без крысталлов даёт 0? Что изменится, если power станет 5?',
    success: 'Рой растёт и жалит Древня.',
    testInstruction: 'Функции готовы. Собери кристалл и подойди к Древню: смотри на «-N · рой».',
    waiting: 'Жду onCrystal и stingDamage в student/artifact.js.',
    matches: results => results.join.status === 'passed' && results.sting.status === 'passed',
    tested: evidence => evidence.stings > 0,
  },
  challenge: {
    label: 'Challenge', title: 'Кора горит', tag: '62–85 минут', file: 'artifact.js',
    story: 'Кора не горит от пары светлячков. Твоя функция canBurn(swarm) решает, достаточно ли роя, чтобы кора вспыхнула и оружие снова било.',
    goal: 'Напиши canBurn(swarm): светлячков три и больше — true, иначе false. Подведи рой из трёх к Древню: «КОРА ГОРИТ!», бей молотом. Потом предел роя: function canJoin(swarm) { return swarm.count < 5; } внутри onCrystal.',
    purpose: 'Функция отвечает да/нет, как isDanger в уроке 04, только теперь её зовёт игра. Граница: 3 — уже да, 2 — ещё нет. Помощник canJoin без export — как isDanger внутри treantPhase.',
    hints: ['return swarm.count >= 3;', 'Кора горит 2,5 секунды после каждого укуса: бей в это окно, не отходи от Древня.', 'Предел: if (canJoin(swarm)) { swarm.count = swarm.count + 1; } и ниже return swarm;'],
    check: 'Что вернёт canBurn при 2? При 3? Почему без canBurn Древня всё равно можно победить, но очень долго?',
    success: 'Кора горит от трёх светлячков, молот снова бьёт.',
    testInstruction: 'canBurn написана. Собери третьего светлячка и подойди к Древню.',
    waiting: 'Жду canBurn в student/artifact.js и таблицу «Огонь» ✔.',
    matches: results => results.burn.status === 'passed',
    tested: evidence => evidence.burned,
  },
};

export const freshArtifactEvidence = () => ({ workshop: false, joined: 0, stings: 0, burned: false, full: false });
export function evaluateArtifactMission(level, results, evidence, warnings = []) {
  const mission = artifactMissions[level];
  const configured = warnings.length === 0 && Boolean(results?.object) && Boolean(mission.matches(results));
  return { configured, tested: configured && Boolean(mission.tested(evidence, results)) };
}
export { ARTIFACT_CARDS };
