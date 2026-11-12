const DAY = 86400000;
const SHANGHAI_OFFSET = 8 * 60 * 60 * 1000;
const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

function pad(value) {
  return String(value).padStart(2, '0');
}

function formatUTC(date) {
  return `${String(date.getUTCFullYear()).padStart(4, '0')}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

function parseDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new RangeError('Expected a YYYY-MM-DD calendar date');
  }
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(0, 0, 0, 0);
  if (year < 1 || formatUTC(date) !== value) {
    throw new RangeError('Invalid calendar date');
  }
  return date;
}

function parseMonth(month) {
  if (typeof month !== 'string' || !/^\d{4}-\d{2}$/.test(month)) {
    throw new RangeError('Expected a YYYY-MM month');
  }
  return parseDate(`${month}-01`);
}

function monthGrid(month) {
  const first = parseMonth(month);
  const mondayOffset = (first.getUTCDay() + 6) % 7;
  const start = first.getTime() - mondayOffset * DAY;
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start + index * DAY);
    const value = formatUTC(date);
    return { date: value, day: date.getUTCDate(), inMonth: value.slice(0, 7) === month };
  });
}

function anniversaryLabel(date, today) {
  const difference = Math.round((parseDate(date).getTime() - parseDate(today).getTime()) / DAY);
  if (difference === 0) return '就是今天';
  return difference > 0 ? `还有 ${difference} 天` : `已过 ${-difference} 天`;
}

function todayInShanghai(now) {
  if (!Number.isFinite(now)) throw new RangeError('Invalid timestamp');
  const date = new Date(now + SHANGHAI_OFFSET);
  if (!Number.isFinite(date.getTime())) throw new RangeError('Invalid timestamp');
  return formatUTC(date);
}

function shiftMonth(month, offset) {
  if (!Number.isInteger(offset)) throw new RangeError('Month offset must be an integer');
  const date = parseMonth(month);
  date.setUTCMonth(date.getUTCMonth() + offset);
  const year = date.getUTCFullYear();
  if (year < 1 || year > 9999) throw new RangeError('Month outside supported calendar');
  return formatUTC(date).slice(0, 7);
}

function formatDayHeading(value) {
  const date = parseDate(value);
  return `${date.getUTCMonth() + 1}月${date.getUTCDate()}日 星期${WEEKDAYS[date.getUTCDay()]}`;
}

module.exports = { monthGrid, anniversaryLabel, todayInShanghai, shiftMonth, formatDayHeading };
