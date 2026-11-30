const { formatDayHeading } = require('../utils/date.js');

const STICKERS = Object.freeze([
  { key: 'cat', name: '猫猫陪你', asset: 'cat' }, { key: 'dog', name: '小狗贴贴', asset: 'dog' },
  { key: 'heart', name: '比个心', asset: 'heart' }, { key: 'happy', name: '今天开心', asset: 'happy' },
  { key: 'food', name: '一起干饭', asset: 'food' }, { key: 'picnic', name: '出去玩呀', asset: 'picnic' },
  { key: 'hug', name: '给你抱抱', asset: 'hug' }, { key: 'shy', name: '有点害羞', asset: 'shy' },
  { key: 'sleepy', name: '困困了', asset: 'sleepy' }, { key: 'teary', name: '有点委屈', asset: 'teary' },
].map(item => Object.freeze(item)));
const copy = value => JSON.parse(JSON.stringify(value));

function createDiaryPreview(today, mode) {
  if (mode !== 'preview') throw new Error('Example content is only available in preview mode');
  formatDayHeading(today);
  let sequence = 0;
  const days = {
    [today]: [
      { id: 'diary-cat-text', date: today, authorId: 'cat', authorName: '小猫', kind: 'text', text: '普通的一天，也有值得一起记住的小事。\n下班以后，想和你慢慢走回家。' },
      { id: 'diary-dog-text', date: today, authorId: 'dog', authorName: '小狗', kind: 'text', text: '那就一起去吃热乎乎的火锅吧！\n路上再给你买一份喜欢的小甜点。' },
      { id: 'diary-cat-sticker', date: today, authorId: 'cat', authorName: '小猫', kind: 'sticker', stickerKey: 'heart' },
    ],
  };
  const list = date => { formatDayHeading(date); return days[date] || []; };
  const content = input => {
    if (input.kind === 'text') {
      const text = typeof input.text === 'string' ? input.text.trim() : '';
      if (!text) throw new Error('先写一点文字吧');
      if (Array.from(text).length > 2000) throw new Error('每段文字最多2000个字');
      return { text };
    }
    if (input.kind === 'sticker') {
      if (!STICKERS.some(item => item.key === input.stickerKey)) throw new Error('请选择可用的贴纸');
      return { stickerKey: input.stickerKey };
    }
    throw new Error('照片尚未接入，请先使用文字或贴纸');
  };
  const ownEntry = input => {
    const entry = list(input.date).find(item => item.id === input.id);
    if (!entry) throw new Error('这条记录已不存在，请刷新');
    if (entry.authorId !== 'cat') throw new Error('只能修改或删除自己添加的内容');
    return entry;
  };
  return {
    list: date => copy(list(date).map(item => ({ ...item, canEdit: item.authorId === 'cat' }))),
    add(input) {
      const entries = list(input.date);
      const value = content(input);
      const before = input.beforeEntryId;
      if (before && input.kind !== 'sticker') throw new Error('只有贴纸可以插入指定位置');
      const index = before ? entries.findIndex(item => item.id === before) : entries.length;
      if (index < 0) throw new Error('插入位置已变化，请重新选择');
      const entry = { id: `diary-preview-${++sequence}`, date: input.date, authorId: 'cat', authorName: '小猫', kind: input.kind, ...value };
      entries.splice(index, 0, entry);
      days[input.date] = entries;
      return copy(entry);
    },
    update(input) {
      const entry = ownEntry(input);
      const value = content({ ...input, kind: entry.kind });
      Object.assign(entry, value);
      return copy(entry);
    },
    remove(input) {
      const entry = ownEntry(input);
      const entries = days[input.date];
      entries.splice(entries.indexOf(entry), 1);
    },
    getDates: () => Object.keys(days).filter(date => days[date].length > 0),
    getSummary(date) {
      const entries = list(date);
      if (!entries.length) return null;
      const firstText = entries.find(item => item.kind === 'text');
      return {
        contributors: [...new Set(entries.map(item => item.authorName))].join(' · '),
        summary: firstText ? Array.from(firstText.text).slice(0, 60).join('') : '用可爱的贴纸，记下这一天的心情。',
        entryCount: entries.length,
      };
    },
  };
}
module.exports = { createDiaryPreview, STICKERS };
