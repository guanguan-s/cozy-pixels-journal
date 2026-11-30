function referenceUrl(value) {
  const input = typeof value === 'string' ? value.trim() : '';
  if (!input) return '';
  const match = input.match(/https?:\/\/[^\s<>"'，。！？；、（）【】]+/i);
  const url = match ? match[0].replace(/[.,!?;:)\]}>，。！？；：）】》]+$/u, '') : '';
  if (!/^https?:\/\/[^\s]+$/i.test(url) || url.length > 500) throw new Error('没有找到有效链接，请粘贴含 http:// 或 https:// 的分享内容。');
  return url;
}
module.exports = { referenceUrl };
