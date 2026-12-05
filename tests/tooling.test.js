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
  assert.deepEqual(await readStatus(root,now),{version:'0.6.0',lesson:5,extension:'absent',extensionVersion:null,extensionLesson:null,step:null});
  await writeFile(resolve(root,'.academy/session.json'),JSON.stringify({schema:1,at:'2026-11-14T09:59:30Z',extension:'0.1.2',lesson:'season-1/lesson-05',step:'amulet-object'}));
  await utimes(resolve(root,'.academy/session.json'),new Date(now-30*1000),new Date(now-30*1000)); // время файла — как у сердцебиения, а не сегодняшнее
  const live=await readStatus(root,now);
  assert.equal(live.extension,'connected');assert.equal(live.extensionVersion,'0.1.2');assert.equal(live.step,'amulet-object');
  const stale=await readStatus(root,now+10*60*1000);
  assert.equal(stale.extension,'absent',''+'старое сердцебиение — расширение закрыто');
});
