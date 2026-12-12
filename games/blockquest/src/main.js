import * as studentConfig from '../../../student/config.js';
import * as studentRules from '../../../student/rules.js';
import initialRuleSource from '../../../student/rules.js?raw';
import * as studentGuardian from '../../../student/guardian.js';
import initialGuardianSource from '../../../student/guardian.js?raw';
import * as studentMonsters from '../../../student/monsters.js';
import initialMonstersSource from '../../../student/monsters.js?raw';
import * as studentForge from '../../../student/forge.js';
import initialForgeSource from '../../../student/forge.js?raw';
import * as studentForest from '../../../student/forest.js';
import initialForestSource from '../../../student/forest.js?raw';
import * as studentArtifact from '../../../student/artifact.js';
import initialArtifactSource from '../../../student/artifact.js?raw';
import * as studentBackpack from '../../../student/backpack.js';
import initialBackpackSource from '../../../student/backpack.js?raw';
import currentLessonText from '../../../teacher/lessons/current.md?raw';
import { aiPrompt, aiActivity } from './ui/ai-activity.js';
import { createGame, startGame, togglePause, updateGame, applyConfig, applyRule, setGuardian, removeGuardian, setMonsters, removeMonsters, setForge, removeForge, selectWeapon, smithCelebrate, startForging, setForgeStatus, forgePending, setForest, removeForest, enterForest, setArtifact, removeArtifact, setBackpack, removeBackpack, pressSlot, heldWeapon, drillQuestion } from './engine/game.js';
import { validateArtifact, evaluateArtifact, ARTIFACT_CARDS, SWARM_MAX, SWARM_DEFAULTS, COLOR_NAMES, findSlotLine } from './engine/artifact.js';
import { artifactMissions, evaluateArtifactMission, freshArtifactEvidence } from './ui/artifact-missions.js';
import { lessonFiveDocument, artifactExperiments } from './ui/lesson-05.js';
import { validateBackpack, evaluateBackpack, PACK_ORDERS, findPackLine, packExample, BACKPACK_FILE } from './engine/backpack.js';
import { backpackMissions, evaluatePackMission, freshPackEvidence } from './ui/backpack-missions.js';
import { lessonSixDocument } from './ui/lesson-06.js';
import { report } from './engine/evidence.js';
import { FOREST_DEFAULTS, FOREST_RECOMMENDED, LANTERN_ORDER, validateForest, evaluateForest, PHASE_LABEL, TREANT } from './engine/forest.js';
import { forestMissions, evaluateForestMission, freshForestEvidence, forestState, FOREST_CARDS } from './ui/forest-missions.js';
import { lessonFourDocument, forestExperiments } from './ui/lesson-04.js';
import { FORGE_DEFAULTS, FORGE_RECOMMENDED, WEAPONS, WEAPON_ORDER, ORDERS, validateForge, evaluateOrders, describeShort, recipeFunction } from './engine/forge.js';
import { SPIDER, spiderDamage } from './engine/spider.js';
import { forgeMissions, evaluateForgeMission, freshForgeEvidence, forgeState, tierOrders, ORDER_CARDS, EXTRA_CARDS, MAIN_ORDERS } from './ui/forge-missions.js';
import { lessonThreeDocument, forgeExperiments } from './ui/lesson-03.js';
import { createRenderer } from './engine/renderer.js';
import { createAudio } from './ui/audio.js';
import { icon } from './ui/icons.js';
import { missions, evaluateMission } from './ui/missions.js';
import { createLearningState, nextHint, freshEvidence, migrateNumberLesson } from './ui/learning.js';
import { RECOMMENDED } from './engine/config.js';
import { GUARDIAN_RECOMMENDED, GUARDIAN_DEFAULTS, stripComments, validateGuardian, findLine } from './engine/guardian.js';
import { MONSTER_DEFAULTS, validateMonsters } from './engine/monsters.js';
import { guardianMissions, evaluateGuardianMission, freshGuardianEvidence, parseCurrentLesson, LESSONS, rageBonus } from './ui/guardian-missions.js';
import { lessonTwoDocument, guardianExperiments } from './ui/lesson-02.js';
import { showRuntimeError, showTypeError } from './ui/config-errors.js';
import './style.css';
import './ui/learning.css';

const app = document.querySelector('#app');
function readSaved(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } }
// Урок по умолчанию — из teacher/lessons/current.md. Новая ссылка преподавателя переключает урок один раз, дальше выбор ученика сохраняется.
function readCourse() {
  const current = parseCurrentLesson(currentLessonText);
  const saved = readSaved('blockquest.course.v1');
  return saved?.seenCurrent === current && LESSONS.includes(saved.lesson) ? { lesson: saved.lesson, seenCurrent: current } : { lesson: current, seenCurrent: current };
}
// Сброс прогресса урока преподавателем (npm run reset:progress или команда панели): dev-сервер отдаёт отметку
// времени сброса по уроку. Игра один раз стирает сохранённое состояние этого урока и перезагружается:
// зал плит, заказы лаборатории и подсказки начинаются заново. Работает только с dev-сервером.
const RESET_KEYS = { 'lesson-01': ['blockquest.lesson1.v3', 'blockquest.lesson1.v2', 'blockquest.lesson1.v1'], 'lesson-02': ['blockquest.lesson2.v1'], 'lesson-03': ['blockquest.lesson3.v1'], 'lesson-04': ['blockquest.lesson4.v1'], 'lesson-05': ['blockquest.lesson5.v1'], 'lesson-06': ['blockquest.lesson6.v1'] };
let resetting = false;
// force — сброс пришёл, пока игра открыта: перезагружаемся, даже если в браузере ещё ничего не сохранено.
async function applyResets(force = false) {
  if (!import.meta.env?.DEV || resetting) return;
  try {
    const response = await fetch('/__academy/status', { cache: 'no-store' });
    if (!response.ok) return;
    const resets = (await response.json()).resets ?? {}, seen = readSaved('blockquest.resets.v1') ?? {};
    const fresh = Object.keys(resets).filter(lesson => seen[lesson] !== resets[lesson]);
    if (!fresh.length) return;
    const keys = fresh.flatMap(lesson => RESET_KEYS[lesson] ?? []), had = keys.some(key => localStorage.getItem(key) !== null);
    resetting = had || force; // до перезагрузки игра ничего не сохраняет: иначе состояние из памяти вернётся в браузер
    for (const key of keys) localStorage.removeItem(key);
    localStorage.setItem('blockquest.resets.v1', JSON.stringify({ ...seen, ...resets }));
    if (resetting) location.reload();
  } catch { /* нет dev-сервера или браузер закрыл хранилище: игра работает как раньше */ }
}
const learning = createLearningState(readSaved('blockquest.lesson1.v3') ?? migrateNumberLesson(readSaved('blockquest.lesson1.v2')), { easy: readSaved('blockquest.lesson1.v1')?.easy === true });
const learning2 = createLearningState(readSaved('blockquest.lesson2.v1'));
const learning3 = createLearningState(readSaved('blockquest.lesson3.v1'));
const learning4 = createLearningState(readSaved('blockquest.lesson4.v1'));
const learning5 = createLearningState(readSaved('blockquest.lesson5.v1'));
const learning6 = createLearningState(readSaved('blockquest.lesson6.v1'));
const course = readCourse();
let lessonId = course.lesson;
const lessonMissions = () => lessonId === 6 ? backpackMissions : lessonId === 5 ? artifactMissions : lessonId === 4 ? forestMissions : lessonId === 3 ? forgeMissions : lessonId === 2 ? guardianMissions : missions;
const lessonLearning = () => lessonId === 6 ? learning6 : lessonId === 5 ? learning5 : lessonId === 4 ? learning4 : lessonId === 3 ? learning3 : lessonId === 2 ? learning2 : learning;
let level = lessonLearning().level;
let evidence = freshEvidence();
let guardianEvidence = freshGuardianEvidence();
// Урок 03: файл кузницы, результаты заказов и удары оружием после последнего сохранения.
let forgeEvidence = freshForgeEvidence();
let forgeModule = studentForge;
let forgeCandidate = studentForge;
let forgeSource = initialForgeSource;
let orderResults = evaluateOrders(studentForge, initialForgeSource, []);
let extraOpen = false;
// Урок 04: файл леса, таблица фаз Древня и что ученик успел в лесу после последнего сохранения.
let forestEvidence = freshForestEvidence();
let forestModule = studentForest;
let forestCandidate = studentForest;
let forestSource = initialForestSource;
let forestResults = evaluateForest(studentForest, initialForestSource);
let lastPhaseWarning = '';
// Урок 05: файл мастерской, карточки роя и что ученик успел с роем после последнего сохранения.
let artifactEvidence = freshArtifactEvidence();
let artifactModule = studentArtifact;
let artifactCandidate = studentArtifact;
let artifactSource = initialArtifactSource;
let artifactResults = evaluateArtifact(studentArtifact, initialArtifactSource);
let lastAmuletWarning = '';
// Урок 06: файл рюкзака, карточки бомбы и пояса и что ученик успел в проходе после последнего сохранения.
let packEvidence = freshPackEvidence();
let packModule = studentBackpack;
let packCandidate = studentBackpack;
let packSource = initialBackpackSource;
let packResults = evaluateBackpack(studentBackpack, initialBackpackSource);
let lastPackWarning = '';
const packToasts = new Set();
let guardianModule = studentGuardian;
// Последние загруженные файлы урока 02; в игру они попадают, только если типы значений верные.
let guardianCandidate = studentGuardian;
let monstersModule = studentMonsters;
let monstersCandidate = studentMonsters;
let monstersSource = initialMonstersSource;
const typeErrorFiles = new Set();
let guardianSource = initialGuardianSource;
let missionSignature = '';
let configError = false;
const syntaxErrors = new Set();
let ruleSource = initialRuleSource;
let currentRule = studentRules.crystalRule;
let introReplay = false;
// Зал плит пройден один раз: после перезагрузки страницы решётка остаётся открытой.
function restoreDrill(target) {
  if (!learning6.received || !target.pack) return;
  Object.assign(target.pack.drill, { done: true, passed: true, round: 5 }); target.pack.grate.open = 1;
}
function newGame(config, previous = null) {
  const next = createGame(config, currentRule); applyRule(next, currentRule);
  if (lessonId >= 2) { setGuardian(next, guardianModule); setMonsters(next, monstersModule); }
  if (lessonId >= 3) {
    setForge(next, forgeModule);
    // В уроке 04 оружие уже в руке: до леса идти с пустыми руками незачем.
    next.weaponsReceived = lessonId >= 4 || (previous?.forgeSettings ? previous.weaponsReceived : learning3.received);
    if (previous?.forgeSettings) next.weapon = previous.weapon;
  }
  if (lessonId >= 4) {
    setForest(next, forestModule);
    if (previous?.area === 'forest') enterForest(next, { quiet: true });
  }
  if (lessonId >= 5) {
    // Рой уже забран из мастерской: после перезагрузки и новой попытки идти за ним снова не нужно. В уроке 06 он с героем сразу.
    setArtifact(next, artifactModule);
    next.swarmReceived = Boolean(next.swarm) && (lessonId >= 6 || (previous?.workshop ? previous.swarmReceived : learning5.received));
  }
  if (lessonId >= 6) { setBackpack(next, packModule); restoreDrill(next); }
  return next;
}
let game = newGame(studentConfig);
let currentView = 'game';
let previousStatus;
let lastHud = '';
let toastTimer;
// Подсказка ждёт, пока окно игры получит фокус (ученик в редакторе), и держится TOAST_TIME после этого.
let toastWaiting = false;
const TOAST_TIME = 7000;
let mutedHelp = false;
const audio = createAudio();
const lessonOneDoc = `<div class="lesson-document"><div class="eyebrow">УРОК 01 · 90 МИНУТ</div><h2>Hack the Game</h2><p class="lead">Поиграй → найди правило → измени → проверь → объясни. Сегодня ты создаёшь свои правила настоящей игры.</p><h3>Начни с одной строки</h3><p>Открой <code>student/config.js</code> в VS Code. Число справа от знака <code>=</code> — значение настройки. Служебные слова уже подготовлены.</p><pre><code><span class="code-purple">export const</span> playerSpeed = <span class="code-number">3</span>;</code></pre><p>Меняй по одному числу. Перед сохранением предскажи результат, после — вернись в браузер, нажми «Продолжить» и проверь. Скорость, награда и цель меняются в текущей попытке; изменение здоровья сразу даёт новый полный запас. Очки за уже собранные кристаллы сохраняются.</p><h3>Первое условие: добавь способность</h3><p>После опытов с числами открой <code>student/rules.js</code>. Готовая оболочка получает <code>crystals</code> — количество собранных кристаллов. Своё правило пиши внутри её скобок. <code>if</code> означает «если», <code>&gt;=</code> — «больше или равно».</p><p>Например, так можно вернуть готовую команду лечения:</p><pre><code>if (crystals &gt;= 7) {
  return "heal";
}</code></pre><p><code>return</code> передаёт игре выбранную команду. Кавычки обозначают её имя. <code>"shield"</code> даёт щит от одного удара; <code>"heal"</code> восстанавливает до 40 здоровья, не выше полного запаса. Правило проверяется при каждом подборе. Щит можно получать повторно, когда твоё условие верно, а прежний щит потерян; два щита не складываются. <code>crystals</code> по-прежнему означает общее число собранных кристаллов. Лечение тоже повторяется на каждом кристалле, для которого условие верно. После правки нажми ↻ и проверь момент срабатывания с начала.</p><h3>Собственная идея с AI</h3><p>В Challenge есть готовый запрос для AI в VS Code. Сначала обсуди идею без кода, выбери вариант и предскажи результат. Условие напечатай сам и проверь в игре. Можно работать с напарником без AI.</p><div class="lesson-missions">${Object.entries(missions).map(([key,m]) => `<article><span class="mission-tier">${m.label} · ${m.tag}</span><h3>${m.title}</h3><p>${m.story}</p><p>${m.goal}</p><p class="check-question">${m.check}</p><button class="text-button" data-go-mission="${key}">К заданию ${icon('arrow')}</button></article>`).join('')}</div><h3>А что, если?..</h3><p>Сравни скорость 6, 15 и 50. Что стало удобнее, а что труднее? Верни привычное число. Рекомендации в комментариях — удобный старт, а не запрет на эксперимент. На острове всего 22 кристалла, поэтому цель выше 22 недостижима.</p><h3>Если что-то пошло не так</h3><p>Прочитай подсказку об ошибке, верни последнее изменение и сохрани. Сброс обоих файлов: <code>npm run reset:lesson</code>, затем подтверждение «да». Предыдущая работа сохранится в <code>backups/</code>. Только правило: <code>npm run reset:lesson -- --exercise rules</code>. Кнопка ↻ начинает попытку с текущими настройками и способностью.</p><h3>Домашняя экспедиция · 15–20 минут</h3><p>Придумай имя своей способности, измени порог или команду в student/rules.js и сравни две версии. Запиши прогноз, результат и отзыв друга. Подготовь объяснение своего условия.</p><div class="lesson-bottom"><strong>Верное число — первый шаг.<br>Объясни, как оно изменило игру.</strong><button class="primary-button" data-view="game">Вернуться к острову ${icon('arrow')}</button></div></div>`;
let renderedDoc = 0;

