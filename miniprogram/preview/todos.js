const { formatDayHeading, todayInShanghai } = require('../utils/date.js');

function createTodoPreview(today, mode) {
  if (mode !== 'preview') throw new Error('Todo preview is only available in preview mode');
  formatDayHeading(today);
  const weekend = todayInShanghai(Date.parse(`${today}T04:00:00+08:00`) + 2 * 86400000);
  const days = {
    [today]: [
      { id: 'todo-ticket', text: '提前订好电影票', completed: false },
      { id: 'todo-umbrella', text: '出门记得带伞', completed: false },
    ],
    [weekend]: [{ id: 'todo-fruit', text: '准备水果和小零食', completed: false }],
  };
  let sequence = 0;
  const list = date => { formatDayHeading(date); return days[date] || []; };
  const find = (date, id) => {
    const item = list(date).find(item => item.id === id);
    if (!item) throw new Error('待办已不存在，请刷新后重试');
    return item;
  };
  const checked = value => {
    if (typeof value !== 'boolean') throw new Error('待办完成状态无效');
    return value;
  };
  return {
    list: date => list(date).map(item => ({ ...item })),
    getDates: () => Object.keys(days).filter(date => days[date].length > 0),
    save(input) {
      formatDayHeading(input.date);
      const text = typeof input.text === 'string' ? input.text.trim() : '';
      if (!text) throw new Error('请填写待办内容');
      if (Array.from(text).length > 100) throw new Error('待办最多100个字');
      const completed = checked(input.completed);
      const existing = input.id ? find(input.date, input.id) : null;
      const item = { id: existing?.id || `todo-preview-${++sequence}`, text, completed };
      if (existing) Object.assign(existing, item);
      else (days[input.date] ||= []).push(item);
      return { ...item };
    },
    setCompleted(input) {
      const completed = checked(input.completed);
      const item = find(input.date, input.id);
      item.completed = completed;
      return { ...item };
    },
    remove({ date, id }) {
      const item = find(date, id);
      days[date].splice(days[date].indexOf(item), 1);
    },
  };
}

module.exports = { createTodoPreview };
