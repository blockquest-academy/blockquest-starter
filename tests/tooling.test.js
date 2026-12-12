import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm, access, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { resetLesson } from '../scripts/reset-lesson.js';
import { createStudentCopy } from '../scripts/create-student-copy.js';

test('сброс требует подтверждения и сохраняет точную копию старой работы', async t => {
  const root=await mkdtemp(resolve(tmpdir(),'blockquest-reset-'));t.after(()=>rm(root,{recursive:true,force:true}));
  await mkdir(resolve(root,'student'));await mkdir(resolve(root,'scripts/templates'),{recursive:true});
  await writeFile(resolve(root,'student/config.js'),'broken syntax or a student idea');
  await writeFile(resolve(root,'scripts/templates/config.js'),'export const playerSpeed = 3;');
  await assert.rejects(resetLesson(root),/подтверждения/);
  assert.equal(await readFile(resolve(root,'student/config.js'),'utf8'),'broken syntax or a student idea');
  await writeFile(resolve(root,'student/rules.js'),'my rule');
  await writeFile(resolve(root,'scripts/templates/rules.js'),'empty rule');
  const backup=await resetLesson(root,{confirmed:true});
  assert.equal(await readFile(resolve(backup,'config.js'),'utf8'),'broken syntax or a student idea');
  assert.equal(await readFile(resolve(root,'student/config.js'),'utf8'),'export const playerSpeed = 3;');
  assert.equal(await readFile(resolve(backup,'rules.js'),'utf8'),'my rule');
  assert.equal(await readFile(resolve(root,'student/rules.js'),'utf8'),'empty rule');
  await writeFile(resolve(root,'student/config.js'),'keep this experiment');
  await writeFile(resolve(root,'student/rules.js'),'second rule');
  const ruleBackup=await resetLesson(root,{confirmed:true,exercise:'rules'});
  assert.equal(await readFile(resolve(root,'student/config.js'),'utf8'),'keep this experiment');
  assert.equal(await readFile(resolve(ruleBackup,'rules.js'),'utf8'),'second rule');
  await assert.rejects(resetLesson(root,{confirmed:true,exercise:'bad'}),/Задание/);
});
test('ученическая копия самостоятельна, без решений; существующая не затирается', async t => {
  const root=await mkdtemp(resolve(tmpdir(),'blockquest-copy-'));t.after(()=>rm(root,{recursive:true,force:true}));
  for(const dir of ['public','student','games','curriculum/season-1/lesson-01','scripts/templates','tests','teacher/solutions','teacher/lessons','teacher/lesson-guides']) await mkdir(resolve(root,dir),{recursive:true});
  for(const f of ['package.json','package-lock.json','.gitignore','index.html','vite.config.js']) await writeFile(resolve(root,f),'test');
  await writeFile(resolve(root,'package.json'),JSON.stringify({name:'fixture',version:'0.2.0',type:'module',scripts:{dev:'vite'}}));
  await writeFile(resolve(root,'AGENTS.md'),'mentor instructions');
  await writeFile(resolve(root,'teacher/lessons/lesson-01.md'),'lesson 01: numbers and one if');
  await writeFile(resolve(root,'teacher/lesson-guides/lesson-01.md'),'teacher guide');
  await writeFile(resolve(root,'scripts/templates/config.js'),'baseline');await writeFile(resolve(root,'student/config.js'),'teacher demo');
  await writeFile(resolve(root,'teacher/solutions/private.js'),'solution');await writeFile(resolve(root,'curriculum/season-1/lesson-01/student-start.md'),'student instructions');
  await writeFile(resolve(root,'scripts/templates/rules.js'),'empty rule');
  await writeFile(resolve(root,'student/rules.js'),'teacher solution');
  const destination=await createStudentCopy(root,'student-a');
  assert.equal(await readFile(resolve(destination,'student/config.js'),'utf8'),'baseline');
  assert.deepEqual(await readdir(resolve(destination,'student')),['config.js','rules.js']);
  assert.equal(await readFile(resolve(destination,'student/rules.js'),'utf8'),'empty rule');
  assert.equal(await readFile(resolve(destination,'README.md'),'utf8'),'student instructions');
  assert.equal(await readFile(resolve(destination,'AGENTS.md'),'utf8'),'mentor instructions');
  assert.equal(await readFile(resolve(destination,'teacher/lessons/lesson-01.md'),'utf8'),'lesson 01: numbers and one if');
  assert.deepEqual(await readdir(resolve(destination,'teacher')),['lessons']);
  await assert.rejects(access(resolve(destination,'teacher/solutions')));
  await assert.rejects(access(resolve(destination,'teacher/lesson-guides')));
  await writeFile(resolve(destination,'student/config.js'),'my work');
  await assert.rejects(createStudentCopy(root,'student-a'),/уже существует/);
  assert.equal(await readFile(resolve(destination,'student/config.js'),'utf8'),'my work');
  await assert.rejects(createStudentCopy(root,'../oops'),/Имя/);
});

