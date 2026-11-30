const { todayInShanghai, formatDayHeading } = require('../utils/date.js');
const { createActivityPreview } = require('./activities.js');
const { createDiaryPreview } = require('./diary.js');
const { createTodoPreview } = require('./todos.js');

function copy(value) {
  return JSON.parse(JSON.stringify(value));
}

function createPreviewStore(today, mode) {
  if (mode !== 'preview') throw new Error('Example content is only available in preview mode');
  const anchor = Date.parse(`${today}T04:00:00+08:00`);
  if (!Number.isFinite(anchor)) throw new RangeError('Invalid preview date');
  const weekend = todayInShanghai(anchor + 2 * 86400000);
  const space = { name: '猫与狗之家', cover: 'cat', subtitle: '把每个小日子，过成我们的故事', memberNames: ['小猫', '小狗'] };
  const anniversaries = [
    { id: 'first-meeting', name: '第一次见面', date: '2026-06-01', note: '从这一天起，多了一个「我们」', cover: 'couple', tone: 'pink' },
    { id: 'next-trip', name: '下一次小旅行', date: `${Number(today.slice(0, 4)) + 1}-01-01`, note: '新的风景，要和你一起看', cover: 'picnic', tone: 'mint' },
  ];

  const activities = createActivityPreview(mode, [
    { id: 'event-hotpot', date: today, title: '一起去吃小巷火锅', category: '美食', note: '把上次收藏的那家店，变成今天的小期待。', icon: 'food' },
    { id: 'event-picnic', date: weekend, title: '湖边野餐，晒晒太阳', category: '旅游', note: '带上小毯子，挑一块有阳光的草地。', icon: 'picnic' },
  ]);
  const diary = createDiaryPreview(today, mode);
  const todos = createTodoPreview(today, mode);
  let anniversarySequence = 0;
  const text = (value, limit, label, required = false) => {
    const result = typeof value === 'string' ? value.trim() : '';
    if (required && !result) throw new Error(`请填写${label}`);
    if (Array.from(result).length > limit) throw new Error(`${label}最多${limit}个字`);
    return result;
  };
  const cover = value => {
    if (!['cat', 'couple', 'picnic', 'diary', 'cake', 'gift', 'balloon', 'bouquet'].includes(value)) throw new Error('请选择可用的像素封面');
    return value;
  };
  const getDay = date => {
    return { events: activities.getEvents(date), todos: todos.list(date), diary: diary.getSummary(date) };
  };
  return {
    activities,
    diary,
    todos,
    getSpace: () => copy(space),
    getAnniversaries: () => copy(anniversaries),
    saveSpace(input) {
      if (!['cat', 'couple', 'picnic', 'diary', 'house', 'flower', 'moon', 'stars', 'plant', 'clover', 'envelope'].includes(input.cover)) throw new Error('请选择可用的像素封面');
      const next = { name: text(input.name, 30, '空间名称', true), cover: input.cover };
      Object.assign(space, next);
      return copy(space);
    },
    saveAnniversary(input) {
      const next = { name: text(input.name, 30, '纪念日名称', true), date: input.date, note: text(input.note, 2000, '备注'), cover: cover(input.cover), tone: input.tone };
      formatDayHeading(next.date);
      if (!['pink', 'mint'].includes(next.tone)) throw new Error('请选择可用的卡片颜色');
      const index = anniversaries.findIndex(item => item.id === input.id);
      if (input.id && index < 0) throw new Error('纪念日已不存在，请重新打开');
      const item = { ...next, id: input.id || `anniversary-preview-${++anniversarySequence}` };
      if (index >= 0) anniversaries[index] = item; else anniversaries.push(item);
      return copy(item);
    },
    deleteAnniversary(id) {
      const index = anniversaries.findIndex(item => item.id === id);
      if (index < 0) throw new Error('纪念日已不存在，请重新打开');
      anniversaries.splice(index, 1);
    },
    getDay,
    getMonthMarks: (month) => Object.fromEntries([...new Set([...activities.getEventDates(), ...diary.getDates(), ...todos.getDates()])]
      .filter(date => date.slice(0, 7) === month)
      .map(date => { const day = getDay(date); return [date, {
        eventCount: day.events.length,
        incompleteTodoCount: day.todos.filter(todo => !todo.completed).length,
        hasDiary: day.diary !== null,
      }]; })),

  };
}

module.exports = { createPreviewStore };
