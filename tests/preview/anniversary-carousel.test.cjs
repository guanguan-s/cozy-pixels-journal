const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { stripTypeScriptTypes } = require('node:module');
const { runInNewContext } = require('node:vm');
const { resolve } = require('node:path');

test('removing the current last anniversary resets the carousel to a valid position', () => {
  let component;
  const source = readFileSync(resolve(__dirname, '../../miniprogram/components/anniversary-carousel/index.ts'), 'utf8');
  runInNewContext(stripTypeScriptTypes(source), { Component: value => { component = value; } });
  const page = { data: { current: 2 }, setData(value) { Object.assign(this.data, value); } };
  component.observers.items.call(page, [{ id: 'first' }, { id: 'second' }]);
  assert.equal(page.data.current, 0);
  page.data.current = 1;
  component.observers.items.call(page, [{ id: 'first' }, { id: 'second' }, { id: 'third' }]);
  assert.equal(page.data.current, 1);
  component.observers.items.call(page, []);
  assert.equal(page.data.current, 0);
});
