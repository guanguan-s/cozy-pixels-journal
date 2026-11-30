const { formatDayHeading } = require('../utils/date.js');
const copy = value => JSON.parse(JSON.stringify(value));

function createActivityPreview(mode, seedEvents = []) {
  if (mode !== 'preview') throw new Error('Example content is only available in preview mode');
  let sequence = 0;
  const categories = [{ id: 'food', name: '美食' }, { id: 'travel', name: '旅游' }];
  const cards = [
    { id: 'hotpot', categoryId: 'food', title: '小巷里的热气腾腾', note: '收藏那家念了好久的火锅店，点一份双人快乐。', addressText: '示例：老街转角的小店', referenceUrl: '', cover: 'food' },
    { id: 'picnic', categoryId: 'travel', title: '去湖边浪费一个下午', note: '带上小毯子、水果和相机，等一个好天气。', addressText: '示例：城郊湖畔公园', referenceUrl: '', cover: 'picnic' },
    { id: 'dinner', categoryId: 'food', title: '在家做一顿双人晚餐', note: '买喜欢的食材，慢慢煮，慢慢聊。', addressText: '', referenceUrl: '', cover: 'couple' },
    { id: 'walk', categoryId: 'travel', title: '不赶时间的城市散步', note: '挑一条没走过的路，顺便找一家小店坐坐。', addressText: '', referenceUrl: '', cover: 'cat' },
  ];
  const events = copy(seedEvents);
  const findEvent = id => {
    const item = events.find(event => event.id === id);
    if (!item) throw new Error('活动已不存在，请重新打开');
    return item;
  };
  const text = (value, limit, label, required = false) => {
    const result = typeof value === 'string' ? value.trim() : '';
    if (required && !result) throw new Error(`请填写${label}`);
    if (result.length > limit) throw new Error(`${label}最多${limit}字`);
    return result;
  };
  const findCategory = id => {
    const item = categories.find(category => category.id === id);
    if (!item) throw new Error('分类不存在，请重新选择');
    return item;
  };
  const decorate = card => ({ ...card, categoryName: findCategory(card.categoryId).name });
  return {
    listCategories: () => copy(categories.map(item => ({ ...item, count: cards.filter(card => card.categoryId === item.id).length }))),
    listCollections: (categoryId = '') => copy(cards.filter(card => !categoryId || card.categoryId === categoryId).map(decorate)),
    getCollection: id => { const card = cards.find(item => item.id === id); return card ? copy(decorate(card)) : null; },
    saveCategory(input) {
      const name = text(input.name, 12, '分类名称', true);
      if (categories.some(item => item.name === name && item.id !== input.id)) throw new Error('已有同名分类');
      if (input.id) {
        const item = findCategory(input.id); item.name = name; return copy(item);
      }
      const item = { id: `category-${++sequence}`, name }; categories.push(item); return copy(item);
    },
    deleteCategory(id) {
      findCategory(id);
      if (cards.some(card => card.categoryId === id)) throw new Error('请先移动或删除分类中的收藏');
      categories.splice(categories.findIndex(item => item.id === id), 1);
    },
    saveCollection(input) {
      const category = findCategory(input.categoryId);
      const next = {
        categoryId: category.id, title: text(input.title, 40, '名称', true), note: text(input.note, 500, '备注'),
        addressText: text(input.addressText, 120, '地址'), referenceUrl: text(input.referenceUrl, 500, '参考链接'),
        cover: ['food', 'picnic', 'couple', 'diary', 'cat', 'coffee', 'ticket', 'camera', 'suitcase'].includes(input.cover) ? input.cover : 'couple',
      };
      if (next.referenceUrl && !/^https?:\/\/[^\s]+$/i.test(next.referenceUrl)) throw new Error('参考链接需以 https:// 或 http:// 开头');
      const index = cards.findIndex(card => card.id === input.id);
      if (input.id && index < 0) throw new Error('收藏不存在');
      const item = { ...next, id: input.id || `collection-${++sequence}` };
      if (index >= 0) cards[index] = item; else cards.unshift(item);
      return copy(decorate(item));
    },
    deleteCollection(id) {
      const index = cards.findIndex(card => card.id === id);
      if (index < 0) throw new Error('收藏不存在');
      cards.splice(index, 1);
    },
    scheduleCollection(id, date) {
      const card = cards.find(item => item.id === id);
      if (!card) throw new Error('收藏不存在');
      formatDayHeading(date);
      const event = { id: `event-${++sequence}`, date, collectionId: id, title: card.title, note: card.note, category: findCategory(card.categoryId).name, icon: card.cover, addressText: card.addressText, referenceUrl: card.referenceUrl };
      events.push(event);
      return copy(event);
    },
    getEvent: id => { const item = events.find(event => event.id === id); return item ? copy(item) : null; },
    saveEvent(input) {
      formatDayHeading(input.date);
      const title = typeof input.title === 'string' ? input.title.trim() : '';
      const note = typeof input.note === 'string' ? input.note.trim() : '';
      if (!title) throw new Error('请填写活动名称');
      if (Array.from(title).length > 80) throw new Error('活动名称最多80个字');
      if (Array.from(note).length > 2000) throw new Error('备注最多2000个字');
      const existing = input.id ? findEvent(input.id) : null;
      const item = { ...(existing || { id: `event-${++sequence}`, category: '日常', icon: 'couple' }), date: input.date, title, note };
      if (existing) Object.assign(existing, item); else events.push(item);
      return copy(item);
    },
    deleteEvent(id) { const item = findEvent(id); events.splice(events.indexOf(item), 1); },
    getEvents: date => copy(events.filter(item => item.date === date)),
    getEventDates: () => [...new Set(events.map(item => item.date))],
  };
}
module.exports = { createActivityPreview };