app.innerHTML = `
  <header class="topbar">
    <a class="brand" href="./" aria-label="BlockQuest Academy — главная">${icon('crystal', 'brand-mark')}<span>blockquest<span class="brand-sub">ACADEMY</span></span></a>
    <nav class="main-nav" aria-label="Разделы"><button class="nav-item active" data-view="game">${icon('compass')}Экспедиция</button><button class="nav-item" id="lab-nav">${icon('code')}Лаборатория<span class="nav-pill" id="lesson-pill">01</span></button></nav>
    <div class="topbar-end"><span class="local-badge"><i></i>Локальная лаборатория</span><button class="icon-button" id="help-btn" aria-label="Как играть">${icon('help')}</button><span class="avatar" aria-label="Исследователь">И</span></div>
  </header>
  <main>
    <div class="page-heading"><div><div class="eyebrow"><span>СЕЗОН 01</span><span class="slash">/</span> PLAY → MODIFY → CREATE</div><h1>Маленький остров.<br class="mobile-break"> Большие возможности<span class="accent">.</span></h1><p>Сначала исследуй мир. Потом измени его правила.</p></div><div class="lesson-stamp">${icon('code')}<div><span id="stamp-label">ТВОЯ ПЕРВАЯ МИССИЯ</span><strong id="stamp-title">Hack the Game</strong></div><span class="stamp-time">90 мин</span></div></div>
    <section id="game-view" class="workspace" aria-label="Экспедиция и задания">
      <div class="game-column">
        <section class="game-card" aria-label="BlockQuest: Кристальный остров">
          <div class="game-titlebar"><div class="game-title">${icon('crystal')}<strong>Кристальный остров</strong><span class="edition">BLOCKQUEST</span></div><div class="game-actions"><span id="game-state" class="state-tag">Готов к приключению</span><button class="icon-button" id="sound-btn" aria-label="Включить звук" aria-pressed="false">${icon('mute')}</button><button class="icon-button" id="pause-btn" aria-label="Пауза" disabled>${icon('pause')}</button><button class="icon-button" id="fullscreen-btn" aria-label="Развернуть игру">${icon('compass')}</button><button class="icon-button" id="restart-btn" aria-label="Начать экспедицию заново">${icon('reset')}</button></div></div>
          <div class="hud" aria-label="Показатели игры"><div class="health-stat"><span class="stat-label">${icon('heart')}ЗДОРОВЬЕ</span><div class="health-line"><div class="health-track"><span id="health-fill"></span></div><strong id="health-value">100<span>/100</span></strong></div></div><div class="hud-divider"></div><div class="crystal-stat"><span class="stat-label">${icon('crystal')}КРИСТАЛЛЫ</span><strong id="crystal-value">0 <span>/ 15</span></strong></div><div class="hud-divider"></div><div><span class="stat-label">${icon('flag')}ОЧКИ</span><strong id="score-value">0</strong></div><div class="hud-clock" id="timer">00:00</div></div>
          <div class="canvas-wrap"><canvas id="game" tabindex="0" role="img" aria-label="Кристальный остров. Движение WASD или стрелками, пробел — импульс, Shift — рывок. Пауза — Escape."></canvas><div class="map-label"><span class="map-coordinate">ОСТРОВ 01 / 30 × 20</span><span class="map-name">CRYSTAL ISLAND</span></div><div id="reward-status" class="reward-status" role="status" hidden></div><div id="guardian-status" class="guardian-status" role="status" hidden></div><div id="weapon-status" class="weapon-status" role="status" hidden></div><div id="forest-status" class="forest-status" role="status" hidden></div><div id="amulet-status" class="amulet-status" role="status" hidden></div><div id="pack-alert" class="pack-alert" role="alert" hidden></div><div id="pack-drill" class="pack-drill" role="status" hidden><span id="pack-drill-head" class="pack-drill-head"></span><code id="pack-drill-code" class="pack-drill-code"></code><span id="pack-drill-hint" class="pack-drill-hint"></span></div><div class="compass-rose" aria-hidden="true">N<span>↑</span></div><div class="game-overlay" id="game-overlay"></div><div class="objective" id="objective">${icon('crystal')}Собери кристаллы и вернись к порталу</div><div class="ability-status"><span id="pulse-status">Пробел · импульс</span><span id="dash-status">Shift · рывок</span></div></div>
          <div class="controls"><span><kbd>W</kbd><span class="key-stack"><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></span><span class="control-text">движение <small>или стрелки</small></span></span><span><kbd class="wide">Пробел</kbd> импульс</span><span><kbd>Shift</kbd> рывок</span><span class="weapon-control" id="weapon-control" hidden><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> оружие</span><span class="pause-control"><kbd>Esc</kbd> пауза</span></div>
        </section>
        <div id="developer-invite" class="developer-invite" hidden><div><strong>Готов изменить правила этого мира?</strong><p>Ты уже исследователь. Попробуй стать разработчиком.</p></div><button id="become-developer" class="primary-button">Стать разработчиком ${icon('arrow')}</button></div><div class="feedback-strip"><span class="feedback-icon">${icon('bolt')}</span><p><strong>Это твой мир. Меняй его.</strong><span>Сохрани свой файл в <code>student/</code> — игра сразу применит правку.</span></p><span class="live-pill"><i></i>LIVE</span></div>
      </div>
      <aside class="lesson-panel">
        <div class="panel-heading"><span class="eyebrow">ЛАБОРАТОРИЯ КОДА</span><div class="lesson-switch" role="group" aria-label="Урок">${LESSONS.map(n => `<button data-lesson="${n}" aria-pressed="${n === lessonId}" title="Урок 0${n}">0${n}</button>`).join('')}</div><button class="icon-button" id="lab-close" aria-label="Свернуть лабораторию">${icon('close')}</button></div>
        <p class="panel-intro">Открой <strong>student/config.js</strong> в VS Code. Начни с чисел, затем создай способность в <strong>student/rules.js</strong>.</p>
        <div class="mission-heading"><h3>Твой маршрут</h3><span id="mission-count">0 / 3</span></div>
        <div class="level-tabs" role="tablist" aria-label="Уровень задания">${Object.entries(missions).map(([key, mission]) => `<button role="tab" id="tab-${key}" aria-controls="mission-content" aria-selected="${key === level}" data-level="${key}">${mission.label}</button>`).join('')}</div>
        <div id="mission-content" role="tabpanel" aria-labelledby="tab-easy"></div>
        <div class="lesson-link"><button id="open-lesson">Открыть карточку урока ${icon('arrow')}</button></div>
      </aside>
    </section>
    <section id="lesson-view" class="lesson-view" hidden>
    </section>
    <footer><span class="footer-brand">BLOCKQUEST ACADEMY <span>·</span> Учимся создавать, играя.</span><span>Один остров. Твои правила. ${icon('crystal')}</span></footer>
  </main>
  <div id="toast" class="toast" role="status" aria-live="polite" hidden></div>
  <dialog id="help-dialog"><button class="dialog-close icon-button" data-close-dialog aria-label="Закрыть">${icon('close')}</button><div class="eyebrow">ПУТЕВОДИТЕЛЬ ИССЛЕДОВАТЕЛЯ</div><h2>Добро пожаловать на остров</h2><p>Собери нужное количество кристаллов и вернись к каменному порталу у лагеря.</p><ul class="help-list"><li>${icon('compass')}<span><strong>WASD / стрелки</strong> — исследуй остров. Вода и деревья непроходимы.</span></li><li>${icon('bolt')}<span><strong>Пробел</strong> — оттолкни и оглуши слизней и жуков рядом.</span></li><li>${icon('arrow')}<span><strong>Shift</strong> — короткий рывок. Во время рывка ты защищён.</span></li><li>${icon('code')}<span><strong>1 / 2 / 3</strong> — меч, топор или молот из кузницы (урок 03).</span></li><li>${icon('compass')}<span><strong>Ворота на востоке</strong> — лес (урок 04): в свете фонарей Древень не нападает, выход — тропа на запад.</span></li><li>${icon('crystal')}<span><strong>Мастерская</strong> на поляне леса (урок 05): Древень в коре, оружие её не берёт. Рой светлячков жалит его и поджигает кору; кристаллы леса зовут новых светлячков.</span></li><li>${icon('heart')}<span>Слизни и жуки наносят <strong>20 урона</strong>; жуки быстрее преследуют героя. Следующий удар — не раньше чем через 1,2 секунды.</span></li></ul><p>Нажми <strong>Esc</strong>, чтобы сделать паузу. При переходе в редактор игра приостановится сама.</p><button class="text-button" id="replay-intro">Повторить знакомство с островом ${icon('arrow')}</button><button class="primary-button" data-close-dialog>Всё понятно ${icon('check')}</button></dialog>
`;

const canvas = document.querySelector('#game');
const render = createRenderer(canvas);
const keys = new Set();
const pendingActions = new Set();
function clearInput() { keys.clear(); pendingActions.clear(); }
const $ = (selector) => document.querySelector(selector);

