export function lessonSixDocument(missions, icon) {
  return `<div class="lesson-document"><div class="eyebrow">УРОК 06 · 90 МИНУТ</div><h2>Рюкзак</h2><p class="lead">Древень повержен: на его месте пень, а в стене леса открылся проход к его тайнику. Лианы, завал и запертая дверь не пускают дальше. На поляне стоит палатка исследователя: там ты соберёшь бомбу и свой рюкзак. Шаги урока — в панели BlockQuest в VS Code.</p>
<h3>Бомба — объект, камень — тоже</h3><pre><code><span class="code-purple">export function</span> canBreak(bomb, rock) {
  <span class="code-purple">return</span> bomb.power &gt;= rock.strength;
}</code></pre><p>Бомбу описываешь ты, камень даёт игра. Отделения читаются одинаково — через точку. Знак <code>&gt;=</code> читается «больше или равно».</p>
<h3>Массив — пояс со слотами</h3><pre><code><span class="code-purple">export const</span> backpack = [<span class="code-string">"sword"</span>, <span class="code-string">"axe"</span>, <span class="code-string">"bomb"</span>];</code></pre><p>Слоты считаются с нуля: <code>backpack[0]</code>, <code>backpack[1]</code>, <code>backpack[2]</code>. Клавиши 1, 2, 3 зовут твою функцию <code>take(backpack, slot)</code>.</p>
<h3>Достать и положить</h3><pre><code><span class="code-purple">export function</span> put(backpack, slot, item) {
  backpack[slot] = item.name;
  <span class="code-purple">return</span> backpack;
}</code></pre><p>Встань на находку и нажми 1, 2 или 3: слот выбираешь ты, а кладёт твоя функция. Что лежало в слоте — выпадает рядом.</p>
<div class="lesson-missions">${Object.entries(missions).map(([key, m]) => `<article><span class="mission-tier">${m.label} · ${m.tag}</span><h3>${m.title}</h3><p>${m.story}</p><p>${m.goal}</p><p class="check-question">${m.check}</p><button class="text-button" data-go-mission="${key}">К заданию ${icon('arrow')}</button></article>`).join('')}</div>
<h3>Если что-то пошло не так</h3><p>Прочитай подсказку об ошибке, верни последнее изменение и сохрани. Вернуть заготовку файла: <code>npm run reset:lesson -- --exercise backpack</code>, прежняя работа сохранится в <code>backups/</code>.</p>
<div class="lesson-bottom"><strong>Пояс слушает твой код.<br>Объясни, что лежит в backpack[1].</strong><button class="primary-button" data-view="game">Вернуться в лес ${icon('arrow')}</button></div></div>`;
}