test('пустые или отсутствующие инструкции не создают копию без правил наставника', async t => {
  const root=await mkdtemp(resolve(tmpdir(),'blockquest-instructions-'));t.after(()=>rm(root,{recursive:true,force:true}));
  await writeFile(resolve(root,'AGENTS.md'),'\n');
  await assert.rejects(createStudentCopy(root,'student-a'),/Заполните инструкции AI/);
  await assert.rejects(access(resolve(root,'workspaces')));
  await rm(resolve(root,'AGENTS.md'));
  await assert.rejects(createStudentCopy(root,'student-a'),{code:'ENOENT'});
});

test('отсутствующий шаблон не оставляет частично сброшенное задание', async t => {
  const root=await mkdtemp(resolve(tmpdir(),'blockquest-incomplete-'));t.after(()=>rm(root,{recursive:true,force:true}));
  await mkdir(resolve(root,'student'));await mkdir(resolve(root,'scripts/templates'),{recursive:true});
  await writeFile(resolve(root,'student/config.js'),'my numbers');await writeFile(resolve(root,'student/rules.js'),'my rule');
  await writeFile(resolve(root,'scripts/templates/config.js'),'defaults');
  await assert.rejects(resetLesson(root,{confirmed:true}),{code:'ENOENT'});
  assert.equal(await readFile(resolve(root,'student/config.js'),'utf8'),'my numbers');
  assert.equal(await readFile(resolve(root,'student/rules.js'),'utf8'),'my rule');
});