// Подсказка после сохранения приходит, когда ученик смотрит в редактор, а не в игру. Поэтому она ждёт,
// пока окно игры снова получит фокус, и только потом начинает гаснуть.
function toast(message) {
  $('#toast').textContent = message; $('#toast').hidden = false;
  clearTimeout(toastTimer);
  if (document.hasFocus()) { toastWaiting = false; toastTimer = setTimeout(() => { $('#toast').hidden = true; }, TOAST_TIME); } else toastWaiting = true;
}
window.addEventListener('focus', () => {
  if (!toastWaiting) return;
  toastWaiting = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('#toast').hidden = true; }, TOAST_TIME + 2000);
});
function saveProgress() {
  if (resetting) return;
  lessonLearning().level = level;
  try {
    localStorage.setItem('blockquest.lesson1.v3', JSON.stringify(learning));
    localStorage.setItem('blockquest.lesson2.v1', JSON.stringify(learning2));
    localStorage.setItem('blockquest.lesson3.v1', JSON.stringify(learning3));
    localStorage.setItem('blockquest.lesson4.v1', JSON.stringify(learning4));
    localStorage.setItem('blockquest.lesson5.v1', JSON.stringify(learning5));
    localStorage.setItem('blockquest.lesson6.v1', JSON.stringify(learning6));
    localStorage.setItem('blockquest.course.v1', JSON.stringify(course));
  }
  catch { toast('Браузер не разрешил сохранение. Прогресс доступен до закрытия страницы.'); }
}
function updatePhase() {
  previousStatus = undefined;
  const labOpen = learning.phase === 'lab' && !introReplay;
  $('.lesson-panel').hidden = !labOpen;
  $('.workspace').classList.toggle('play-only', !labOpen);
  $('.feedback-strip').hidden = !labOpen;
  $('.lesson-stamp').hidden = !labOpen;
  $('#lab-nav').hidden = learning.phase === 'intro';
  $('#lab-nav').classList.toggle('active', labOpen);
  $('#developer-invite').hidden = learning.phase !== 'play' || !learning.discovered || introReplay;
  $('.page-heading p').textContent = labOpen ? 'Одна правка. Один эксперимент. Твои правила.' : 'Собирай кристаллы, обходи слизней и быстрых жуков, найди древний портал.';
  renderLessonChrome();
}
function renderLessonChrome() {
  const stamps = { 1: ['ТВОЯ ПЕРВАЯ МИССИЯ', 'Hack the Game'], 2: ['МИССИЯ 02', 'Хранитель кристаллов'], 3: ['МИССИЯ 03', 'Кузница'], 4: ['МИССИЯ 04', 'Лес'], 5: ['МИССИЯ 05', 'Мастерская'], 6: ['МИССИЯ 06', 'Рюкзак'] };
  $('#lesson-pill').textContent = `0${lessonId}`;
  $('#stamp-label').textContent = stamps[lessonId][0];
  $('#stamp-title').textContent = stamps[lessonId][1];
  document.querySelectorAll('[data-lesson]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.lesson) === lessonId)));
  if (renderedDoc !== lessonId) { renderedDoc = lessonId; $('#lesson-view').innerHTML = lessonId === 6 ? lessonSixDocument(backpackMissions, icon) : lessonId === 5 ? lessonFiveDocument(artifactMissions, icon) : lessonId === 4 ? lessonFourDocument(forestMissions, icon) : lessonId === 3 ? lessonThreeDocument(forgeMissions, icon) : lessonId === 2 ? lessonTwoDocument(guardianMissions, icon) : lessonOneDoc; }
}
function switchLesson(next) {
  if (next === lessonId || !LESSONS.includes(next)) return;
  lessonLearning().level = level;
  lessonId = next; course.lesson = next; level = lessonLearning().level;
  if (lessonId >= 2) { setGuardian(game, guardianModule); setMonsters(game, monstersModule); } else { removeGuardian(game); removeMonsters(game); }
  if (lessonId >= 3) { setForge(game, forgeModule); game.weaponsReceived = lessonId >= 4 || learning3.received; forgeEvidence = freshForgeEvidence(); } else removeForge(game);
  // Рюкзак урока 06 убираем до леса: без него Древень возвращается на поляну.
  if (lessonId < 6) removeBackpack(game);
  if (lessonId >= 4) { setForest(game, forestModule); forestEvidence = freshForestEvidence(); } else removeForest(game);
  if (lessonId >= 5) { setArtifact(game, artifactModule); game.swarmReceived = Boolean(game.swarm) && (lessonId >= 6 || learning5.received); artifactEvidence = freshArtifactEvidence(); } else removeArtifact(game);
  if (lessonId >= 6) { setBackpack(game, packModule); restoreDrill(game); packEvidence = freshPackEvidence(); packToasts.clear(); }
  guardianEvidence = freshGuardianEvidence();
  checkLessonTypes();
  refreshOrders({ animate: false });
  saveProgress(); missionSignature = ''; renderLessonChrome(); trackLearning(); updateUI();
  $('.lesson-panel').scrollTop = 0;
  toast(lessonId === 6 ? 'Древень повержен: за его пнём проход к тайнику. На поляне леса стоит палатка исследователя, на экране — пояс из трёх слотов.' : lessonId === 5 ? 'На поляне леса открылась мастерская, а Древень оброс корой: оружие её не берёт. Рой светлячков из student/artifact.js — твой ответ.' : lessonId === 4 ? 'Ворота на восточном берегу открыты. За ними лес, фонари и Древень.' : lessonId === 3 ? 'На северном берегу открылась тропа к кузнице. Клавиши 1, 2, 3 — оружие.' : lessonId === 2 ? 'На острове появился Хранитель! Он ждёт в центре острова.' : 'Урок 01: числа и первое условие.');
}
function openLab() {
  introReplay = false;
  if (game.status === 'playing') togglePause(game);
  learning.phase = 'lab'; saveProgress(); clearInput(); updatePhase(); showView('game');
  missionSignature = ''; renderMission();
}
function renderMission() {
  const m = lessonMissions()[level];
  const state = evaluate(level);
  const saved = lessonLearning().progress[level];
  document.querySelectorAll('[data-level]').forEach(b => {
    b.setAttribute('aria-selected', b.dataset.level === level);
    b.setAttribute('tabindex', b.dataset.level === level ? '0' : '-1');
  });
  $('#mission-content').setAttribute('aria-labelledby', `tab-${level}`);
  const count = lessonLearning().hints[level];
  const isRules = m.file === 'rules.js';
  $('.panel-intro').innerHTML = m.file === 'backpack.js' ? 'Шаги урока — в панели <strong>BlockQuest</strong> в VS Code. Файл: <strong>student/backpack.js</strong>, объект пиши ниже строки «БОМБА», массив и функции — ниже строки «РЮКЗАК».' : m.file === 'artifact.js' ? 'Шаги урока — в панели <strong>BlockQuest</strong> в VS Code. Файл: <strong>student/artifact.js</strong>, объект и функции пиши ниже строки «АМУЛЕТ».' : m.file === 'forest.js' ? 'Шаги урока — в панели <strong>BlockQuest</strong> в VS Code. Файл: <strong>student/forest.js</strong>, функции пиши ниже строки «ФАЗЫ ДРЕВНЯ».' : m.file === 'forge.js' ? 'Открой <strong>student/forge.js</strong> в VS Code. Свои функции пиши ниже строки «ЗАКАЗЫ КУЗНЕЦА».' : m.file === 'guardian.js' ? 'Открой <strong>student/guardian.js</strong> в VS Code. Слева от = имя, справа значение.' : isRules ? 'Открой <strong>student/rules.js</strong> в VS Code. Своё условие пиши внутри готовой оболочки.' : 'Открой <strong>student/config.js</strong> в VS Code. Начни с одного числа.';
  const next = Object.keys(missions)[Object.keys(missions).indexOf(level) + 1];
  $('#mission-content').innerHTML = `
    <div class="mission-meta"><span class="mission-number">${m.label.toUpperCase()}</span><span>${m.tag}</span></div>
    <h3 class="mission-title">${m.title}</h3><p class="mission-story">${m.story}</p><p class="mission-goal">${m.goal}</p>
    <div class="file-tab">${icon('code')}<span>student/<strong>${m.file}</strong></span><span class="file-dot" title="Настройки загружены"></span></div>
    <div class="code-preview" aria-label="Применённый фрагмент student/${m.file}" id="config-preview"></div>
    <div class="config-footnote"><span class="status-dot"></span><span id="config-status">Применено в игре</span><button id="copy-path" aria-label="Скопировать путь student/${m.file}" title="Скопировать путь">${icon('code')}</button></div>
    <p id="parameter-purpose" class="parameter-purpose"></p>
    <div class="mission-hints">${count ? `<ol>${m.hints.slice(0,count).map(h=>`<li>${h}</li>`).join('')}</ol>` : ''}${count < 3 ? `<button class="text-button" id="next-hint">${icon('bolt')}Подсказка ${count+1} из 3</button>` : '<span class="hint-exhausted">Все подсказки открыты. Можно позвать преподавателя.</span>'}</div>
    <div class="mission-verification ${state.tested ? 'verified' : ''}" role="status">${icon(state.tested ? 'check' : 'code')}<span>${configError ? 'Сначала исправь ошибку в файле.' : state.tested ? m.success : state.configured ? m.testInstruction : m.waiting ?? (isRules ? 'Сохрани правило, нажми ↻ и проверь момент появления бонуса.' : 'Жду изменения в student/config.js')}</span></div>
    ${lessonId === 2 ? guardianFight() : ''}
    ${lessonId === 3 ? forgeCards() : ''}
    ${lessonId === 4 ? forestCards() : ''}
    ${lessonId === 5 ? artifactCards() : ''}
    ${lessonId === 6 ? backpackCards() : ''}
    ${saved.done ? '<p class="mission-history">Этот маршрут уже пройден. Можно продолжать эксперименты.</p>' : ''}
    ${state.tested || saved.done ? `<div class="reflection"><p>${m.check}</p><label class="mission-complete"><input type="checkbox" id="mission-complete" ${saved.understood ? 'checked' : ''}/><span class="checkbox-art">${icon('check')}</span><span>Проверил и могу объяснить</span></label><small>Это твоя самооценка. Объясни результат преподавателю.</small></div>` : ''}
    ${next && saved.done ? `<button id="next-mission" data-next="${next}" class="primary-button">Следующий маршрут ${icon('arrow')}</button>` : ''}
    ${lessonId === 1 && level === 'challenge' ? aiActivity : ''}
    ${lessonId === 2 && level === 'challenge' ? rageCard() : ''}
    ${lessonId === 2 && level === 'easy' && (learning2.progress.easy.done || state.tested) ? `<section class="experiment-card"><button id="toggle-experiment" aria-expanded="${learning2.experimentOpen}">${icon('bolt')}А что, если?.. ${learning2.experimentOpen ? '−' : '+'}</button>${learning2.experimentOpen ? guardianExperiments : ''}</section>` : ''}
    ${lessonId === 3 && level === 'easy' && (learning3.progress.easy.done || state.tested) ? `<section class="experiment-card"><button id="toggle-experiment" aria-expanded="${learning3.experimentOpen}">${icon('bolt')}А что, если?.. ${learning3.experimentOpen ? '−' : '+'}</button>${learning3.experimentOpen ? forgeExperiments : ''}</section>` : ''}
    ${lessonId === 4 && level === 'easy' && (learning4.progress.easy.done || state.tested) ? `<section class="experiment-card"><button id="toggle-experiment" aria-expanded="${learning4.experimentOpen}">${icon('bolt')}А что, если?.. ${learning4.experimentOpen ? '−' : '+'}</button>${learning4.experimentOpen ? forestExperiments : ''}</section>` : ''}
    ${lessonId === 5 && level === 'easy' && (learning5.progress.easy.done || state.tested) ? `<section class="experiment-card"><button id="toggle-experiment" aria-expanded="${learning5.experimentOpen}">${icon('bolt')}А что, если?.. ${learning5.experimentOpen ? '−' : '+'}</button>${learning5.experimentOpen ? artifactExperiments : ''}</section>` : ''}
    ${lessonId === 1 && level === 'easy' && (learning.progress.easy.done || evaluateMission('easy',game.config,evidence,game.warnings).tested) ? `<section class="experiment-card"><button id="toggle-experiment" aria-expanded="${learning.experimentOpen}">${icon('bolt')}А что, если?.. ${learning.experimentOpen ? '−' : '+'}</button>${learning.experimentOpen ? '<p>Предскажи: что будет со скоростью 15? А 50? Измени число в VS Code, сравни управление и верни удобное значение.</p><p>Затем попробуй сделать слизней быстрее героя. Меняй одно число за раз. Все пять настроек показаны выше.</p>' : ''}</section>` : ''}
  `;
  $('#mission-count').textContent = `${Object.values(lessonLearning().progress).filter(p=>p.done).length} / 3`;
  $('#parameter-purpose').textContent = m.purpose;
  $('#mission-complete')?.addEventListener('change', e => {
    saved.understood = e.target.checked;
    if (!saved.understood) saved.done = false;
    saveProgress(); missionSignature = ''; trackLearning();
  });
  if (lessonId === 1 && level === 'challenge') {
    $('#ai-prompt-preview').textContent = aiPrompt;
    document.querySelectorAll('[data-ai-note]').forEach(input => { input.value = learning.aiNotes[input.dataset.aiNote]; });
  }
  renderConfig();
}
const hitsWord = n => n % 10 === 1 && n % 100 !== 11 ? 'удар' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'удара' : 'ударов';
// Прогноз ударов и ход боя: ученик сравнивает свой расчёт с результатом в игре.
function guardianFight() {
  const g = game.guardian; if (!g) return '';
  const e = guardianEvidence, predicted = learning2.prediction;
  const prediction = level === 'normal' ? `<label class="prediction"><span>Мой прогноз: сколько ударов нужно?</span><input id="hit-prediction" type="number" min="0" max="999" inputmode="numeric" value="${/^\d+$/.test(predicted) ? predicted : ''}" /></label>` : '';
  const result = e.secret ? `Секретный кристалл найден: +${e.reward} очков.`
    : e.defeated ? `${g.name} побеждён за ${e.hits} ${hitsWord(e.hits)}. Забери секретный кристалл.`
    : e.hits ? `Удары по хранителю: ${e.hits}. Здоровье ${g.health} из ${g.maxHealth}.` : '';
  const compare = level === 'normal' && e.defeated && predicted !== '' ? ` Прогноз: ${predicted} · факт: ${e.hits}${Number(predicted) === e.hits ? ' — совпало!' : ' — разберись, почему иначе.'}${game.guardianSettings.guardianRegen > 0 ? ' Хранитель лечился во время боя: удары считать сложнее.' : ''}` : '';
  const fight = document.createElement('p'); fight.textContent = result + compare;
  return prediction + (result ? `<p class="guardian-fight" role="status">${fight.innerHTML}</p>` : '');
}
const esc = text => String(text).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
// Урок 03: оружие с уроном и числом ударов, карточки заказов с таблицей «вызов → ждём → получили».
function weaponCard() {
  const s = game.forgeSettings, g = game.guardian; if (!s) return '';
  const rows = WEAPON_ORDER.map(key => {
    const w = WEAPONS[key], damage = s[w.key], hits = g && damage > 0 ? Math.ceil(g.maxHealth / damage) : '—';
    const spider = spiderDamage(damage, key), spiderHits = spider > 0 ? Math.ceil(SPIDER.health / spider) : '—';
    return `<tr class="${game.weapon === key ? 'current' : ''}"><td><kbd>${w.slot}</kbd></td><td>${w.name}</td><td>${damage}</td><td>${w.pace}, ${String(w.cooldown).replace('.', ',')} с</td><td>${hits}</td><td>${spiderHits}${spider < damage ? ' <small>(панцирь: −' + spider + ')</small>' : ''}</td></tr>`;
  });
  const regen = g && game.guardianSettings.guardianRegen > 0 ? ' Хранитель лечится: ударов будет больше.' : '';
  const hand = game.weaponsReceived ? `В руке: ${WEAPONS[game.weapon].name}. Клавиши 1, 2, 3 в игре. Молот бьёт дальше, сильнее отбрасывает и дольше оглушает, но медленнее. Паук у ворот в лес: ${SPIDER.health} здоровья и панцирь — меч по нему бьёт вполсилы.` : 'Оружие пока у кузнеца: дойди до него по тропе на север, он выдаст все три.';
  return `<section class="order-card"><div class="eyebrow">ОРУЖИЕ ИЗ КУЗНИЦЫ</div><table class="trial-table"><thead><tr><th></th><th>Оружие</th><th>Урон</th><th>Откат</th><th>Ударов по ${esc(g ? g.name : 'хранителю')}</th><th>По пауку</th></tr></thead><tbody>${rows.join('')}</tbody></table><p class="order-note">${hand}${regen}</p></section>`;
}
// Урок 04: фонари с яркостью из файла, таблица фаз Древня, помощник внутри и слова Древня.
function lanternCard() {
  const s = game.forestSettings; if (!s) return '';
  const rows = LANTERN_ORDER.map(key => `<tr><td>${esc(key)}</td><td>${s[key]}</td><td>${s[key] > 0 ? `круг ${s[key]} шагов` : 'погас'}</td></tr>`);
  const where = game.area === 'forest' ? 'Ты в лесу: круги света видны на земле, число — над фонарём.' : 'Войди в лес через восточные ворота: круги света видны на земле. Древень гонится по всему лесу, в круг не заходит: там можно отдышаться, бьют его снаружи.';
  return `<section class="order-card"><div class="eyebrow">ФОНАРИ ЛЕСА</div><table class="trial-table"><thead><tr><th>Имя</th><th>Яркость</th><th>В лесу</th></tr></thead><tbody>${rows.join('')}</tbody></table><p class="order-note">${where}${forestResults.glow ? ` Рецепт: функция ${esc(forestResults.glow.name)} вызвана ${forestResults.glow.calls} раза.` : ' Пока формула написана три раза: напиши функцию glow(size) и вызови её трижды.'}</p></section>`;
}
function helperCard() {
  const helper = forestResults.helper;
  const status = helper ? `Помощник ${helper} вызывается внутри treantPhase.` : forestResults.phase.status === 'missing' ? 'Сначала напиши treantPhase.' : 'Жду свою функцию без export, вызванную внутри treantPhase: if (isDanger(health)) { ... }';
  return `<section class="order-card ${helper ? 'passed' : ''}"><div class="eyebrow">ПОМОЩНИК ВНУТРИ</div><h4>Условие с именем</h4><p>function isDanger(health) { return health &lt;= 30; } — возвращает да или нет. Внутри treantPhase: if (isDanger(health)) { return "giant"; }</p><div class="mission-verification ${helper ? 'verified' : ''}" role="status">${icon(helper ? 'check' : 'bolt')}<span>${esc(status)}</span></div></section>`;
}
function treantCard() {
  const t = game.treant; if (!t) return '';
  const fight = t.defeated ? `Древень побеждён за ${t.hits} ${hitsWord(t.hits)}: +${TREANT.reward} очков. Вернётся через ${Math.ceil(t.respawn)} с.` : `Древень: ${t.health} из ${t.maxHealth} · фаза «${PHASE_LABEL[t.phase]}» ("${t.phase}") · ударов: ${t.hits}.`;
  const seen = forestEvidence.phases.length ? ` Фазы в бою: ${forestEvidence.phases.map(ph => `"${ph}"`).join(' → ')}.` : '';
  return `<p class="guardian-fight" role="status">${esc(fight + seen)}</p>`;
}
// Урок 05: объект роя, подпись, новичок, жало, огонь, предел и потеря — таблицы «вызов / ждём / получили».
function swarmCard() {
  const r = artifactResults.object, s = game.swarm, settings = game.artifactSettings;
  const table = r.rows.length ? `<table class="trial-table"><thead><tr><th>Отделение</th><th>Ждём</th><th>Получили</th><th></th></tr></thead><tbody>${r.rows.map(row => `<tr class="${row.ok ? 'ok' : 'fail'}"><td>${esc(row.call)}</td><td>${esc(row.expected)}</td><td>${esc(row.got)}</td><td>${row.ok ? '✔' : '✘'}</td></tr>`).join('')}</tbody></table>` : '';
  const state = !settings || !s ? '' : !game.swarmReceived ? ' Банка со светлячками стоит на верстаке мастерской: зайди в дверь, чтобы выпустить рой.' : ` С тобой: «${s.label}», светлячков ${s.item.count} из ${SWARM_MAX}.`;
  return `<section class="order-card ${r.status === 'passed' ? 'passed' : ''}"><div class="eyebrow">РОЙ · ОБЪЕКТ</div><h4>Одна коробка, четыре отделения</h4><p>export const swarm = { name: "Светлячки", color: "gold", count: 2, power: 2 }; Отделение открывается через точку: swarm.count. Цвета: ${COLOR_NAMES.join(', ')}.</p>${table}<div class="mission-verification ${r.status === 'passed' ? 'verified' : ''}" role="status">${icon(r.status === 'passed' ? 'check' : 'bolt')}<span>${esc(r.message + state)}</span></div></section>`;
}
function artifactOrderCard(key) {
  const order = ARTIFACT_CARDS[key], result = artifactResults[key], passed = result.status === 'passed';
  const table = result.rows.length ? `<table class="trial-table"><thead><tr><th>Вызов</th><th>Ждём</th><th>Получили</th><th></th></tr></thead><tbody>${result.rows.map(row => `<tr class="${row.ok ? 'ok' : 'fail'}"><td>${esc(row.call)}</td><td>${esc(row.expected)}</td><td>${esc(row.got)}</td><td>${row.ok ? '✔' : '✘'}</td></tr>`).join('')}</tbody></table>` : '';
  return `<section class="order-card ${passed ? 'passed' : ''}" data-order="${key}"><div class="eyebrow">ЗАКАЗ МАСТЕРСКОЙ · ${esc(order.item.toUpperCase())}</div><h4>${esc(order.title)}</h4><p>${esc(order.story)}</p><p>${esc(order.goal)}</p><code class="order-signature">export function ${order.fn}(${order.params}) { ... }</code>${table}${order.hints.map((hint, i) => `<details><summary>Подсказка ${i + 1}</summary><p class="order-hint">${esc(hint)}</p></details>`).join('')}<div class="mission-verification ${passed ? 'verified' : ''}" role="status">${icon(passed ? 'check' : 'bolt')}<span>${esc(result.message)}</span></div></section>`;
}
function capHelperCard() {
  const helper = artifactResults.helper;
  const status = helper ? `Помощник ${helper} вызывается внутри onCrystal.` : artifactResults.join.status === 'missing' ? 'Сначала напиши onCrystal.' : 'Жду свою функцию без export, вызванную внутри onCrystal: if (canJoin(swarm)) { ... }';
  return `<section class="order-card ${helper ? 'passed' : ''}"><div class="eyebrow">ПОМОЩНИК ВНУТРИ</div><h4>Условие с именем</h4><p>function canJoin(swarm) { return swarm.count &lt; 5; } — отвечает да или нет, как isDanger. Внутри onCrystal: if (canJoin(swarm)) { swarm.count = swarm.count + 1; }</p><div class="mission-verification ${helper ? 'verified' : ''}" role="status">${icon(helper ? 'check' : 'bolt')}<span>${esc(status)}</span></div></section>`;
}
function swarmFight() {
  const e = artifactEvidence, t = game.treant;
  const parts = [e.workshop ? 'мастерская открыта' : 'в мастерской ещё не был', `светлячков позвано: ${e.joined}`, `укусов: ${e.stings}`, e.burned ? 'кора горела' : t?.bark ? 'кора цела' : ''].filter(Boolean);
  return `<p class="guardian-fight" role="status">${esc(parts.join(' · '))}</p>`;
}
// Урок 06: объект бомбы, пояс и таблицы «вызов / ждём / получили» для функций рюкзака.
function packTable(result, head = 'Вызов') {
  return result.rows.length ? `<table class="trial-table"><thead><tr><th>${head}</th><th>Ждём</th><th>Получили</th><th></th></tr></thead><tbody>${result.rows.map(row => `<tr class="${row.ok ? 'ok' : 'fail'}"><td>${esc(row.call)}</td><td>${esc(row.expected)}</td><td>${esc(row.got)}</td><td>${row.ok ? '✔' : '✘'}</td></tr>`).join('')}</tbody></table>` : '';
}
function packValueCard(key, eyebrow, title, text, head) {
  const r = packResults[key], passed = r.status === 'passed';
  return `<section class="order-card ${passed ? 'passed' : ''}"><div class="eyebrow">${eyebrow}</div><h4>${title}</h4><p>${esc(text)}</p>${packTable(r, head)}<div class="mission-verification ${passed ? 'verified' : ''}" role="status">${icon(passed ? 'check' : 'bolt')}<span>${esc(r.message)}</span></div></section>`;
}
function packOrderCard(key) {
  const order = PACK_ORDERS[key], result = packResults[key], passed = result.status === 'passed';
  return `<section class="order-card ${passed ? 'passed' : ''}" data-order="${key}"><div class="eyebrow">РЮКЗАК · ФУНКЦИЯ</div><h4>${esc(order.title)}</h4><code class="order-signature">export function ${order.fn}(${order.params}) { ... }</code>${packTable(result)}<div class="mission-verification ${passed ? 'verified' : ''}" role="status">${icon(passed ? 'check' : 'bolt')}<span>${esc(result.message)}</span></div></section>`;
}
function packProgress() {
  const e = packEvidence, pack = game.pack;
  const parts = [e.tent ? 'палатка найдена' : 'в палатке ещё не был', `пробных бросков: ${e.tests}`, e.cracked ? 'пробный камень раскололся' : '', e.lianas ? 'лианы срезаны' : '', e.rocks ? 'завал взорван' : '', e.key ? 'ключ в рюкзаке' : '', e.vault ? 'тайник открыт' : ''].filter(Boolean);
  const belt = pack ? ` · пояс: ${pack.belt.map(item => item === undefined ? 'пусто' : `"${item}"`).join(', ')}` : '';
  return `<p class="guardian-fight" role="status">${esc(parts.join(' · ') + belt)}</p>`;
}
function backpackCards() {
  if (level === 'easy') return packProgress() + packValueCard('bomb', 'БОМБА · ОБЪЕКТ', 'Своя коробка: name, color, power, fuse', 'Объект в фигурных скобках: два текста в кавычках и два числа. Отделение открывается через точку: bomb.power.', 'Отделение') + packOrderCard('canBreak');
  if (level === 'normal') return packProgress() + packValueCard('belt', 'РЮКЗАК · МАССИВ', 'Пояс: слоты 0, 1 и 2', 'Массив в квадратных скобках: export const backpack = ["sword", "axe", "hammer"]; Предметы: "sword", "axe", "hammer", "bomb", "key", "potion".', 'Слот') + packOrderCard('take');
  return packProgress() + packOrderCard('put') + packOrderCard('canOpen');
}
function renderPackSource() {
  const preview = $('#config-preview'); preview.replaceChildren();
  const pre = document.createElement('pre'); pre.className = 'rule-source';
  pre.textContent = stripComments(packSource).split('\n').map(line => line.trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  preview.append(pre);
  const pack = game.pack; if (!pack) return;
  const rows = [...(pack.bomb ? Object.entries(pack.bomb).map(([key, value]) => `bomb.${key} = ${typeof value === 'string' ? `"${value}"` : value}`) : []), ...(pack.own ? pack.belt.map((item, i) => `backpack[${i}] = ${item === undefined ? 'undefined' : `"${item}"`}`) : [])];
  if (!rows.length) return;
  const applied = document.createElement('div'); applied.className = 'applied-values';
  const heading = document.createElement('strong'); heading.textContent = 'Игра получила';
  applied.append(heading, ...rows.map(text => { const row = document.createElement('code'); row.textContent = text; return row; }));
  preview.append(applied);
}
function artifactCards() {
  if (level === 'easy') return swarmCard() + artifactOrderCard('describe');
  if (level === 'normal') return swarmFight() + artifactOrderCard('join') + artifactOrderCard('sting');
  return swarmFight() + artifactOrderCard('burn') + capHelperCard() + artifactOrderCard('cap') + artifactOrderCard('shake');
}
function forestCards() {
  const phase = orderCard('phase', FOREST_CARDS.phase, forestResults.phase);
  if (level === 'easy') return lanternCard();
  if (level === 'normal') return treantCard() + phase;
  return helperCard() + phase + orderCard('says', FOREST_CARDS.says, forestResults.says);
}
// Итог экспедиции у портала подводит черту под уроком: что сделано на острове, кроме кристаллов.
function expeditionSummary() {
  if (lessonId === 6) return `Рюкзак: ${game.pack?.own ? 'твой массив' : 'пояс игры'} · завал: ${packEvidence.rocks ? 'взорван' : 'цел'} · ключ: ${packEvidence.key ? 'в рюкзаке' : 'не найден'} · тайник: ${packEvidence.vault ? 'открыт' : 'закрыт'}`;
  if (lessonId === 5) return `Рой: ${game.swarmReceived ? 'с тобой' : 'в банке на верстаке'} · светлячков позвано: ${artifactEvidence.joined} · укусов: ${artifactEvidence.stings} · Древень: ${forestEvidence.defeated ? 'побеждён' : 'не побеждён'}`;
  if (lessonId === 4) return `Лес: ${forestEvidence.entered ? 'пройден' : 'ещё не открыт'} · Древень: ${forestEvidence.defeated ? 'побеждён' : forestEvidence.treantHits ? `${forestEvidence.treantHits} ${hitsWord(forestEvidence.treantHits)}` : 'не тронут'} · фазы: ${forestResults.phase.status === 'passed' ? 'сходятся' : 'пока нет'}`;
  if (lessonId === 3) return `Заказов кузнеца: ${game.rack.ordersDone ?? 0} из ${game.rack.ordersTotal ?? 4} · ${game.gateKey ? 'паук побеждён, ключ от ворот у тебя' : 'паук у ворот ещё ждёт'}${guardianEvidence.secret ? ' · секрет хранителя найден' : ''}`;
  if (lessonId === 2) return guardianEvidence.secret ? 'Секретный кристалл хранителя найден' : game.guardian?.defeated ? 'Хранитель побеждён — секрет остался' : 'Хранитель в центре острова не побеждён';
  return 'А что изменится, если поменять правила?';
}
function orderCard(key, order, result) {
  const passed = result.status === 'passed';
  const table = result.rows.length ? `<table class="trial-table"><thead><tr><th>Вызов</th><th>Ждём</th><th>Получили</th><th></th></tr></thead><tbody>${result.rows.map(row => `<tr class="${row.got === '…' ? '' : row.ok ? 'ok' : 'fail'}"><td>${esc(row.call)}</td><td>${esc(row.expected)}</td><td>${esc(row.got)}</td><td>${row.got === '…' ? '' : row.ok ? '✔' : '✘'}</td></tr>`).join('')}</tbody></table>` : '';
  const examples = !result.rows.length && order.cases ? `<p class="order-note">Примеры: ${order.cases.map(c => esc(`${order.fn}(${c.args.map(describeShort).join(', ')}) → ${describeShort(c.expected)}`)).join(' · ')}</p>` : '';
  return `<section class="order-card ${passed ? 'passed' : ''}" data-order="${key}"><div class="eyebrow">ЗАКАЗ КУЗНЕЦА · ${esc(order.item.toUpperCase())}</div><h4>${esc(order.title)}</h4>${order.story ? `<p>${esc(order.story)}</p>` : ''}<p>${esc(order.goal)}</p><code class="order-signature">export function ${order.fn}(${order.params}) { ... }</code>${examples}${table}${order.hints.map((hint, i) => `<details><summary>Подсказка ${i + 1}</summary><p class="order-hint">${esc(hint)}</p></details>`).join('')}<div class="mission-verification ${passed ? 'verified' : ''}" role="status">${icon(passed ? 'check' : 'bolt')}<span>${esc(result.message)}</span></div></section>`;
}
function secretCard() {
  const table = orderResults.secret;
  return `<section class="order-card"><div class="eyebrow">ДУЭЛЬ · РЕЦЕПТ ДЛЯ СОСЕДА</div><h4>Секретный рецепт</h4><p>Напиши функцию secretRecipe(metal) со своей формулой. Здесь видна только таблица ответов для 1–5: сосед угадывает формулу по ней и пишет такую же у себя.</p>${table ? `<table class="trial-table"><tbody>${table.map(r => `<tr><td>secretRecipe(${r.input})</td><td>→ ${esc(r.output)}</td></tr>`).join('')}</tbody></table>` : '<p class="order-note">Жду функцию secretRecipe в student/forge.js.</p>'}</section>`;
}
function forgeCards() {
  const cards = tierOrders[level].map(key => orderCard(key, ORDER_CARDS[key], orderResults[key])).join('');
  const extras = level === 'challenge' ? `<section class="experiment-card"><button id="toggle-extra" aria-expanded="${extraOpen}">${icon('bolt')}Для быстрых ${extraOpen ? '−' : '+'}</button>${extraOpen ? Object.entries(EXTRA_CARDS).map(([key, order]) => orderCard(key, order, orderResults[key])).join('') + secretCard() : ''}</section>` : '';
  return (level === 'easy' ? weaponCard() : '') + cards + extras;
}
function smithSays(recipe) {
  const failing = ['armor', 'spark', 'lightning'].find(key => ['failed', 'error'].includes(orderResults[key].status));
  const done = MAIN_ORDERS.filter(key => orderResults[key].status === 'passed').length;
  if (!game.weaponsReceived) return 'Подойди ближе — выдам оружие. Урон считаю по твоему файлу.';
  if (game.forgeWarnings.length) return 'Проверь оружие в student/forge.js: подсказка в лаборатории.';
  if (!recipe) return 'Три раза одна формула? Напиши рецепт один раз: function forge(metal).';
  if (failing) return `Заказ «${ORDERS[failing].title}» не сходится: смотри манекен.`;
  if (done === MAIN_ORDERS.length) return 'Все заказы выполнены. Молния твоя!';
  if (done === 0) return 'Меч, топор и молот готовы. Выбирай: 1, 2, 3. На доске заказы.';
  return `Заказов выполнено: ${done} из ${MAIN_ORDERS.length}. Продолжай.`;
}
// Кузнец проверяет заказы после каждого сохранения: новый зачёт — праздник, новая ошибка — красный горн.
function refreshOrders({ animate = true } = {}) {
  if (lessonId < 3 || !game.forgeSettings) return;
  const previous = orderResults;
  orderResults = evaluateOrders(forgeModule, forgeSource, game.dummy?.returns ?? []);
  const recipe = recipeFunction(forgeSource);
  const rack = { sword: Boolean(recipe), axe: Boolean(recipe), hammer: Boolean(recipe), ordersDone: MAIN_ORDERS.filter(key => orderResults[key].status === 'passed').length, ordersTotal: MAIN_ORDERS.length };
  for (const key of ['armor', 'spark', 'lightning']) rack[ORDERS[key].reward] = orderResults[key].status === 'passed';
  const failing = Object.keys(ORDER_CARDS).some(key => ['failed', 'error'].includes(orderResults[key].status));
  const after = { rack, lightning: orderResults.lightning.status === 'passed', says: smithSays(recipe), mood: failing || game.forgeWarnings.length ? 'sad' : 'idle' };
  for (const key of ['armor', 'spark', 'lightning']) if (orderResults[key].status === 'passed') report('lesson-03', `orders.${key}`);
  // Пока кузнец перековывает, свежий итог откладывается до конца работы, а не показывается раньше времени.
  if (!animate) { if (game.forging) game.forging.after = after; else setForgeStatus(game, after); return; }
  // Сохранение файла — перековка: стойка, молния и вердикт по заказам появляются, когда кузнец закончит.
  const keys = [...Object.keys(ORDER_CARDS), ...Object.keys(EXTRA_CARDS)].filter(key => key !== 'hits');
  const changed = keys.filter(key => orderResults[key].status !== previous[key]?.status || JSON.stringify(orderResults[key].rows) !== JSON.stringify(previous[key]?.rows));
  const trials = changed.filter(key => orderResults[key].rows.length).flatMap(key => orderResults[key].rows.map(row => ({ text: `${row.call} → ${row.got} ${row.ok ? '✔' : '✘'}`, ok: row.ok })));
  const newlyPassed = changed.find(key => orderResults[key].status === 'passed');
  startForging(game, { trials: trials.slice(0, 12), item: newlyPassed ? (ORDER_CARDS[newlyPassed] ?? EXTRA_CARDS[newlyPassed]).item : null, ok: !failing && !game.forgeWarnings.length, after });
}
function rageCard() {
  const rageAt = guardianEvidence.rageAt;
  const status = game.moodWarning ? 'Сначала исправь правило ярости: подсказка выше.'
    : rageAt !== null ? `Ярость сработала при здоровье ${rageAt}. Урон хранителя: ${game.guardianSettings.guardianDamage} → ${game.guardianSettings.rageDamage}. Объясни, почему ярость началась именно здесь.`
    : !game.guardianMood ? 'В student/guardian.js нет оболочки guardianMood. Её можно взять из заготовки урока 02.'
    : 'Жду правила ярости: напиши условие внутри guardianMood, сохрани и бей хранителя.';
  return `<section class="bonus-card"><div class="eyebrow">БОНУС · ЛОГИКА МОНСТРА</div><h4>Ярость хранителя</h4><p>${rageBonus.goal}</p>${rageBonus.hints.map((hint, i) => `<details><summary>Подсказка ${i + 1}</summary><p>${hint}</p></details>`).join('')}<div class="mission-verification ${rageAt !== null ? 'verified' : ''}" role="status">${icon(rageAt !== null ? 'check' : 'bolt')}<span>${status}</span></div></section>`;
}
function lessonWarnings() {
  if (configError) return ['syntax'];
  if (lessonId === 6) return [...game.forestWarnings, ...game.artifactWarnings, ...(game.pack?.warnings ?? [])];
  if (lessonId === 5) return [...game.forestWarnings, ...game.artifactWarnings];
  if (lessonId === 4) return [...game.forestWarnings];
  if (lessonId === 3) return [...game.forgeWarnings];
  return lessonId === 2 ? [...game.guardianWarnings, ...game.monsterWarnings] : [...game.warnings, ...(game.ruleWarning ? [game.ruleWarning] : [])];
}
function evaluate(key) {
  if (lessonId === 6) return evaluatePackMission(key, packResults, packEvidence, lessonWarnings());
  if (lessonId === 5) return evaluateArtifactMission(key, artifactResults, artifactEvidence, lessonWarnings());
  if (lessonId === 4) return evaluateForestMission(key, forestState(forestResults), forestEvidence, lessonWarnings());
  if (lessonId === 3) return evaluateForgeMission(key, forgeState(forgeSource, orderResults), forgeEvidence, lessonWarnings());
  return lessonId === 2
    ? evaluateGuardianMission(key, game.guardianSettings, guardianSource, guardianEvidence, lessonWarnings())
    : evaluateMission(key, game.config, evidence, lessonWarnings());
}
function trackLearning() {
  const progress = lessonLearning().progress;
  for (const key of Object.keys(lessonMissions())) {
    const state = evaluate(key);
    if (state.tested && progress[key].understood && !progress[key].done) {
      progress[key].done = true; saveProgress();
      if (key === level) toast(key !== 'challenge' ? 'Маршрут пройден. Теперь можно попробовать следующий.' : lessonId === 6 ? 'Маршрут пройден. Объясни соседу, что лежит в backpack[1] и кто выбирает слот для put.' : lessonId === 5 ? 'Маршрут пройден. Объясни соседу, что лежит в отделениях роя и кто вызывает stingDamage.' : lessonId === 4 ? 'Маршрут пройден. Объясни соседу, что возвращает isDanger и почему у неё нет export.' : lessonId === 3 ? 'Маршрут пройден. Объясни соседу, что получает и что возвращает твоя функция.' : lessonId === 2 ? 'Маршрут пройден. Дай другу прочитать твой файл и предсказать бой.' : 'Маршрут пройден. Покажи свою способность и объясни правило.');
    }
  }
  const state = evaluate(level);
  const orderSignature = lessonId >= 3 ? Object.entries(orderResults).map(([key, result]) => [key, result?.status, result?.message, result?.rows?.map(row => row.got) ?? result]) : null;
  const artifactSignature = lessonId === 5 ? [artifactResults.object.status, artifactResults.object.message, ...['describe', 'join', 'cap', 'sting', 'burn', 'shake'].map(k => [artifactResults[k].status, artifactResults[k].message, artifactResults[k].rows.map(row => row.got)]), artifactResults.helper, game.artifactSettings, game.artifactWarnings, game.swarmWarning, game.swarmReceived, game.swarm?.item, game.swarm?.label, game.treant?.bark, game.treant?.burning > 0, artifactEvidence] : null;
  const forestSignature = lessonId >= 4 ? [forestResults.phase.status, forestResults.phase.message, forestResults.phase.rows.map(row => row.got), forestResults.says.status, forestResults.says.rows.map(row => row.got), forestResults.helper, forestResults.glow, game.forestSettings, game.forestWarnings, game.phaseWarning, game.area, game.treant?.phase, game.treant?.health, game.treant?.defeated, forestEvidence] : null;
  const packSignature = lessonId === 6 ? [Object.values(packResults).map(r => [r.status, r.message, r.rows.map(row => row.got)]), game.pack?.belt, game.pack?.bomb, game.pack?.warnings, game.packWarning, game.pack?.own, packEvidence] : null;
  const signature = JSON.stringify([packSignature,lessonId,level,state,lessonLearning().hints,progress,lessonLearning().experimentOpen,extraOpen,game.ruleWarning,game.guardianWarnings,game.monsterWarnings,game.moodWarning,guardianEvidence,game.guardian?.health,game.guardian?.rage,orderSignature,forgeEvidence,game.weapon,game.weaponsReceived,game.forgeWarnings,game.dummyWarning,game.guardian?.maxHealth,game.rack,game.lightning,game.gateKey,forestSignature,artifactSignature]);
  if (signature !== missionSignature) { missionSignature = signature; renderMission(); }
}
function renderGuardianSource() {
  const preview = $('#config-preview'); preview.replaceChildren();
  const pre = document.createElement('pre'); pre.className = 'rule-source';
  pre.textContent = stripComments(guardianSource).split('\n').map(line => line.trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  preview.append(pre);
  if (!game.guardianSettings) return;
  // Игра показывает результат вычислений: crystalPower * 3 превращается в число урона.
  const applied = document.createElement('div'); applied.className = 'applied-values';
  const heading = document.createElement('strong'); heading.textContent = 'Игра получила';
  applied.append(heading, ...Object.entries({ ...game.guardianSettings, ...game.monsterSettings }).map(([key, value]) => {
    const row = document.createElement('code'); row.textContent = `${key} = ${typeof value === 'string' ? `"${value}"` : value}`; return row;
  }));
  preview.append(applied);
}
function renderForgeSource() {
  const preview = $('#config-preview'); preview.replaceChildren();
  const pre = document.createElement('pre'); pre.className = 'rule-source';
  pre.textContent = stripComments(forgeSource).split('\n').map(line => line.trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  preview.append(pre);
  if (!game.forgeSettings) return;
  const applied = document.createElement('div'); applied.className = 'applied-values';
  const heading = document.createElement('strong'); heading.textContent = 'Игра получила';
  applied.append(heading, ...Object.entries(game.forgeSettings).map(([key, value]) => {
    const row = document.createElement('code'); row.textContent = `${key} = ${value}`; return row;
  }));
  preview.append(applied);
}
function renderForestSource() {
  const preview = $('#config-preview'); preview.replaceChildren();
  const pre = document.createElement('pre'); pre.className = 'rule-source';
  pre.textContent = stripComments(forestSource).split('\n').map(line => line.trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  preview.append(pre);
  if (!game.forestSettings) return;
  const applied = document.createElement('div'); applied.className = 'applied-values';
  const heading = document.createElement('strong'); heading.textContent = 'Игра получила';
  applied.append(heading, ...Object.entries(game.forestSettings).map(([key, value]) => {
    const row = document.createElement('code'); row.textContent = `${key} = ${value}`; return row;
  }));
  preview.append(applied);
}
function renderArtifactSource() {
  const preview = $('#config-preview'); preview.replaceChildren();
  const pre = document.createElement('pre'); pre.className = 'rule-source';
  pre.textContent = stripComments(artifactSource).split('\n').map(line => line.trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  preview.append(pre);
  if (!game.artifactSettings) return;
  const applied = document.createElement('div'); applied.className = 'applied-values';
  const heading = document.createElement('strong'); heading.textContent = 'Игра получила';
  applied.append(heading, ...Object.entries(game.artifactSettings).map(([key, value]) => {
    const row = document.createElement('code'); row.textContent = `swarm.${key} = ${typeof value === 'string' ? `"${value}"` : value}`; return row;
  }));
  preview.append(applied);
}
function renderConfig() {
  const file = lessonMissions()[level].file;
  const isRules = file === 'rules.js';
  const keys = learning.experimentOpen ? Object.keys(game.config) : ['playerSpeed'];
  if (file === 'backpack.js') renderPackSource();
  else if (file === 'artifact.js') renderArtifactSource();
  else if (file === 'forest.js') renderForestSource();
  else if (file === 'forge.js') renderForgeSource();
  else if (file === 'guardian.js') renderGuardianSource();
  else if (isRules) {
    $('#config-preview').replaceChildren();
    const pre = document.createElement('pre'); pre.className = 'rule-source';
    pre.textContent = ruleSource.split('\n').filter(line => !line.trimStart().startsWith('//')).join('\n').trim();
    $('#config-preview').append(pre);
  } else {
    $('#config-preview').innerHTML = keys.map(name => `<div class="active-code"><span class="line-number">${Object.keys(game.config).indexOf(name)+1}</span><code><span class="code-purple">export const</span> <span class="config-name">${name}</span> <span class="code-operator">=</span> <span class="code-number">${game.config[name]}</span><span class="code-operator">;</span></code></div>`).join('');
  }
  // Ошибка бонуса ярости видна в лаборатории, но не отменяет зачёт основных маршрутов.
  const extraWarning = !configError && (lessonId === 2 ? game.moodWarning : lessonId === 3 ? game.dummyWarning : lessonId === 4 ? game.phaseWarning : lessonId === 5 ? [game.phaseWarning, game.swarmWarning].filter(Boolean).join(' ') : lessonId === 6 ? [game.swarmWarning, game.packWarning].filter(Boolean).join(' ') : '');
  const warnings = extraWarning ? [...lessonWarnings(), extraWarning] : lessonWarnings();
  $('#config-status').textContent = configError ? 'Ошибка — показана последняя применённая версия' : warnings.length ? 'Проверь файл' : 'Применено в игре';
  $('#config-status').parentElement.classList.toggle('has-warning', !!warnings.length);
  $('#config-warning')?.remove();
  if (warnings.length && !configError) {
    const warning = document.createElement('div'); warning.id = 'config-warning'; warning.className = 'config-warning'; warning.setAttribute('role', 'alert');
    warning.textContent = warnings.join(' ');
    if (['guardian.js', 'forge.js', 'forest.js', 'artifact.js', 'backpack.js'].includes(file)) $('#config-preview').before(warning); else $('.config-footnote').after(warning);
  }
  $('#config-preview').title = file === 'backpack.js' ? 'bomb: name, color — текст; power 1–50, fuse 1–5 · backpack: три слова в кавычках' : file === 'artifact.js' ? `name: текст · color: ${COLOR_NAMES.join(', ')} · count: 0–${SWARM_MAX} · power: 0–20` : file === 'forest.js' ? Object.entries(FOREST_RECOMMENDED).map(([key, value]) => `${key}: рекомендуем ${value}`).join(' · ') : file === 'forge.js' ? Object.entries(FORGE_RECOMMENDED).map(([key, value]) => `${key}: рекомендуем ${value}`).join(' · ') : file === 'guardian.js' ? Object.entries(GUARDIAN_RECOMMENDED).map(([key, value]) => `${key}: рекомендуем ${value}`).join(' · ') : isRules ? 'Твоё применённое правило. Редактируй в VS Code, затем нажми ↻.' : keys.map(key=>`${key}: рекомендуем ${RECOMMENDED[key]}`).join(' · ');
}

function resetGame(playing = true) {
  game = newGame(game.config, game); evidence = freshEvidence(); guardianEvidence = freshGuardianEvidence(); forgeEvidence = freshForgeEvidence(); forestEvidence = { ...freshForestEvidence(), entered: game.area === 'forest' }; artifactEvidence = freshArtifactEvidence(); packEvidence = freshPackEvidence(); packToasts.clear(); clearInput();
  refreshOrders({ animate: false });
  if (playing && !configError && learning.phase !== 'intro' && !introReplay) startGame(game);
  previousStatus = undefined; lastHud = ''; updateUI();
  if (currentView === 'game') canvas.focus({ preventScroll: true });
}
function showView(view) {
  currentView = view;
  if (view !== 'game' && game.status === 'playing') togglePause(game);
  $('#game-view').hidden = view !== 'game'; $('#lesson-view').hidden = view !== 'lesson';
  document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  clearInput(); updateUI();
}
function updateUI() {
  const signature = `${game.player.health}/${game.collected}/${game.score}/${Math.floor(game.time)}/${game.status}`;
  if (signature !== lastHud) {
    lastHud = signature;
    $('#health-fill').style.width = `${game.player.health / game.config.playerHealth * 100}%`;
    $('#health-fill').classList.toggle('low', game.player.health <= game.config.playerHealth * 0.3);
    $('#health-value').innerHTML = `${game.player.health}<span>/${game.config.playerHealth}</span>`;
    $('#crystal-value').innerHTML = `${game.collected} <span>/ ${game.config.crystalsToWin}</span>`;
    $('#score-value').textContent = game.score;
    $('#timer').textContent = `${String(Math.floor(game.time/60)).padStart(2,'0')}:${String(Math.floor(game.time%60)).padStart(2,'0')}`;
    const activePortal = game.collected >= game.config.crystalsToWin;
    $('#objective').innerHTML = activePortal ? `${icon('flag')}Портал открыт! Вернись в лагерь слева` : `${icon('crystal')}Ещё ${game.config.crystalsToWin - game.collected} кристаллов — и к порталу`;
    $('#objective').classList.toggle('portal-ready', activePortal);
  }
  const rewardStatus = $('#reward-status');
  rewardStatus.hidden = !game.reward.used;
  rewardStatus.classList.toggle('shield-active', game.player.shield);
  rewardStatus.textContent = game.player.shield ? '◇ Твой щит · 1 удар' : game.reward.action === 'shield' ? '◇ Щит потерян · ищи кристаллы' : '♡ Лечение применено';
  const forestStatus = $('#forest-status'), inForest = game.area === 'forest', t = game.treant;
  // Подпись карты и фон под холстом меняются вместе с областью: лес тёмный, остров бирюзовый.
  $('.canvas-wrap').classList.toggle('in-forest', inForest);
  // Урок 06: пояс занимает низ экрана по центру, поэтому цель острова уходит наверх, а подсказки — к верху окна.
  $('.canvas-wrap').classList.toggle('has-belt', Boolean(game.pack)); document.body.classList.toggle('belt-hud', Boolean(game.pack));
  const inDungeon = inForest && (game.pack?.camera ?? 0) > 120;
  const mapCoordinate = inDungeon ? 'ПОДЗЕМЕЛЬЕ ДРЕВНЯ' : inForest ? 'ЛЕС · 30 × 20' : 'ОСТРОВ 01 / 30 × 20', mapName = inDungeon ? 'TREANT VAULT' : inForest ? 'DARK FOREST' : 'CRYSTAL ISLAND';
  // Урок 06: предупреждение по файлу рюкзака висит над полем, пока ошибка не исправлена, — ученик увидит его, когда вернётся из редактора.
  const alertText = game.pack ? (game.packWarning || game.pack.warnings[0] || '') : '';
  const packAlert = $('#pack-alert'); packAlert.hidden = !alertText;
  if (packAlert.textContent !== alertText) packAlert.textContent = alertText;
  // Зал плит: вопрос мини-уровня стоит над полем крупным текстом, пока герой в подземелье и испытание не пройдено.
  const drill = game.pack?.drill, inHall = inForest && game.pack && game.pack.camera > 60 && game.player.x < game.pack.grate.x + 30;
  const drillOn = Boolean(drill) && !drill.done && inHall && !game.pack.banner, question = drillOn && game.pack.own ? drillQuestion(game.pack) : null;
  const drillLines = !drillOn ? ['', '', ''] : question ? [`Зал плит${drill.passed ? ' · повтор' : ''} · верно подряд: ${drill.round} из 5`, question.code, question.hint] : ['Зал плит', 'плиты пусты', 'Напиши массив backpack в student/backpack.js'];
  $('#pack-drill').hidden = !drillOn;
  ['head', 'code', 'hint'].forEach((part, i) => { const node = $(`#pack-drill-${part}`); if (node.textContent !== drillLines[i]) node.textContent = drillLines[i]; });
  if ($('.map-coordinate').textContent !== mapCoordinate) { $('.map-coordinate').textContent = mapCoordinate; $('.map-name').textContent = mapName; }
  const forestText = !inForest || !t ? '' : t.defeated ? `★ Древень побеждён · +${TREANT.reward} очков` : `♣ ${t.name} · ${t.health}/${t.maxHealth} · ${PHASE_LABEL[t.phase]} ("${t.phase}") · удары: ${t.hits}`;
  forestStatus.hidden = !forestText;
  if (forestStatus.textContent !== forestText) forestStatus.textContent = forestText;
  // Урок 05: рой героя — подпись из describe(swarm), число светлячков, жало и кора Древня.
  const amuletStatus = $('#amulet-status'), sw = game.swarm;
  const amuletText = !sw || !game.swarmReceived ? '' : `✦ ${sw.label} · ${sw.item.count}/${SWARM_MAX}${sw.lastSting ? ` · жало ${sw.lastSting}` : ''}${t?.bark && inForest ? (t.burning > 0 ? ' · кора горит' : ' · кора цела') : ''}`;
  amuletStatus.hidden = !amuletText;
  if (amuletStatus.textContent !== amuletText) amuletStatus.textContent = amuletText;
  const guardianStatus = $('#guardian-status'), g = game.guardian && !inForest ? game.guardian : null;
  const guardianText = !g ? '' : game.secret?.taken ? `★ Секрет найден · +${game.guardianSettings.guardianReward} очков` : g.defeated ? `★ ${g.name} побеждён · забери секретный кристалл` : `♜ ${g.name} · ${g.health}/${g.maxHealth} · удары: ${g.hits}${g.rage ? ' · ЯРОСТЬ' : ''}`;
  guardianStatus.hidden = !g;
  if (guardianStatus.textContent !== guardianText) guardianStatus.textContent = guardianText;
  const weaponStatus = $('#weapon-status'), forged = Boolean(game.forgeSettings && game.weaponsReceived);
  weaponStatus.hidden = !forged; $('#weapon-control').hidden = !forged;
  if (forged) {
    const w = WEAPONS[game.weapon], pack = game.pack;
    // Урок 06: в руке может быть не оружие — тогда статус показывает слово из рюкзака.
    const weaponText = pack?.own && !heldWeapon(game) ? `в руке: ${pack.hand === undefined ? 'пусто' : `"${pack.hand}"`}` : `${pack?.own ? `[${pack.handSlot}]` : w.slot} · ${w.name} · урон ${game.forgeSettings[w.key]}${game.lightning ? ' · молния' : ''}`;
    if (weaponStatus.textContent !== weaponText) weaponStatus.textContent = weaponText;
  }
  $('#pulse-status').textContent = game.pulseCooldown > 0 ? `Импульс · ${game.pulseCooldown.toFixed(1)} с` : 'Пробел · импульс';
  $('#dash-status').textContent = game.dashCooldown > 0 ? `Рывок · ${game.dashCooldown.toFixed(1)} с` : 'Shift · рывок';
  // Кузнец получил новый файл и ждёт: карточка паузы зовёт вернуться в игру, чтобы увидеть перековку.
  const pending = forgePending(game);
  const statusKey = `${game.status}${pending ? ':pending' : ''}`;
  if (previousStatus === statusKey) return;
  previousStatus = statusKey;
  const statuses = { ready: 'Готов к приключению', playing: 'Экспедиция идёт', paused: 'На паузе', won: 'Остров исследован', lost: 'Попробуем ещё?' };
  $('#game-state').textContent = pending && game.status !== 'playing' ? 'Кузнец ждёт тебя' : statuses[game.status];
  $('#game-state').classList.toggle('is-playing', game.status === 'playing');
  $('#pause-btn').disabled = !['playing', 'paused'].includes(game.status);
  $('#pause-btn').innerHTML = icon(game.status === 'paused' ? 'play' : 'pause');
  $('#pause-btn').setAttribute('aria-label', game.status === 'paused' ? 'Продолжить' : 'Пауза');
  const overlay = $('#game-overlay');
  overlay.hidden = game.status === 'playing';
  const forgeNote = pending ? `<p class="forge-note">${icon('bolt')}Кузнец получил новый файл. Нажми «Продолжить» — увидишь перековку.</p>` : '';
  if (game.status === 'ready') overlay.innerHTML = `<div class="start-card"><div class="island-emblem">${icon('compass')}</div><span class="overlay-eyebrow">НОВАЯ ЭКСПЕДИЦИЯ</span><h2>Остров ждёт тебя</h2><p>Твои правила сохранены в student/.<br>Исследуй мир или загляни в лабораторию.</p>${forgeNote}<button class="primary-button" id="start-btn">Продолжить приключение ${icon('arrow')}</button></div>`;
  if (game.status === 'paused') overlay.innerHTML = `<div class="start-card"><div class="island-emblem">${icon(pending ? 'bolt' : 'pause')}</div><span class="overlay-eyebrow">${pending ? 'КУЗНЕЦ ЖДЁТ' : 'МОЖНО ВЫДОХНУТЬ'}</span><h2>${pending ? 'Новый рецепт у кузнеца' : 'Остров подождёт'}</h2><p>${pending ? 'Нажми «Продолжить» и смотри на кузницу:<br>он перекуёт оружие и проверит заказы.' : 'Загляни в код или вернись в экспедицию.'}</p><button class="primary-button" id="resume-btn">Продолжить ${icon('play')}</button></div>`;
  if (game.status === 'won' || game.status === 'lost') {
    const won = game.status === 'won';
    overlay.innerHTML = `<div class="start-card"><div class="island-emblem ${won ? '' : 'lost'}">${icon(won ? 'flag' : 'heart')}</div><span class="overlay-eyebrow">${won ? 'ЭКСПЕДИЦИЯ ЗАВЕРШЕНА' : 'КАЖДАЯ ПОПЫТКА — ОПЫТ'}</span><h2>${won ? 'Твой остров. Твоя победа.' : 'Приключение не закончено'}</h2><p>${won ? `${game.collected} кристаллов · ${game.score} очков · ${$('#timer').textContent}<br>${esc(expeditionSummary())}` : 'Попробуй отталкивать слизней пробелом.<br>Или настрой здоровье в student/config.js.'}</p><button class="primary-button" id="retry-btn">${won ? 'Ещё одна экспедиция' : 'Попробовать снова'} ${icon('reset')}</button><button class="overlay-secondary" id="overlay-lesson">Заглянуть в первый урок ${icon('arrow')}</button></div>`;
  }
  if (learning.phase === 'intro' || introReplay) {
    overlay.hidden = false;
    overlay.innerHTML = `<div class="start-card intro-card"><div class="island-emblem">${icon('compass')}</div><span class="overlay-eyebrow">BLOCKQUEST · ПЕРВАЯ ЭКСПЕДИЦИЯ</span><h2>Кристальный остров</h2><p>Ты на загадочном острове. Собирай кристаллы,<br>избегай слизней и заряди древний портал.</p><button class="primary-button" id="start-btn">Начать приключение ${icon('arrow')}</button><button class="overlay-secondary" id="skip-intro">Сразу в лабораторию ${icon('code')}</button><span class="overlay-note">WASD — движение · Пробел — импульс</span></div>`;
  }

}

app.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.view) showView(b.dataset.view);
  if (b.dataset.lesson) switchLesson(Number(b.dataset.lesson));
  if (b.dataset.level) { $('.lesson-panel').scrollTop = 0; level = b.dataset.level; saveProgress(); missionSignature = ''; trackLearning(); }
  if (b.dataset.goMission) { level = b.dataset.goMission; openLab(); }
  if (['start-btn', 'resume-btn'].includes(b.id)) {
    if (configError) { toast('Сначала исправь ошибку в файле, указанном над игрой, и сохрани его.'); return; }
    introReplay = false; if (learning.phase === 'intro') { learning.phase = 'play'; saveProgress(); }
    startGame(game); previousStatus = undefined; updatePhase(); updateUI(); canvas.focus({preventScroll:true});
  }
  if (['restart-btn', 'retry-btn'].includes(b.id)) resetGame();
  if (b.id === 'pause-btn' && !configError && !introReplay) { togglePause(game); clearInput(); updateUI(); if (game.status === 'playing') canvas.focus({preventScroll:true}); }
  if (['open-lesson','overlay-lesson'].includes(b.id)) { if (learning.phase !== 'lab') openLab(); showView('lesson'); }
  if (['become-developer','lab-nav','skip-intro'].includes(b.id)) openLab();
  if (b.id === 'lab-close') { learning.phase = 'play'; saveProgress(); updatePhase(); }
  if (b.id === 'next-hint') { lessonLearning().hints[level] = nextHint(lessonLearning().hints[level]); saveProgress(); trackLearning(); $('#next-hint')?.focus(); }
  if (b.id === 'next-mission') { $('.lesson-panel').scrollTop = 0; level = b.dataset.next; saveProgress(); trackLearning(); $(`#tab-${level}`).focus(); }
  if (b.id === 'toggle-experiment') { lessonLearning().experimentOpen = !lessonLearning().experimentOpen; saveProgress(); trackLearning(); $('#toggle-experiment').focus(); }
  if (b.id === 'toggle-extra') { extraOpen = !extraOpen; missionSignature = ''; trackLearning(); $('#toggle-extra').focus(); }
  if (b.id === 'fullscreen-btn') {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await $('.game-card').requestFullscreen(); }
    catch { toast('Браузер не открыл полный экран. Попробуй увеличить окно игры.'); }
    if (game.status === 'playing') canvas.focus({preventScroll:true});
  }
  if (b.id === 'replay-intro') {
    mutedHelp = false; $('#help-dialog').close(); pauseOnLeave(); introReplay = true; previousStatus = undefined; showView('game'); updatePhase(); updateUI();
  }
  if (b.id === 'sound-btn') {
    const enabled = audio.toggle(); b.innerHTML = icon(enabled ? 'sound' : 'mute');
    b.setAttribute('aria-pressed', String(enabled)); b.setAttribute('aria-label', enabled ? 'Выключить звук' : 'Включить звук');
    if (enabled) audio.play('collect');
    if (game.status === 'playing') canvas.focus({preventScroll:true});
  }
  if (b.id === 'copy-path') {
    const path = `student/${lessonMissions()[level].file}`;
    try { await navigator.clipboard.writeText(path); toast(`Путь скопирован: ${path}`); }
    catch { toast(`Открой в VS Code файл ${path}`); }
  }
  if (b.id === 'copy-ai-prompt') {
    try { await navigator.clipboard.writeText(aiPrompt); toast('Запрос скопирован. Вставь его в чат AI в VS Code.'); }
    catch { $('#ai-prompt-preview').closest('details').open = true; toast('Выдели и скопируй запрос из раскрытого блока.'); }
  }
  if (b.id === 'help-btn') {
    if (game.status === 'playing') { togglePause(game); mutedHelp = true; }
    clearInput(); updateUI(); $('#help-dialog').showModal();
  }
  if (b.hasAttribute('data-close-dialog')) $('#help-dialog').close();
});
app.addEventListener('input', e => {
  if (e.target.id === 'hit-prediction') { learning2.prediction = e.target.value.replace(/\D/g, '').slice(0, 6); saveProgress(); return; }
  if (!e.target.matches('[data-ai-note]')) return;
  learning.aiNotes[e.target.dataset.aiNote] = e.target.value.slice(0, 2000); saveProgress();
});
$('#help-dialog').addEventListener('close', () => {
  if (mutedHelp && !configError && !introReplay && game.status === 'paused' && currentView === 'game') startGame(game);
  mutedHelp = false; updateUI();
  if (game.status === 'playing') canvas.focus({preventScroll:true});
});
$('.lesson-panel').addEventListener('focusin', () => {
  if (game.status === 'playing') { togglePause(game); clearInput(); updateUI(); }
});
document.querySelector('.level-tabs').addEventListener('keydown', e => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
  e.preventDefault();
  const levels = Object.keys(missions); const index = levels.indexOf(level);
  level = levels[e.key === 'Home' ? 0 : e.key === 'End' ? 2 : (index + (e.key === 'ArrowRight' ? 1 : 2)) % 3];
  saveProgress(); trackLearning(); $(`#tab-${level}`).focus();
});

const movementCodes = ['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','ShiftLeft','ShiftRight'];
window.addEventListener('keydown', e => {
  if (currentView !== 'game' || learning.phase === 'intro' || introReplay || configError || $('#help-dialog').open || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.closest('input, textarea, select, button, summary')) return;
  if (movementCodes.includes(e.code)) {
    e.preventDefault(); keys.add(e.code);
    if (!e.repeat && ['Space','ShiftLeft','ShiftRight'].includes(e.code)) pendingActions.add(e.code);
  }
  if (e.code === 'Escape' && !e.repeat) { togglePause(game); clearInput(); updateUI(); }
  // Урок 03: клавиши 1, 2, 3 выбирают оружие из кузницы.
  // Урок 06: те же клавиши зовут take(backpack, slot) ученика, а на находке — put(backpack, slot, item). Клавиша 4 — слот за краем пояса.
  if (lessonId >= 3 && !e.repeat && /^Digit[1234]$/.test(e.code)) {
    const number = Number(e.code.at(-1));
    if (game.pack) pressSlot(game, number - 1); else if (number <= 3) selectWeapon(game, WEAPON_ORDER[number - 1]);
    trackLearning(); updateUI();
  }
});
window.addEventListener('keyup', e => keys.delete(e.code));
function pauseOnLeave() { clearInput(); if (game.status === 'playing') { togglePause(game); updateUI(); } }
window.addEventListener('blur', pauseOnLeave);
document.addEventListener('visibilitychange', () => { if (document.hidden) pauseOnLeave(); });
document.addEventListener('fullscreenchange', () => {
  $('#fullscreen-btn').setAttribute('aria-label', document.fullscreenElement ? 'Выйти из полного экрана' : 'Развернуть игру');
});

function step(input, dt) {
  const before = { x: game.player.x, y: game.player.y };
  updateGame(game, input, dt);
  evidence.distance += Math.hypot(game.player.x - before.x, game.player.y - before.y);
  for (const item of game.events.splice(0)) {
    const event = typeof item === 'string' ? item : item.type;
    audio.play(event === 'pulse' && item.weapon ? `pulse-${item.weapon}` : event);
    reportEvidence(event, item);
    if (lessonId >= 3 && game.weaponsReceived && ['guardian-hit', 'monster-hit', 'dummy-hit', 'spider-hit', 'treant-hit'].includes(event)) forgeEvidence.weaponHits++;
    if (event === 'forest-enter') { forestEvidence.entered = true; toast('Ты в лесу. Древень гонится по всему лесу, но в круг фонаря не заходит: там можно отдышаться. Выход — тропа на запад.'); }
    if (event === 'forest-leave') toast('Ты вернулся на остров. Ворота в лес открыты.');
    if (event === 'treant-hit') forestEvidence.treantHits = item.hits;
    if (event === 'treant-phase') {
      forestEvidence.phases.push(item.to);
      toast(`Древень: "${item.from}" → "${item.to}" при здоровье ${item.health}. Твоя функция решила.`);
    }
    if (event === 'treant-defeated') { forestEvidence.defeated = true; toast(`Древень побеждён за ${item.hits} ${hitsWord(item.hits)}! Лес посветлел. Через 20 секунд он вернётся.`); }
    if (event === 'lantern-safe') forestEvidence.lanternSafe = true;
    // Урок 06: палатка, пробные броски, пояс, проход и тайник.
    const once = (key, message) => { if (!packToasts.has(key)) { packToasts.add(key); toast(message); } };
    if (event === 'tent-visit') { packEvidence.tent = true; once(item.bomb ? 'bench-ready' : 'bench-empty', item.bomb ? 'Бомба на верстаке. Пробел у верстака — пробный бросок в камень с мишенью.' : 'Верстак пуст. Напиши объект bomb в student/backpack.js и сохрани: бомба появится на верстаке.'); }
    if (event === 'bomb-throw' && item.test) packEvidence.tests++;
    if (event === 'rock-break') {
      if (item.rock === 'test') { packEvidence.cracked = true; once('cracked', 'Пробный камень раскололся: canBreak ответила true. Через пару секунд он срастётся — можно повторять.'); }
      if (item.rock === 'pile') { packEvidence.rocks = true; toast('Завал взорван! За ним лежит ключ: встань на него и выбери слот клавишей.'); }
      if (item.rock === 'cliff') { packEvidence.cliff = true; toast('Скала взорвана: в южном тупике кристаллы для роя.'); }
    }
    if (event === 'rock-hold') {
      if (item.missing) once('no-canBreak', 'Взрыв был, а камень цел: игра ждёт функцию canBreak(bomb, rock) в student/backpack.js.');
      else if (item.rock === 'cliff' && item.kind === 'bomb') once('cliff-bomb', 'Скала · strength 80 обычной бомбе не по силе: у bomb предел power 50. Её берёт только динамит — задание «Динамит» во вкладке «Для быстрых».');
      else if (item.power !== undefined) once(`hold-${item.rock}-${item.power}`, `Камень выдержал: у бомбы power ${item.power}, у камня strength ${item.strength}. Какое отделение изменить?`);
    }
    if (event === 'pack-take') { if (item.ok) packEvidence.takes++; if (item.missing) once('no-take', 'Пояс показал, что лежит в слоте. Чтобы герой взял предмет в руку, нужна твоя функция take(backpack, slot) в student/backpack.js.'); }
    if (event === 'lianas-hold') once('lianas-hold', 'Лианы режет только топор: он должен лежать в рюкзаке и быть в руке.');
    if (event === 'lianas-cut') { packEvidence.lianas = true; toast('Лианы срезаны: проход открыт. Впереди завал — оружие камень не берёт.'); }
    if (event === 'pack-put') {
      if (item.placed) { packEvidence.puts++; if (item.belt.includes('key')) packEvidence.key = true; if (item.dropped.length) once('dropped', `В слоте уже лежал предмет: "${item.dropped[0]}" выпал рядом. Отойди и вернись, чтобы подобрать его в другой слот.`); }
      if (item.missing) once('no-put', 'Находку нечем положить: напиши put(backpack, slot, item) в student/backpack.js.');
    }
    if (event === 'door-locked') { if (item.missing) once('no-canOpen', 'Дверь тайника ждёт функцию canOpen(hand, door) в student/backpack.js.'); else if (!item.failed) once(`locked-${item.hand}`, `Дверь заперта: canOpen ответила false. В руке ${item.hand === undefined ? 'пусто' : `"${item.hand}"`}, на двери написано need "key".`); }
    if (event === 'door-open') toast('Дверь тайника открыта: canOpen ответила true. Зайди внутрь, к сундуку.');
    if (event === 'vault-open') { packEvidence.vault = true; toast('Сундук Древня открыт! Рядом зелье: встань на него и выбери слот. В руке оно лечит по Пробелу.'); }
    if (event === 'pack-auto') packEvidence.auto = true;
    if (event === 'dungeon-enter') once('dungeon', 'Подземелье Древня. Первый зал — зал плит: прочитай код в карточке, посчитай слоты с нуля и встань на плиту с ответом. Дальше не видно: мгла.');
    if (event === 'drill-done') { learning6.received = true; saveProgress(); toast('Зал плит пройден: ты знаешь номера слотов. Решётка открыта, за ней лианы — нужен топор в руке, а в руку достаёт твоя take.'); }
    // Урок 05: мастерская, рой и кора Древня.
    if (event === 'workshop-enter') { artifactEvidence.workshop = true; if (!item.swarm) toast('Банка на верстаке пуста. Напиши объект swarm в student/artifact.js и сохрани: светлячки появятся в банке.'); }
    if (event === 'swarm-received') { learning5.received = true; saveProgress(); toast(`${item.name} с тобой: ${item.count} светлячков кружат вокруг героя. Кристаллы леса зовут новых, рой жалит Древня, когда он рядом.`); }
    if (event === 'swarm-join') {
      if (item.changed) artifactEvidence.joined++;
      if (item.missing) toast('Кристалл собран, но рой не растёт: напиши onCrystal(swarm) в student/artifact.js.');
      if (item.failed) toast('onCrystal не сработала: подсказка в лаборатории.');
    }
    if (event === 'swarm-full' && !item.byGame) artifactEvidence.full = true;
    if (event === 'swarm-idle' && !artifactEvidence.idleToast) { artifactEvidence.idleToast = true; toast('Рой кружит над Древнем, но не жалит: напиши stingDamage(swarm) в student/artifact.js.'); }
    if (event === 'sting') artifactEvidence.stings++;
    if (event === 'bark-burn') { artifactEvidence.burned = true; toast(`Кора горит: ${item.count} светлячков подожгли Древня. Бей оружием, пока огонь не погас!`); }
    if (event === 'treant-bark' && !artifactEvidence.barkToast) { artifactEvidence.barkToast = true; toast('Древень в коре: оружие её не берёт. Нужен рой светлячков из мастерской — он жалит и поджигает кору.'); }
    if (event === 'swarm-shake' && item.lost > 0) toast(`Древень стряхнул ${item.lost === 1 ? 'светлячка' : 'светлячков'}: осталось ${item.count}.`);
    if (event === 'spider-defeated') toast(`Паук у ворот побеждён за ${item.hits} ${hitsWord(item.hits)}!`);
    if (event === 'gate-key') toast('Ключ от ворот у тебя. Ворота в лес откроются в уроке 04.');
    if (event === 'webbed') toast('Паутина замедляет. Shift — вырваться.');
    if (event === 'weapons-received') {
      learning3.received = true; saveProgress(); refreshOrders({ animate: false });
      toast('Кузнец выдал меч, топор и молот. Клавиши 1, 2, 3 — выбрать оружие, пробел — удар.');
    }
    if (event === 'forged') {
      const s = game.forgeSettings;
      toast(item.ok ? `Перековано: меч ${s.swordDamage} · топор ${s.axeDamage} · молот ${s.hammerDamage}. Смотри на манекен и стойку.` : 'Кузнец закончил, но что-то не сходится: подсказка в лаборатории и над манекеном.');
    }
    if (event === 'dummy-hit') {
      forgeEvidence.dummyHits++;
      const before = orderResults.hits?.status;
      refreshOrders({ animate: false });
      if (before !== 'passed' && orderResults.hits?.status === 'passed') smithCelebrate(game, ORDER_CARDS.hits.item);
      if (item.missing) toast('Манекен молчит: в student/forge.js пока нет функции onHit.');
      else if (item.failed) toast('Функция onHit остановилась с ошибкой: подсказка в лаборатории.');
    }
    if (event === 'collect') {
      evidence.picked = true;
      if (!learning.discovered) { learning.discovered = true; saveProgress(); updatePhase(); }
    }
    if (event === 'shield' || event === 'heal') {
      // Первая проверка остаётся доказательством и после восстановления щита.
      if (item.reward.id === 1) evidence.reward ??= { ...item.reward };
      toast(`Твоё правило сработало! ${game.collected} кристаллов → ${event === 'shield' ? 'щит на один удар' : 'лечение до +40'}.`);
    }
    if (event === 'shield-break' && evidence.reward?.id === item.rewardId) evidence.reward.blocked = true;
    if (event === 'won') evidence.won = true;
    if (event === 'guardian-hit') guardianEvidence.hits = item.hits;
    if (event === 'guardian-defeated') {
      guardianEvidence.defeated = true; guardianEvidence.hits = item.hits;
      toast(`${game.guardian.name} побеждён за ${item.hits} ${hitsWord(item.hits)}! Забери секретный кристалл.`);
    }
    if (event === 'secret') { guardianEvidence.secret = true; guardianEvidence.reward = item.reward; toast(`Секретный кристалл: +${item.reward} очков.`); }
    if (event === 'guardian-rage') { guardianEvidence.rageAt ??= item.health; toast(`Ярость! ${game.guardian.name} злится при здоровье ${item.health}: твоё правило сработало.`); }
    if (event === 'portal') toast('Древний портал заряжен! Вернись в лагерь слева.');
  }
  if (game.phaseWarning !== lastPhaseWarning) { lastPhaseWarning = game.phaseWarning; if (lastPhaseWarning) toast('Древень не понял ответ treantPhase: подсказка в лаборатории.'); }
  if (game.swarmWarning !== lastAmuletWarning) { lastAmuletWarning = game.swarmWarning; if (lastAmuletWarning) toast('Рой не понял функцию: подсказка в лаборатории.'); }
  if (game.packWarning !== lastPackWarning) { lastPackWarning = game.packWarning; if (lastPackWarning) toast(lastPackWarning); }
  trackLearning(); updateUI();
}
// Свидетельства для панели BlockQuest в VS Code: dev-сервер записывает их в .academy/progress.json, и шаг «в игре» закрывается сам.
function reportEvidence(event, item) {
  if (event === 'collect') report('lesson-01', 'collected', 1, 'count');
  if (event === 'shield' || event === 'heal') report('lesson-01', event);
  if (event === 'won') report('lesson-01', 'won');
  if (event === 'guardian-hit') report('lesson-02', 'guardianHits', 1, 'count');
  if (event === 'guardian-defeated') report('lesson-02', 'guardianDefeated');
  if (event === 'secret') report('lesson-02', 'secret');
  if (event === 'guardian-rage') report('lesson-02', 'rage');
  if (event === 'weapons-received') report('lesson-03', 'received');
  if (game.weaponsReceived && ['guardian-hit', 'monster-hit', 'dummy-hit', 'spider-hit', 'treant-hit'].includes(event)) report('lesson-03', 'weaponHits', 1, 'count');
  if (event === 'dummy-hit') report('lesson-03', 'dummyHits', 1, 'count');
  if (event === 'spider-defeated') report('lesson-03', 'spider');
  if (event === 'forest-enter') report('lesson-04', 'entered');
  if (event === 'treant-hit') report('lesson-04', 'treantHits', 1, 'count');
  if (event === 'treant-phase') report('lesson-04', `phaseSeen.${item.to}`);
  if (event === 'lantern-safe') report('lesson-04', 'lanternSafe');
  if (event === 'treant-defeated') { report('lesson-04', 'treantDefeated'); if (lessonId === 5 && game.swarmReceived) report('lesson-05', 'treantDefeated'); }
  if (event === 'workshop-enter') report('lesson-05', 'workshop');
  if (event === 'swarm-join' && item.changed) report('lesson-05', 'joined', 1, 'count');
  if (event === 'sting') report('lesson-05', 'stings', 1, 'count');
  if (event === 'bark-burn') report('lesson-05', 'burned');
  if (event === 'swarm-full' && !item.byGame) report('lesson-05', 'full');
  if (event === 'tent-visit') report('lesson-06', 'tent');
  if (event === 'bomb-throw' && item.test) report('lesson-06', 'tests', 1, 'count');
  if (event === 'rock-break') report('lesson-06', item.rock === 'test' ? 'cracked' : item.rock === 'pile' ? 'rocks' : 'cliff');
  if (event === 'pack-loaded' && item.packed) report('lesson-06', 'packed');
  if (event === 'pack-hand' && item.ok) report('lesson-06', 'hand');
  if (event === 'pack-take' && item.ok) report('lesson-06', 'takes', 1, 'count');
  if (event === 'lianas-cut') report('lesson-06', 'lianas');
  if (event === 'pack-put' && item.placed) { report('lesson-06', 'puts', 1, 'count'); if (item.belt.includes('key')) report('lesson-06', 'key'); }
  if (event === 'vault-open') report('lesson-06', 'vault');
  if (event === 'pack-auto') report('lesson-06', 'auto');
  if (event === 'drill-done') report('lesson-06', 'drill');
}
let lastTime = 0;
function frame(now) {
  const dt = lastTime ? (now - lastTime) / 1000 : 0; lastTime = now;
  step({
    left: keys.has('KeyA') || keys.has('ArrowLeft'), right: keys.has('KeyD') || keys.has('ArrowRight'),
    up: keys.has('KeyW') || keys.has('ArrowUp'), down: keys.has('KeyS') || keys.has('ArrowDown'),
    pulse: keys.has('Space') || pendingActions.has('Space'), dash: keys.has('ShiftLeft') || keys.has('ShiftRight') || pendingActions.has('ShiftLeft') || pendingActions.has('ShiftRight'),
  }, dt);
  pendingActions.clear(); render(game, now / 1000); requestAnimationFrame(frame);
}
refreshOrders({ animate: false });
updatePhase(); trackLearning(); updateUI(); requestAnimationFrame(frame);
document.documentElement.dataset.gameReady = 'true';
window.dispatchEvent(new Event('blockquest:config-applied'));
window.addEventListener('blockquest:config-error', event => { syntaxErrors.add(event.detail?.file || 'unknown'); configError = true; pauseOnLeave(); missionSignature = ''; trackLearning(); });
checkLessonTypes();
const literal = value => typeof value === 'string' ? `"${value}"` : String(value);
// Урок 02 про типы данных: неверный тип ломает игру, пока ученик не исправит строку.
// Возвращает файлы с ошибками типов; их значения в игру не попадают.
function checkLessonTypes() {
  const checks = lessonId >= 2 ? [
    { file: 'student/guardian.js', errors: validateGuardian(guardianCandidate).errors, source: guardianSource, defaults: GUARDIAN_DEFAULTS },
    { file: 'student/monsters.js', errors: validateMonsters(monstersCandidate).errors, source: monstersSource, defaults: MONSTER_DEFAULTS },
    ...(lessonId >= 3 ? [{ file: 'student/forge.js', errors: validateForge(forgeCandidate).errors, source: forgeSource, defaults: FORGE_DEFAULTS }] : []),
    ...(lessonId >= 4 ? [{ file: 'student/forest.js', errors: validateForest(forestCandidate).errors, source: forestSource, defaults: FOREST_DEFAULTS }] : []),
    ...(lessonId >= 6 ? [{ file: BACKPACK_FILE, errors: validateBackpack(packCandidate).errors, source: packSource, defaults: {}, lineOf: findPackLine, example: packExample }] : []),
    ...(lessonId >= 5 ? [{ file: 'student/artifact.js', errors: validateArtifact(artifactCandidate).errors, source: artifactSource, defaults: SWARM_DEFAULTS, lineOf: findSlotLine, example: key => key === 'swarm' ? 'export const swarm = { name: "Светлячки", color: "gold", count: 2, power: 2 };' : `${key}: ${literal(SWARM_DEFAULTS[key])},` }] : []),
  ].filter(check => check.errors.length) : [];
  for (const file of [...typeErrorFiles]) if (!checks.some(check => check.file === file)) { typeErrorFiles.delete(file); clearFileError(file); }
  checks.forEach(({ file, errors, source, defaults, lineOf, example }, i) => {
    typeErrorFiles.add(file);
    const key = errors[0].key;
    if (i === 0) showTypeError(file, errors, (lineOf ?? findLine)(source, key), example ? example(key) : `export const ${key} = ${literal(defaults[key])};`);
    else window.dispatchEvent(new CustomEvent('blockquest:config-error', { detail: { file } }));
  });
  return new Set(checks.map(check => check.file));
}
// Vite сообщает о неудачном обновлении только пустым модулем; повторный импорт показывает саму ошибку.
async function reportRuntimeError(file) {
  try { await import(/* @vite-ignore */ `/${file}?t=${Date.now()}`); }
  catch (error) { showRuntimeError(file, error); }
}
function clearFileError(file) {
  syntaxErrors.delete(file); syntaxErrors.delete('unknown'); configError = syntaxErrors.size > 0;
  if (!configError) window.dispatchEvent(new Event('blockquest:config-applied'));
}

// Отметку сброса игра проверяет при загрузке, при возврате в окно и по сигналу dev-сервера.
void applyResets();
window.addEventListener('focus', () => void applyResets());
if (import.meta.hot) {
  import.meta.hot.on('academy:reset', () => void applyResets(true));
  import.meta.hot.accept('../../../student/config.js', (next) => {
    if (!next) { reportRuntimeError('student/config.js'); return; }
    const wasError = configError; clearFileError('student/config.js');
    const before = { ...game.config };
    const changes = applyConfig(game, next);
    if (changes.length) {
      evidence = freshEvidence();
      if (['won','lost'].includes(game.status)) { game = newGame(next, game); guardianEvidence = freshGuardianEvidence(); forgeEvidence = freshForgeEvidence(); refreshOrders({ animate: false }); }
      const labels = { playerSpeed: 'Скорость героя', playerHealth: 'Здоровье (полный запас)', monsterSpeed: 'Скорость врагов', crystalPoints: 'Очки за кристалл', crystalsToWin: 'Цель портала' };
      toast(changes.map(key=>`${labels[key]}: ${before[key]} → ${game.config[key]}`).join(' · '));
    } else if (wasError) toast('Ошибка исправлена. Можно продолжить игру.');
    if (game.warnings.length) toast('Проверь настройки: подсказка в лаборатории.');
    clearInput(); previousStatus = undefined; lastHud = ''; missionSignature = ''; renderConfig(); trackLearning(); updateUI();
    if (!configError) window.dispatchEvent(new Event('blockquest:config-applied'));
  });
  import.meta.hot.accept('../../../student/rules.js', next => {
    if (!next) { reportRuntimeError('student/rules.js'); return; }
    currentRule = next.crystalRule; applyRule(game, currentRule); evidence = freshEvidence();
    clearFileError('student/rules.js');
    pauseOnLeave();
    toast('Правило загружено. Нажми ↻ и проверь способность с начала.');
    missionSignature = ''; trackLearning(); renderConfig(); updateUI();
  });
  import.meta.hot.accept('../../../student/rules.js?raw', source => {
    if (source) ruleSource = source.default;
    missionSignature = ''; trackLearning(); renderConfig(); updateUI();
  });
  import.meta.hot.accept('../../../student/guardian.js', next => {
    if (!next) { reportRuntimeError('student/guardian.js'); return; }
    guardianCandidate = next; typeErrorFiles.delete('student/guardian.js'); clearFileError('student/guardian.js');
    if (!checkLessonTypes().has('student/guardian.js')) {
      guardianModule = next;
      if (lessonId >= 2) {
        setGuardian(game, next); guardianEvidence = freshGuardianEvidence();
        const s = game.guardianSettings;
        toast(game.guardianWarnings.length ? 'Проверь student/guardian.js: подсказка в лаборатории.' : `Хранитель возродился: ${s.guardianName} · здоровье ${s.guardianHealth}${lessonId === 3 ? '' : ` · урон импульса ${s.pulseDamage}`}`);
      } else toast('Хранитель сохранён. Открой «Урок 02» в лаборатории, чтобы встретить его.');
    }
    clearInput(); missionSignature = ''; renderConfig(); trackLearning(); updateUI();
  });
  import.meta.hot.accept('../../../student/guardian.js?raw', source => {
    if (source) guardianSource = source.default;
    if (typeErrorFiles.has('student/guardian.js')) checkLessonTypes();
    missionSignature = ''; trackLearning(); renderConfig();
  });
  import.meta.hot.accept('../../../student/monsters.js', next => {
    if (!next) { reportRuntimeError('student/monsters.js'); return; }
    monstersCandidate = next; typeErrorFiles.delete('student/monsters.js'); clearFileError('student/monsters.js');
    if (!checkLessonTypes().has('student/monsters.js')) {
      monstersModule = next;
      if (lessonId >= 2) {
        setMonsters(game, next);
        toast(game.monsterWarnings.length ? 'Проверь student/monsters.js: подсказка в лаборатории.' : `Слизни и жуки: здоровье ${game.monsterSettings.monsterHealth}`);
      } else toast('Слизни сохранены. Их здоровье работает в «Уроке 02».');
    }
    clearInput(); missionSignature = ''; renderConfig(); trackLearning(); updateUI();
  });
  import.meta.hot.accept('../../../student/monsters.js?raw', source => {
    if (source) monstersSource = source.default;
    if (typeErrorFiles.has('student/monsters.js')) checkLessonTypes();
  });
  // Урок 03: сохранение кузницы перековывает оружие, и кузнец проверяет заказы на манекене.
  import.meta.hot.accept('../../../student/forge.js', next => {
    if (!next) { reportRuntimeError('student/forge.js'); return; }
    forgeCandidate = next; typeErrorFiles.delete('student/forge.js'); clearFileError('student/forge.js');
    if (!checkLessonTypes().has('student/forge.js')) {
      forgeModule = next;
      if (lessonId >= 3) {
        setForge(game, next); forgeEvidence = freshForgeEvidence(); refreshOrders();
        toast(game.forgeWarnings.length ? 'Проверь student/forge.js: подсказка в лаборатории.' : game.status === 'playing' ? 'Кузнец взялся за молот: перековывает оружие и проверяет заказы.' : 'Кузнец получил файл. Нажми «Продолжить» — он перекуёт оружие и проверит заказы.');
      } else toast('Кузница сохранена. Открой «Урок 03» в лаборатории, чтобы дойти до кузнеца.');
    }
    clearInput(); missionSignature = ''; renderConfig(); trackLearning(); updateUI();
  });
  import.meta.hot.accept('../../../student/forge.js?raw', source => {
    if (source) forgeSource = source.default;
    if (typeErrorFiles.has('student/forge.js')) checkLessonTypes();
    refreshOrders({ animate: false });
    missionSignature = ''; trackLearning(); renderConfig();
  });
  // Урок 04: сохранение леса перезажигает фонари, Древень заново спрашивает фазу, таблица фаз пересчитывается.
  import.meta.hot.accept('../../../student/forest.js', next => {
    if (!next) { reportRuntimeError('student/forest.js'); return; }
    forestCandidate = next; typeErrorFiles.delete('student/forest.js'); clearFileError('student/forest.js');
    if (!checkLessonTypes().has('student/forest.js')) {
      forestModule = next; forestResults = evaluateForest(forestModule, forestSource);
      if (lessonId >= 4) {
        setForest(game, next); forestEvidence = { ...freshForestEvidence(), entered: game.area === 'forest' };
        const s = game.forestSettings, phase = forestResults.phase;
        toast(game.forestWarnings.length ? 'Проверь student/forest.js: подсказка в лаборатории.' : phase.status === 'passed' ? `Фонари ${s.lanternSmall} · ${s.lanternMedium} · ${s.lanternBig}. Фазы сходятся: ударь Древня и смотри.` : phase.status === 'missing' ? `Фонари ${s.lanternSmall} · ${s.lanternMedium} · ${s.lanternBig}. Древень ждёт функцию treantPhase.` : `Фонари перезажжены. Таблица фаз: ${phase.message}`);
      } else toast('Лес сохранён. Открой «Урок 04» в лаборатории, чтобы войти в него.');
    }
    clearInput(); missionSignature = ''; renderConfig(); trackLearning(); updateUI();
  });
  import.meta.hot.accept('../../../student/forest.js?raw', source => {
    if (source) forestSource = source.default;
    if (typeErrorFiles.has('student/forest.js')) checkLessonTypes();
    forestResults = evaluateForest(forestModule, forestSource);
    missionSignature = ''; trackLearning(); renderConfig();
  });
  // Урок 05: сохранение мастерской пересобирает рой по объекту ученика; карточки пересчитываются.
  import.meta.hot.accept('../../../student/artifact.js', next => {
    if (!next) { reportRuntimeError('student/artifact.js'); return; }
    artifactCandidate = next; typeErrorFiles.delete('student/artifact.js'); clearFileError('student/artifact.js');
    if (!checkLessonTypes().has('student/artifact.js')) {
      artifactModule = next; artifactResults = evaluateArtifact(artifactModule, artifactSource);
      if (lessonId >= 5) {
        const received = game.swarmReceived || lessonId >= 6;
        setArtifact(game, next); game.swarmReceived = received && Boolean(game.swarm);
        if (lessonId >= 6) setBackpack(game, packModule);
        const r = artifactResults;
        toast(game.artifactWarnings.length ? 'Проверь student/artifact.js: подсказка в лаборатории.' : r.object.status === 'missing' ? 'Файл сохранён. Игра ждёт объект swarm: банка в мастерской пока пуста.' : r.object.status !== 'passed' ? `Рой: ${r.object.message}` : game.swarmReceived ? `Рой пересобран: «${game.swarm.label}», светлячков ${game.swarm.item.count}.` : `${game.swarm.item.name} ждут в банке на верстаке мастерской. Зайди за ними.`);
      } else toast('Мастерская сохранена. Открой «Урок 05» в лаборатории, чтобы зайти в неё.');
    }
    clearInput(); missionSignature = ''; renderConfig(); trackLearning(); updateUI();
  });
  import.meta.hot.accept('../../../student/artifact.js?raw', source => {
    if (source) artifactSource = source.default;
    if (typeErrorFiles.has('student/artifact.js')) checkLessonTypes();
    artifactResults = evaluateArtifact(artifactModule, artifactSource);
    missionSignature = ''; trackLearning(); renderConfig();
  });
  // Урок 06: сохранение рюкзака пересобирает бомбу и пояс; карточки пересчитываются.
  import.meta.hot.accept('../../../student/backpack.js', next => {
    if (!next) { reportRuntimeError(BACKPACK_FILE); return; }
    packCandidate = next; typeErrorFiles.delete(BACKPACK_FILE); clearFileError(BACKPACK_FILE);
    if (!checkLessonTypes().has(BACKPACK_FILE)) {
      packModule = next; packResults = evaluateBackpack(packModule, packSource);
      if (lessonId >= 6) {
        setBackpack(game, next);
        const pack = game.pack, shown = pack.belt.map(item => item === undefined ? 'пусто' : `"${item}"`).join(', ');
        toast(pack.warnings.length ? pack.warnings[0] : packResults.bomb.status === 'missing' && !pack.own ? 'Файл сохранён. Игра ждёт объект bomb: верстак в палатке пока пуст.' : !pack.own ? `Бомба «${pack.bomb.name}» на верстаке: power ${pack.bomb.power}, fuse ${pack.bomb.fuse}. Испытай её у палатки.` : `Рюкзак: ${shown}. ${pack.note}`);
      } else toast('Рюкзак сохранён. Открой «Урок 06» в лаборатории.');
    }
    clearInput(); missionSignature = ''; renderConfig(); trackLearning(); updateUI();
  });
  import.meta.hot.accept('../../../student/backpack.js?raw', source => {
    if (source) packSource = source.default;
    if (typeErrorFiles.has(BACKPACK_FILE)) checkLessonTypes();
    packResults = evaluateBackpack(packModule, packSource);
    missionSignature = ''; trackLearning(); renderConfig();
  });
}

// Доступно только при явном ?test=1 в dev-сервере. В production API отсутствует.
if (import.meta.env.DEV && new URLSearchParams(location.search).has('test')) {
  window.__blockquest = {
    get game() { return game; },
    reset: resetGame,
    step,
    get learning() { return learning; },
    get learning2() { return learning2; },
    get learning3() { return learning3; },
    get guardianEvidence() { return guardianEvidence; },
    get forgeEvidence() { return forgeEvidence; },
    get orderResults() { return orderResults; },
    get learning4() { return learning4; },
    get forestEvidence() { return forestEvidence; },
    get forestResults() { return forestResults; },
    get learning5() { return learning5; },
    get artifactEvidence() { return artifactEvidence; },
    get artifactResults() { return artifactResults; },
    get learning6() { return learning6; },
    get packEvidence() { return packEvidence; },
    get packResults() { return packResults; },
    switchLesson,
  };
}
