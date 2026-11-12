import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { STICKERS } from '../miniprogram/preview/diary.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const mini = resolve(root, 'miniprogram');
const readJson = path => JSON.parse(readFileSync(path, 'utf8'));
const project = readJson(resolve(root, 'project.config.json'));
const app = readJson(resolve(mini, 'app.json'));
assert.equal(project.miniprogramRoot, 'miniprogram/');
assert.ok(project.setting.useCompilerPlugins.includes('typescript'));
assert.equal(project.setting.urlCheck, true);
assert.deepEqual(app.tabBar.list.map(tab => tab.text), ['日历', '活动', '我们']);

const visitedComponents = new Set();
function checkUnit(unit, component = false) {
  for (const extension of ['ts', 'json', 'wxml', 'wxss']) {
    assert.ok(existsSync(`${unit}.${extension}`), `Missing: ${unit}.${extension}`);
  }
  const config = readJson(`${unit}.json`);
  if (component) assert.equal(config.component, true, `Not a component: ${unit}`);
  checkComponents(config.usingComponents, dirname(unit));
  for (const match of readFileSync(`${unit}.wxml`, 'utf8').matchAll(/src="(\/assets\/[^"{]+)"/g)) {
    assert.ok(existsSync(resolve(mini, `.${match[1]}`)), `Missing image: ${match[1]}`);
  }
}
function checkComponents(components = {}, parent = mini) {
  for (const value of Object.values(components)) {
    const unit = value.startsWith('/') ? resolve(mini, `.${value}`) : resolve(parent, value);
    if (visitedComponents.has(unit)) continue;
    visitedComponents.add(unit);
    checkUnit(unit, true);
  }
}
checkComponents(app.usingComponents);
for (const page of app.pages) checkUnit(resolve(mini, page));
for (const tab of app.tabBar.list) {
  assert.ok(app.pages.includes(tab.pagePath), `Unregistered Tab: ${tab.pagePath}`);
  for (const icon of [tab.iconPath, tab.selectedIconPath]) {
    const bytes = readFileSync(resolve(mini, icon));
    assert.ok(bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])));
    assert.ok(bytes.length < 40 * 1024, `Tab icon exceeds 40 KiB: ${icon}`);
    assert.ok(bytes.readUInt32BE(16) <= 81 && bytes.readUInt32BE(20) <= 81, `Tab icon exceeds 81px: ${icon}`);
  }
}
function checkImports(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) checkImports(path);
    if (!entry.isFile() || !entry.name.endsWith('.ts') || entry.name.endsWith('.d.ts')) continue;
    for (const match of readFileSync(path, 'utf8').matchAll(/from ['"]([.][^'"]+)['"]/g)) {
      const target = resolve(directory, match[1]);
      assert.ok(['.ts', '.js', '.d.ts'].some(extension => existsSync(`${target}${extension}`)), `Missing import: ${path} -> ${match[1]}`);
    }
  }
}
checkImports(mini);
for (const sticker of STICKERS) assert.ok(existsSync(resolve(mini, `assets/pixel/${sticker.asset}.png`)), `Missing sticker: ${sticker.key}`);
if (existsSync(resolve(root, 'cloudfunctions/readiness/package.json'))) {
  assert.equal(project.cloudfunctionRoot, 'cloudfunctions/');
  const readiness = readJson(resolve(root, 'cloudfunctions/readiness/package.json'));
  assert.ok(/^\d+\.\d+\.\d+$/.test(readiness.dependencies['wx-server-sdk']), 'Pin the cloud SDK version');
  assert.ok(existsSync(resolve(root, 'cloudfunctions/readiness', readiness.main)));
}
console.log(`PASS: ${app.pages.length} pages, ${visitedComponents.size} components, 6 Tab icons and local imports verified.`);
console.log('Static checks do not replace compilation in WeChat DevTools or real-device testing.');
