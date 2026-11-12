const test = require('node:test');
const assert = require('node:assert/strict');
const { monthGrid, anniversaryLabel, todayInShanghai, shiftMonth, formatDayHeading } = require('../../miniprogram/utils/date.js');

test('February in a leap year includes the 29th and a complete Monday-first grid', () => {
  const cells = monthGrid('2028-02');
  assert.equal(cells.length, 42);
  assert.equal(cells[0].date, '2028-01-31');
  assert.equal(cells[41].date, '2028-03-12');
  assert.equal(cells.filter(cell => cell.inMonth).length, 29);
  assert.equal(cells.find(cell => cell.date === '2028-02-29').inMonth, true);
});

test('a century which is not divisible by 400 is not a leap year', () => {
  assert.equal(monthGrid('1900-02').filter(cell => cell.inMonth).length, 28);
  assert.throws(() => anniversaryLabel('1900-02-29', '1900-03-01'), RangeError);
  assert.equal(monthGrid('2000-02').filter(cell => cell.inMonth).length, 29);
});

test('a Sunday month start uses the preceding Monday', () => {
  const cells = monthGrid('2026-11');
  assert.equal(cells[0].date, '2026-10-26');
  assert.equal(cells[6].date, '2026-11-01');
  assert.equal(new Set(cells.map(cell => cell.date)).size, 42);
});

test('Shanghai today changes at 16:00 UTC, independently of the device timezone', () => {
  assert.equal(todayInShanghai(Date.parse('2026-10-28T15:59:59Z')), '2026-10-28');
  assert.equal(todayInShanghai(Date.parse('2026-10-28T16:00:00Z')), '2026-10-29');
  assert.equal(todayInShanghai(Date.parse('2026-12-31T16:00:00Z')), '2027-01-01');
});

test('anniversary uses calendar days for past, today and future', () => {
  assert.equal(anniversaryLabel('2026-10-28', '2026-10-29'), '已过 1 天');
  assert.equal(anniversaryLabel('2026-10-29', '2026-10-29'), '就是今天');
  assert.equal(anniversaryLabel('2026-10-30', '2026-10-29'), '还有 1 天');
  assert.equal(anniversaryLabel('2028-02-28', '2028-03-01'), '已过 2 天');
});

test('month navigation handles both year boundaries', () => {
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2026-10', 0), '2026-10');
});

test('date headings use the selected date instead of the system clock', () => {
  assert.equal(formatDayHeading('2026-10-29'), '10月29日 星期四');
  assert.equal(formatDayHeading('2026-11-01'), '11月1日 星期日');
});

test('malformed months, impossible dates and invalid timestamps are rejected', () => {
  for (const month of ['2026-00', '2026-13', '2026-1', 'bad']) {
    assert.throws(() => monthGrid(month), RangeError);
  }
  for (const date of ['2026-02-29', '2026-04-31', '2026-01-00', '2026-1-01']) {
    assert.throws(() => anniversaryLabel(date, '2026-10-29'), RangeError);
  }
  assert.throws(() => todayInShanghai(NaN), RangeError);
  assert.throws(() => shiftMonth('2026-01', 0.5), RangeError);
});
