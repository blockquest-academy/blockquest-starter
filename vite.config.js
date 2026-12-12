import { defineConfig, transformWithEsbuild } from 'vite';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { academyBridge } from './scripts/lib/academy-bridge.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)));

export default defineConfig({
  server: { hmr: { overlay: false } },
  plugins: [academyBridge(root), {
    name: 'student-config-syntax-feedback',
    enforce: 'pre',
    async transform(code, id) {
      // Vite не всегда разбирает синтаксис обычного JS до отправки браузеру.
      // Здесь обеспечиваем стандартный экран ошибки с точной строкой для новичка.
      const file = !id.includes('?') && /\/student\/(config|rules|guardian|monsters|forge|forest|artifact|backpack)\.js$/.exec(id)?.[1];
      if (!file) return;
      const result = await transformWithEsbuild(code, id, { loader: 'js' }).catch(error => {
        const location = error.errors?.[0]?.location;
        // Одно имя объявлено дважды: вторую функцию написали ниже вместо правки первой. Скобки тут ни при чём —
        // панель назовёт имя и строку первого объявления.
        const twice = (error.errors || []).map(item => /(?:The symbol|Multiple exports with the same name) "([^"]+)"/.exec(item.text)?.[1]).find(Boolean);
        if (twice) {
          const origin = (error.errors || []).flatMap(item => item.notes || []).find(note => note.location)?.location.line;
          error.pluginCode = `BQ_TWICE:${twice}:${origin ?? ''}`;
        }
        error.message = `Проверь запись в student/${file}.js.`;
        if (location) error.loc = { file: id, line: location.line, column: location.column };
        throw error;
      });
      // Изменение const падает только при запуске; сообщаем заранее и с номером строки.
      const constant = result.warnings?.find(warning => warning.id === 'assign-to-constant');
      if (constant) {
        const name = /"([^"]+)"/.exec(constant.text)?.[1] ?? '';
        const error = new Error(`В student/${file}.js имя ${name} объявлено через const, его нельзя изменить.`);
        error.pluginCode = `BQ_CONST:${name}`;
        if (constant.location) error.loc = { file: id, line: constant.location.line, column: constant.location.column };
        throw error;
      }
      // Исходный код идёт в браузер без изменений: номера строк в ошибках совпадают с файлом ученика.
      return null;
    },
  }],
});
