import { runtime } from '../../config/runtime';
import { ApiError, acknowledgeMutation, errorText, loadErrorText } from '../../services/api';
import type { CloudCollection } from '../../services/api';
import { activityContext, currentActivity, getActivity, listCategories, mutateActivity } from '../../services/activities';
import { spaceCache } from '../../services/session';
import type { AppOptions } from '../../app';
import type { PreviewCollection } from '../../preview/activities';
import { todayInShanghai, formatDayHeading } from '../../utils/date';

Page({
  data: { cloudMode: runtime.mode === 'cloud', active: true, viewEpoch: 0, cloudSpaceId: '', cloudEpoch: 0, version: 0, busy: false, loading: false, error: '', pendingSchedule: '', available: false, id: '', card: null as PreviewCollection | null, date: '', dateLabel: '', arranged: false },
  onLoad(query: Record<string, string | undefined>) {
    const date = todayInShanghai(Date.now());
    this.setData({ id: query.id || '', date, dateLabel: formatDayHeading(date) });
  },
  onHide() { if (runtime.mode === 'cloud') this.setData({ active: false, busy: false, viewEpoch: this.data.viewEpoch + 1 }); },
  onUnload() { this.onHide(); },
  async loadCloud() {
    const view = this.data.viewEpoch + 1; this.setData({ active: true, viewEpoch: view, loading: true, available: false, card: null, error: '' });
    try {
      const { spaceId, epoch, cache } = await activityContext();
      const [categories, item] = await Promise.all([listCategories(spaceId, true), getActivity('collection.get', spaceId, this.data.id) as Promise<CloudCollection | null>]);
      if (!this.data.active || this.data.viewEpoch !== view || !currentActivity(spaceId, epoch)) return;
      const pendingSchedule = cache.drafts?.[`schedule:${this.data.id}`] || '';
      const date = pendingSchedule ? (JSON.parse(pendingSchedule) as { date: string }).date : this.data.date;
      this.setData({ available: true, cloudSpaceId: spaceId, cloudEpoch: epoch, version: item?.version || 0, card: item ? { ...item, categoryName: categories.find(c => c.id === item.categoryId)?.name || '分类已更新' } : null, pendingSchedule, date, dateLabel: formatDayHeading(date) });
    } catch (error) { if (this.data.active && this.data.viewEpoch === view) this.setData({ error: loadErrorText(error, '收藏') }); }
    finally { if (this.data.active && this.data.viewEpoch === view) this.setData({ loading: false }); }
  },
  async scheduleCloud() {
    const { cloudSpaceId: spaceId, cloudEpoch: epoch, viewEpoch: view } = this.data;
    if (!this.data.active || this.data.busy || this.data.arranged || !this.data.card || !currentActivity(spaceId, epoch)) return;
    const payload = this.data.pendingSchedule ? JSON.parse(this.data.pendingSchedule) as Record<string, unknown> : { spaceId, id: this.data.id, expectedVersion: this.data.version, date: this.data.date };
    const pendingSchedule = JSON.stringify(payload), cache = spaceCache[spaceId];
    if (cache) { cache.drafts = cache.drafts || {}; cache.drafts[`schedule:${this.data.id}`] = pendingSchedule; }
    this.setData({ busy: true, error: '', pendingSchedule });
    try {
      const result = await mutateActivity('collection.schedule', payload, () => this.data.active && this.data.viewEpoch === view);
      if (!this.data.active || this.data.viewEpoch !== view || !currentActivity(spaceId, epoch)) return;
      acknowledgeMutation('collection.schedule', payload); if (cache?.drafts) delete cache.drafts[`schedule:${this.data.id}`];
      this.setData({ arranged: true, pendingSchedule: '', date: result.item.date, dateLabel: formatDayHeading(result.item.date) });
      wx.showToast({ title: '已加入日历', icon: 'none' }); wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/activities/index' }) });
    } catch (error) {
      if (!this.data.active || this.data.viewEpoch !== view) return;
      if (error instanceof ApiError && !error.uncertain && error.code !== 'PENDING_CHANGED') { if (cache?.drafts) delete cache.drafts[`schedule:${this.data.id}`]; this.setData({ pendingSchedule: '' }); }
      this.setData({ error: errorText(error) });
    } finally { if (this.data.active && this.data.viewEpoch === view) this.setData({ busy: false }); }
  },
  async deleteCloud(view: number, version: number) {
    const { cloudSpaceId: spaceId, cloudEpoch: epoch } = this.data;
    if (!this.data.active || this.data.viewEpoch !== view || this.data.busy || !currentActivity(spaceId, epoch)) return;
    const payload = { spaceId, id: this.data.id, expectedVersion: version }; this.setData({ busy: true });
    try {
      await mutateActivity('collection.delete', payload, () => this.data.active && this.data.viewEpoch === view);
      if (!this.data.active || this.data.viewEpoch !== view || !currentActivity(spaceId, epoch)) return;
      acknowledgeMutation('collection.delete', payload);
      const cache = spaceCache[spaceId]; if (cache?.drafts) delete cache.drafts[`collection:${this.data.id}`];
      this.setData({ card: null }); wx.navigateBack();
    } catch (error) { if (this.data.active && this.data.viewEpoch === view) this.setData({ error: errorText(error) }); }
    finally { if (this.data.active && this.data.viewEpoch === view) this.setData({ busy: false }); }
  },
  onShow() {
    if (runtime.mode === 'cloud') return this.loadCloud();
    const activities = getApp<AppOptions>().globalData.previewStore?.activities;
    this.setData({ available: !!activities, card: activities?.getCollection(this.data.id) || null });
  },
  onCopyReference() {
    const url = this.data.card?.referenceUrl;
    if (!url || !/^https?:\/\/[^\s]+$/i.test(url)) { wx.showToast({ title: '参考链接格式不正确', icon: 'none' }); return; }
    wx.setClipboardData({ data: url, success: () => wx.showToast({ title: '链接已复制，请粘贴到浏览器打开', icon: 'none', duration: 3000 }), fail: () => wx.showToast({ title: '复制失败，请长按链接复制', icon: 'none' }) });
  },
  onEdit() { wx.navigateTo({ url: `/pages/activity-edit/index?id=${encodeURIComponent(this.data.id)}` }); },
  onDateChange(event: WechatMiniprogram.CustomEvent<{ value: string }>) {
    if (runtime.mode === 'cloud' && (this.data.busy || this.data.pendingSchedule)) { wx.showToast({ title: '请先重试确认上次安排结果', icon: 'none' }); return; }
    this.setData({ date: event.detail.value, dateLabel: formatDayHeading(event.detail.value), arranged: false });
  },
  onSchedule() {
    if (runtime.mode === 'cloud') return this.scheduleCloud();
    if (this.data.arranged) return;
    const app = getApp<AppOptions>();
    if (!app.globalData.previewStore) { wx.showToast({ title: '暂时无法保存', icon: 'none' }); return; }
    try {
      app.globalData.previewStore.activities.scheduleCollection(this.data.id, this.data.date);
      this.setData({ arranged: true }); wx.showToast({ title: '已加入日历', icon: 'none' }); wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/activities/index' }) });
    } catch (error) { wx.showToast({ title: (error as Error).message, icon: 'none' }); }
  },
  onViewCalendar() {
    getApp<AppOptions>().globalData.pendingCalendarDate = this.data.date;
    wx.switchTab({ url: '/pages/calendar/index' });
  },
  onDelete() {
    if (this.data.busy || this.data.pendingSchedule) return;
    const view = this.data.viewEpoch, version = this.data.version;
    wx.showModal({ title: '从收藏册移除？', content: runtime.mode === 'cloud' ? '已安排到日历的活动会保留，只移除这张收藏。' : '已安排到日历的活动会保留。此处只删除本次预览收藏，重启会重置。', confirmText: '移除收藏', success: result => {
      if (!result.confirm) return;
      if (runtime.mode === 'cloud') { void this.deleteCloud(view, version); return; }
      const activities = getApp<AppOptions>().globalData.previewStore?.activities;
      if (!activities) return;
      try {
        activities.deleteCollection(this.data.id);
        delete getApp<AppOptions>().globalData.activityDrafts[this.data.id];
        wx.navigateBack();
      } catch (error) { wx.showToast({ title: (error as Error).message, icon: 'none' }); }
    } });
  },
  onBack() { wx.switchTab({ url: '/pages/activities/index' }); },
});
