import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { ESLint } from 'eslint';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);

for (const consumer of ['eslint', '@eslint/config-array', '@typescript-eslint/typescript-estree']) {
  test(`${consumer} resolves the scoped patched matcher with its required APIs`, () => {
    const fromConsumer = createRequire(require.resolve(consumer));
    const { minimatch, Minimatch } = fromConsumer('minimatch');
    assert.equal(fromConsumer('minimatch/package.json').version, '11.0.26');
    assert.equal(minimatch('src/.hidden.ts', '**/*.ts', { dot: true }), true);
    assert.equal(minimatch('src/form.tsx', '**/*.{ts,tsx}'), true);
    assert.equal(minimatch('src/style.css', '**/*.{ts,tsx}'), false);
    const matcher = new Minimatch('src/**/*.{ts,tsx}', { dot: true });
    assert.equal(matcher.match('src/components', true), true);
    assert.equal(matcher.match('tests/components', true), false);
    assert.equal(matcher.match('src/components/Form.tsx'), true);
    assert.equal(matcher.pattern, 'src/**/*.{ts,tsx}');
    assert.equal(matcher.hasMagic(), true);
  });
}

test('ESLint glob discovery reaches every TypeScript/TSX source and honors ignores', async () => {
  const eslint = new ESLint({ cwd: root });
  const expected = (await readdir(resolve(root, 'src'), { recursive: true }))
    .filter(name => /\.tsx?$/.test(name)).map(name => resolve(root, 'src', name)).sort();
  const results = await eslint.lintFiles(['src/**/*.{ts,tsx}']);
  assert.deepEqual(results.map(result => result.filePath).sort(), expected);
  assert.ok(expected.length > 0);
  assert.equal(results.reduce((count, result) => count + result.errorCount + result.fatalErrorCount, 0), 0);
  assert.equal(await eslint.isPathIgnored(resolve(root, 'dist/fixture.ts')), true);
  assert.equal(await eslint.isPathIgnored(resolve(root, 'node_modules/fixture.ts')), true);
});

test('ESLint keeps TypeScript and JavaScript error rules active with the scoped matcher', async () => {
  const eslint = new ESLint({ cwd: root });
  const [ts] = await eslint.lintText('const value: any = 1; console.log(value);', { filePath: 'src/lint-fixture.ts' });
  assert.ok(ts.messages.some(message => message.ruleId === '@typescript-eslint/no-explicit-any' && message.severity === 2));
  const [js] = await eslint.lintText('unexpectedGlobal();', { filePath: 'tests/lint-fixture.mjs' });
  assert.ok(js.messages.some(message => message.ruleId === 'no-undef' && message.severity === 2));
});
