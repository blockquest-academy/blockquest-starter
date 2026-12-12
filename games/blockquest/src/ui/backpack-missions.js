// Урок 06: вкладки лаборатории. Подробные шаги — в панели BlockQuest в VS Code; здесь коротко, что проверяет игра.
export const backpackMissions = {
  easy: {
    label: 'Easy', title: 'Бомба — объект', tag: '05–24 минуты', file: 'backpack.js',
    story: 'Древень повержен, за его пнём проход к тайнику. Его закрывает завал: оружие камень не берёт. В палатке исследователя стоит верстак: бомба появится, когда ты опишешь её объектом.',
    goal: 'Напиши объект bomb с отделениями name, color, power и fuse. Потом функцию canBreak(bomb, rock): сила бомбы больше или равна прочности камня. Брось пробную бомбу у верстака.',
    purpose: 'Объект — коробка с подписанными отделениями, как swarm. Камень — тоже объект, но его даёт игра: rock.strength читается через точку так же, как bomb.power.',
    hints: ['Объект пишется в фигурных скобках: два текста в кавычках (name, color) и два числа (power, fuse).', 'canBreak отвечает да или нет, как canBurn: return сравнение. Оба числа лежат в коробках: bomb.power и rock.strength.', 'export function canBreak(bomb, rock) {\n  return bomb.power >= rock.strength;\n}'],
    check: 'Что лежит в отделении fuse? Откуда canBreak берёт прочность камня? Почему в функции нет числа 30?',
    success: 'Бомба собрана, пробный камень раскололся по твоей функции.',
    testInstruction: 'Объект и canBreak готовы. Встань у верстака и нажми Пробел. Камень выдержал — подними power.',
    waiting: 'Жду объект bomb и функцию canBreak в student/backpack.js.',
    matches: results => results.bomb.status === 'passed' && results.canBreak.status === 'passed',
    tested: evidence => evidence.cracked,
  },
  normal: {
    label: 'Normal', title: 'Рюкзак — массив', tag: '24–60 минут', file: 'backpack.js',
    story: 'Клавиши 1, 2, 3 всегда были списком. Теперь этот список твой: массив backpack — пояс с тремя слотами 0, 1 и 2.',
    goal: 'Напиши массив backpack из трёх предметов. take(backpack, slot) сначала возвращает backpack[0], потом — предмет из слота с номером slot. Положи в рюкзак "bomb", срежь лианы топором и взорви завал.',
    purpose: 'Массив — пояс с пронумерованными слотами, счёт с нуля. backpack[0] достаёт первый предмет. Номер слота приходит в функцию именем slot: одна функция работает для всех клавиш.',
    hints: ['Массив пишется в квадратных скобках, слова в кавычках, между ними запятые.', 'return backpack[0]; — предмет из слота 0. В take вместо числа стоит имя slot из скобок.', 'export function take(backpack, slot) {\n  return backpack[slot];\n}'],
    check: 'Какой номер у первого слота? Что вернёт take(backpack, 2)? Что будет, если попросить слот 3?',
    success: 'Пояс слушает твой код, завал взорван.',
    testInstruction: 'Массив и функции готовы. Собери рюкзак с "axe" и "bomb" и иди в проход за пнём Древня.',
    waiting: 'Жду массив backpack и функцию take в student/backpack.js.',
    matches: results => results.belt.status === 'passed' && results.take.status === 'passed',
    tested: evidence => evidence.rocks,
  },
  challenge: {
    label: 'Challenge', title: 'Ключ и тайник', tag: '60–84 минуты', file: 'backpack.js',
    story: 'За завалом лежит ключ. Встань на него и нажми 1, 2 или 3: игра вызовет твою put с этим слотом. Дверь тайника спросит canOpen.',
    goal: 'Напиши put(backpack, slot, item): положи item.name в слот slot и верни backpack. Напиши canOpen(backpack, slot, door): узнай, что в руке, своей take и сравни с отделением need у двери.',
    purpose: 'Запись в слот — backpack[slot] = значение. Номер слота выбирает игрок клавишей, поэтому в коде стоит имя slot, а не цифра. Три знака равно спрашивают: одинаковые?',
    hints: ['backpack[slot] = item.name; — слева слот, справа имя находки из её коробки.', 'В конце верни рюкзак: return backpack; — как swarm в onCrystal.', 'export function canOpen(backpack, slot, door) {\n  const hand = take(backpack, slot);\n  return hand === door.need;\n}'],
    check: 'Что стало с предметом, который лежал в слоте? Почему put возвращает backpack? Кто кроме игры вызывает take?',
    success: 'Ключ в рюкзаке, тайник Древня открыт.',
    testInstruction: 'put и canOpen готовы. Забери ключ за завалом, достань его клавишей и подойди к двери.',
    waiting: 'Жду функции put и canOpen в student/backpack.js.',
    matches: results => results.put.status === 'passed' && results.canOpen.status === 'passed',
    tested: evidence => evidence.vault,
  },
};

export const freshPackEvidence = () => ({ drill: false, tent: false, tests: 0, cracked: false, takes: 0, lianas: false, rocks: false, puts: 0, key: false, vault: false, auto: false, cliff: false });
export function evaluatePackMission(level, results, evidence, warnings = []) {
  const mission = backpackMissions[level];
  const configured = warnings.length === 0 && Boolean(results?.bomb) && Boolean(mission.matches(results));
  return { configured, tested: configured && Boolean(mission.tested(evidence, results)) };
}