// Мост игра ↔ расширение: свидетельства из игры попадают в .academy/progress.json, статус знает про расширение.
import { applyEvidence, parseEvidence, readStatus, normalizeProgress } from '../scripts/lib/academy-bridge.js';
test('свидетельства игры пишутся в раздел game, числа считаются, вложенные ключи создаются, чужие разделы целы', async t => {
  const root=await mkdtemp(resolve(tmpdir(),'blockquest-bridge-'));t.after(()=>rm(root,{recursive:true,force:true}));
  await mkdir(resolve(root,'.academy'));
  await writeFile(resolve(root,'.academy/progress.json'),JSON.stringify({schema:1,lessons:{'season-1/lesson-04':{steps:{'glow-recipe':{done:true}},hints:{}}},game:{}}));
  assert.deepEqual(await applyEvidence(root,{lesson:'lesson-04',key:'entered',value:true}),{lesson:'lesson-04',key:'entered',value:true});
  await applyEvidence(root,{lesson:'lesson-05',key:'charged',value:1,mode:'count'});
  await applyEvidence(root,{lesson:'lesson-05',key:'charged',value:1,mode:'count'});
  await applyEvidence(root,{lesson:'lesson-04',key:'phaseSeen.giant',value:true});
  await applyEvidence(root,{lesson:'lesson-03',key:'weaponHits',value:7});
  await applyEvidence(root,{lesson:'lesson-03',key:'weaponHits',value:3});
  const saved=JSON.parse(await readFile(resolve(root,'.academy/progress.json'),'utf8'));
  assert.equal(saved.lessons['season-1/lesson-04'].steps['glow-recipe'].done,true,'шаги расширения не тронуты');
  assert.equal(saved.game['lesson-04'].entered,true);assert.equal(saved.game['lesson-05'].charged,2);
  assert.equal(saved.game['lesson-04'].phaseSeen.giant,true);assert.equal(saved.game['lesson-03'].weaponHits,7,'без count берётся максимум');
  assert.ok(saved.game['lesson-05'].updatedAt);
  for(const bad of [null,{lesson:'x',key:'a',value:true},{lesson:'lesson-04',key:'../x',value:true},{lesson:'lesson-04',key:'a',value:{}},{lesson:'lesson-04',key:'a',value:true,mode:'zzz'}]) assert.throws(()=>parseEvidence(bad));
  const fresh=await mkdtemp(resolve(tmpdir(),'blockquest-bridge-fresh-'));t.after(()=>rm(fresh,{recursive:true,force:true}));
  await applyEvidence(fresh,{lesson:'lesson-05',key:'workshop',value:true});
  assert.equal(JSON.parse(await readFile(resolve(fresh,'.academy/progress.json'),'utf8')).game['lesson-05'].workshop,true,'файл создаётся, если его нет');
  assert.deepEqual(normalizeProgress('bad'),{schema:1,lessons:{},game:{}});
  // Игра присылает несколько свидетельств за один кадр: ни одно не теряется.
  const burst=await mkdtemp(resolve(tmpdir(),'blockquest-bridge-burst-'));t.after(()=>rm(burst,{recursive:true,force:true}));
  await Promise.all([
    applyEvidence(burst,{lesson:'lesson-05',key:'workshop',value:true}),
    applyEvidence(burst,{lesson:'lesson-05',key:'charged',value:1,mode:'count'}),
    applyEvidence(burst,{lesson:'lesson-05',key:'charged',value:1,mode:'count'}),
    applyEvidence(burst,{lesson:'lesson-04',key:'entered',value:true}),
    applyEvidence(burst,{lesson:'lesson-03',key:'weaponHits',value:1,mode:'count'}),
  ]);
  const all=JSON.parse(await readFile(resolve(burst,'.academy/progress.json'),'utf8')).game;
  assert.deepEqual([all['lesson-05'].workshop,all['lesson-05'].charged,all['lesson-04'].entered,all['lesson-03'].weaponHits],[true,2,true,1]);
});
test('статус для игры: версия, урок и свежесть сессии расширения', async t => {
  const root=await mkdtemp(resolve(tmpdir(),'blockquest-status-'));t.after(()=>rm(root,{recursive:true,force:true}));
  await mkdir(resolve(root,'.academy'));await mkdir(resolve(root,'teacher/lessons'),{recursive:true});
  await writeFile(resolve(root,'academy.config.json'),JSON.stringify({schema:1,version:'0.6.0',repository:'a/b'}));
  await writeFile(resolve(root,'teacher/lessons/current.md'),'Сейчас изучаем [урок 05 — Мастерская](lesson-05.md).');
  const now=Date.parse('2026-11-14T10:00:00Z');
  assert.deepEqual(await readStatus(root,now),{version:'0.6.0',lesson:5,extension:'absent',extensionVersion:null,extensionLesson:null,step:null,resets:{}});
  await writeFile(resolve(root,'.academy/session.json'),JSON.stringify({schema:1,at:'2026-11-14T09:59:30Z',extension:'0.1.2',lesson:'season-1/lesson-05',step:'amulet-object'}));
  await utimes(resolve(root,'.academy/session.json'),new Date(now-30*1000),new Date(now-30*1000)); // время файла — как у сердцебиения, а не сегодняшнее
  const live=await readStatus(root,now);
  assert.equal(live.extension,'connected');assert.equal(live.extensionVersion,'0.1.2');assert.equal(live.step,'amulet-object');
  const stale=await readStatus(root,now+10*60*1000);
  assert.equal(stale.extension,'absent',''+'старое сердцебиение — расширение закрыто');
});
// Сброс прогресса урока преподавателем: галочки и свидетельства этого урока уходят, остальное цело, игра получает отметку.
import { resetProgress, readResets } from '../scripts/lib/academy-bridge.js';
import { resetLessonProgress, parseLesson, lessonExercise } from '../scripts/lib/reset-progress.js';
test('сброс прогресса урока: шаги и свидетельства урока стёрты, другие уроки целы, отметка сброса в статусе', async t => {
  const root=await mkdtemp(resolve(tmpdir(),'blockquest-reset-progress-'));t.after(()=>rm(root,{recursive:true,force:true}));
  await mkdir(resolve(root,'.academy'));await mkdir(resolve(root,'teacher/lessons'),{recursive:true});await mkdir(resolve(root,'student'));
  await mkdir(resolve(root,'scripts/templates'),{recursive:true});await mkdir(resolve(root,'curriculum/season-1/lesson-06'),{recursive:true});
  await writeFile(resolve(root,'academy.config.json'),JSON.stringify({schema:1,version:'0.7.0',repository:'a/b'}));
  await writeFile(resolve(root,'teacher/lessons/current.md'),'Сейчас изучаем [урок 06 — Рюкзак](lesson-06.md).');
  await writeFile(resolve(root,'curriculum/season-1/lesson-06/lesson.json'),JSON.stringify({id:'season-1/lesson-06',number:6,file:'student/backpack.js'}));
  await writeFile(resolve(root,'scripts/templates/backpack.js'),'// заготовка\n');
  await writeFile(resolve(root,'student/backpack.js'),'export const backpack = ["sword", "axe", "bomb"];\n');
  const before={schema:1,lessons:{
    'season-1/lesson-05':{steps:{'swarm-object':{done:true,at:'2026-12-05T10:00:00.000Z',via:'check'}},hints:{'swarm-object':1}},
    'season-1/lesson-06':{steps:{'enter-tent':{done:true,via:'game'},'bomb-object':{done:true,via:'check'},'explain-finish':{done:false}},hints:{'bomb-object':2}},
  },game:{'lesson-05':{workshop:true,updatedAt:'x'},'lesson-06':{tent:true,drill:true,tests:4,updatedAt:'y'}}};
  const write=()=>writeFile(resolve(root,'.academy/progress.json'),JSON.stringify(before));
  const read=async()=>JSON.parse(await readFile(resolve(root,'.academy/progress.json'),'utf8'));
  await write();
  assert.throws(()=>resetProgress(root,'урок 6'),/lesson-06/);
  await assert.rejects(resetLessonProgress(root,{lesson:6}),/подтверждения/);
  assert.deepEqual([parseLesson('06'),parseLesson(6),parseLesson('lesson-06'),parseLesson('12')],[6,6,6,12]);assert.throws(()=>parseLesson('шесть'),/не понял/);
  // только прогресс: код ученика остаётся
  const now=new Date('2026-12-12T12:00:00.000Z');
  const result=await resetLessonProgress(root,{lesson:'06',confirmed:true,now});
  assert.deepEqual(result,{lesson:'lesson-06',at:'2026-12-12T12:00:00.000Z',steps:2,evidence:3,number:6,exercise:null,backup:null});
  const after=await read();
  assert.deepEqual(Object.keys(after.lessons),['season-1/lesson-05']);assert.deepEqual(after.lessons['season-1/lesson-05'],before.lessons['season-1/lesson-05']);
  assert.deepEqual(after.game,{'lesson-05':before.game['lesson-05']});
  assert.match(await readFile(resolve(root,'student/backpack.js'),'utf8'),/sword/,'код ученика не тронут');
  assert.deepEqual(await readResets(root),{'lesson-06':'2026-12-12T12:00:00.000Z'});
  assert.deepEqual((await readStatus(root)).resets,{'lesson-06':'2026-12-12T12:00:00.000Z'});
  // свидетельство после сброса начинает счёт заново
  await applyEvidence(root,{lesson:'lesson-06',key:'tests',value:1,mode:'count'});
  assert.equal((await read()).game['lesson-06'].tests,1);
  // без --lesson берётся текущий урок; с code возвращается заготовка, работа уходит в backups/
  await write();
  const full=await resetLessonProgress(root,{code:true,confirmed:true,now:new Date('2026-12-12T12:05:00.000Z')});
  assert.equal(full.number,6);assert.equal(full.exercise,'backpack');assert.equal(full.at,'2026-12-12T12:05:00.000Z');
  assert.equal(await readFile(resolve(root,'student/backpack.js'),'utf8'),'// заготовка\n');
  assert.match(await readFile(resolve(full.backup,'backpack.js'),'utf8'),/sword/,'прежняя работа сохранена');
  assert.equal((await read()).lessons['season-1/lesson-06'],undefined);
  // урок без lesson.json: прогресс сбрасывается, а код — отдельной командой; прогресс при отказе не тронут
  assert.equal(await lessonExercise(root,2),null);
  await write();
  await assert.rejects(resetLessonProgress(root,{lesson:2,code:true,confirmed:true}),/нет lesson\.json/);
  assert.deepEqual(await read(),before);
  // сломанная отметка сброса не мешает
  await writeFile(resolve(root,'.academy/reset.json'),'{"lesson-06": 5, "прочее": "x", "lesson-04": "2026-12-01T00:00:00.000Z"}');
  assert.deepEqual(await readResets(root),{'lesson-04':'2026-12-01T00:00:00.000Z'});
});
