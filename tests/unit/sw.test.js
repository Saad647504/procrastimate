// The list of files in sw.js must match the files that are really there, or the app won't open offline.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const src = new URL('../../src/', import.meta.url);

test('sw.js keeps every script, and every file it names exists', () => {
  const code = readFileSync(new URL('sw.js', src), 'utf8');
  const lists = code.slice(code.indexOf('const APP_FILES'), code.indexOf('const fill'));
  const [app, media] = new Function(`${lists}; return [APP_FILES, MEDIA_FILES]`)();
  for (const file of [...app, ...media]) assert.ok(existsSync(new URL(file, src)), file);
  const scripts = readdirSync(new URL('js/', src)).map((file) => `js/${file}`);
  assert.deepEqual(app.filter((file) => file.startsWith('js/')).sort(), scripts.sort());
});
