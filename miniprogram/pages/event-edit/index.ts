import { contentShareCard, prepareContentShare } from '../../services/content-share';
import { runtime } from '../../config/runtime';
import { ApiError, acknowledgeMutation, errorText, loadErrorText } from '../../services/api';
import type { CloudEvent, CloudCollection, ContentShareMeta } from '../../services/api';
import { activityContext, currentActivity, getActivity, mutateActivity } from '../../services/activities';
import { spaceCache } from '../../services/session';
import type { AppOptions } from '../../app';
import type { EventDraft } from '../../preview/activities';
import { formatDayHeading, todayInShanghai } from '../../utils/date';

Page({
  data: {
    cloudMode: runtime.mode === 'cloud', active: true, retrying: false, pendingPayload: '', viewEpoch: 0, cloudSpaceId: '', cloudEpoch: 0, expectedVersion: 0, loading: false, queryId: '', queryDate: '',
    shareMeta: null as ContentShareMeta | null, shareError: '', shareDirty: false, showSavedActions: false,
    available: false, missing: false, saving: false, error: '',
    form: { date: '', title: '', note: '' } as EventDraft,
    sourceId: '', sourceTitle: '', sourceRemoved: false,
  },
  onLoad(query: Record<string, string | undefined>) {
    wx.hideShareMenu();
    if (runtime.mode === 'cloud') { this.setData({ queryId: query.id || '', queryDate: query.date || '' }); return this.loadCloud(); }
    const app = getApp<AppOptions>(); const store = app.globalData.previewStore;
    if (!store) return;
    const id = query.id || '';
    const existing = id ? store.activities.getEvent(id) : null;
    if (id && !existing) { delete app.globalData.eventDrafts[id]; this.setData({ missing: true }); return; }
    const draft = app.globalData.eventDrafts[id || 'new'];
    const form = draft || (existing ? { id: existing.id, date: existing.date, title: existing.title, note: existing.note } : { date: query.date || todayInShanghai(Date.now()), title: '', note: '' });
    try { formatDayHeading(form.date); }
    catch { this.setData({ missing: true, error: '日期无效，请从日历重新打开' }); return; }
    this.setData({ available: true, form: id ? { ...form, id } : { ...form } });
    this.refreshSource();
    if (draft) wx.showToast({ title: '已恢复本次运行的草稿', icon: 'none' });
  },
  onHide() { if (runtime.mode === 'cloud') this.setData({ shareMeta: null, active: false, loading: false, saving: false, viewEpoch: this.data.viewEpoch + 1 }); wx.hideShareMenu(); },
  onUnload() { this.onHide(); },
  clearCloudEditor() { this.setData({ shareMeta: null, shareError: '', showSavedActions: false, available: false, saving: false, retrying: false, pendingPayload: '', form: { date: '', title: '', note: '' } , sourceId: '', sourceTitle: '', sourceRemoved: false }); },
  onReloadCloud() {
    if (runtime.mode !== 'cloud' || this.data.saving || this.data.retrying) return;
    const view = this.data.viewEpoch, spaceId = this.data.cloudSpaceId, epoch = this.data.cloudEpoch;
    wx.showModal({ title: '放弃草稿并载入最新内容？', content: '未提交的修改会丢弃，请先确认。', confirmText: '载入最新', success: async result => {
      if (!result.confirm || !this.data.active || this.data.viewEpoch !== view || !currentActivity(spaceId, epoch)) return;
      const drafts = spaceCache[spaceId]?.drafts; if (drafts) delete drafts[`event:${(this.data.form.id || 'new')}`];
      return this.loadCloud();
    } });
  },
  async loadCloud() {
    const view = this.data.viewEpoch + 1; this.setData({ active: true, viewEpoch: view, loading: true, error: '' });
    try {
      const { spaceId, epoch, cache } = await activityContext();
      const item = this.data.queryId ? await getActivity('event.get', spaceId, this.data.queryId) as CloudEvent | null : null;
      const source = item?.collectionId ? await getActivity('collection.get', spaceId, item.collectionId) as CloudCollection | null : null;
      if (!this.data.active || this.data.viewEpoch !== view || !currentActivity(spaceId, epoch)) return;
      const raw = cache.drafts?.[`event:${this.data.queryId || 'new'}`];
      const draft = raw ? JSON.parse(raw) as { form: EventDraft; expectedVersion: number; pendingPayload?: string } : null;
      const form = draft?.form || (item ? { id: item.id, date: item.date, title: item.title, note: item.note } : { date: this.data.queryDate || todayInShanghai(Date.now()), title: '', note: '' });
      formatDayHeading(form.date);
      this.setData({ shareDirty: !!draft, showSavedActions: false, pendingPayload: draft?.pendingPayload || '', retrying: !!draft?.pendingPayload, available: true, missing: !!this.data.queryId && !item, cloudSpaceId: spaceId, cloudEpoch: epoch, form, expectedVersion: draft?.expectedVersion || item?.version || 0, sourceId: item?.collectionId || '', sourceTitle: source?.title || '', sourceRemoved: !!item?.collectionId && !source });
      this.setData({ loading: false });
      if (item && !draft) await this.prepareShare();
    } catch (error) { if (this.data.active && this.data.viewEpoch === view) { if (this.data.cloudSpaceId && !currentActivity(this.data.cloudSpaceId, this.data.cloudEpoch)) this.clearCloudEditor(); this.setData({ error: loadErrorText(error, '活动') }); } }
    finally { if (this.data.active && this.data.viewEpoch === view) this.setData({ loading: false }); }
  },
  async saveCloud() {
    const { cloudSpaceId: spaceId, cloudEpoch: epoch, viewEpoch: view } = this.data;
    if (!this.data.active || !this.data.available || this.data.missing || this.data.saving || !currentActivity(spaceId, epoch)) return;
    const form = this.data.form, oldKey = form.id || 'new', created = !form.id;
    const payload = this.data.pendingPayload ? JSON.parse(this.data.pendingPayload) as Record<string, unknown> : { spaceId, title: form.title.trim(), note: form.note, date: form.date, ...(form.id ? { id: form.id, expectedVersion: this.data.expectedVersion } : {}) };
    this.setData({ pendingPayload: JSON.stringify(payload), retrying: true }); this.keepDraft(); this.setData({ saving: true, error: '' });
    try {
      const result = await mutateActivity('event.save', payload, () => this.data.active && this.data.viewEpoch === view);
      if (!this.data.active || this.data.viewEpoch !== view || !currentActivity(spaceId, epoch)) return;
      const item = result.item, cache = spaceCache[spaceId]; if (cache?.drafts) delete cache.drafts[`event:${oldKey}`];
      acknowledgeMutation('event.save', payload);
      this.setData({ shareDirty: false, shareMeta: null, retrying: false, pendingPayload: '', form: { id: item.id, title: item.title, date: item.date, note: item.note }, expectedVersion: item.version, queryId: item.id });
      wx.disableAlertBeforeUnload(); getApp<AppOptions>().globalData.pendingCalendarDate = item.date;
      if (created) { this.setData({ showSavedActions: true, saving: false }); await this.prepareShare(); return; }
      wx.navigateBack({ fail: () => { if (this.data.active && this.data.viewEpoch === view) this.setData({ saving: false, error: '已保存，可重试返回。' }); } });
    } catch (error) {
      if (!this.data.active || this.data.viewEpoch !== view) return;
      if (!currentActivity(spaceId, epoch)) { this.clearCloudEditor(); this.setData({ error: errorText(error) }); return; }
      if (error instanceof ApiError && !error.uncertain && error.code !== 'PENDING_CHANGED') { this.setData({ retrying: false, pendingPayload: '' }); this.keepDraft(); }
      this.setData({ saving: false, error: errorText(error) });
    }
  },
  async deleteCloud(view: number, id: string, version: number) {
    const { cloudSpaceId: spaceId, cloudEpoch: epoch } = this.data;
    if (!this.data.active || this.data.viewEpoch !== view || this.data.saving || !currentActivity(spaceId, epoch)) return;
    const payload = { spaceId, id, expectedVersion: version }; this.setData({ saving: true, error: '' });
    try {
      await mutateActivity('event.delete', payload, () => this.data.active && this.data.viewEpoch === view);
      if (!this.data.active || this.data.viewEpoch !== view || !currentActivity(spaceId, epoch)) return;
      acknowledgeMutation('event.delete', payload); const cache = spaceCache[spaceId]; if (cache?.drafts) delete cache.drafts[`event:${id}`];
      getApp<AppOptions>().globalData.pendingCalendarDate = this.data.form.date;
      this.setData({ missing: true }); wx.disableAlertBeforeUnload(); wx.navigateBack();
    } catch (error) { if (this.data.active && this.data.viewEpoch === view) { if (this.data.cloudSpaceId && !currentActivity(this.data.cloudSpaceId, this.data.cloudEpoch)) this.clearCloudEditor(); this.setData({ error: errorText(error) }); } }
    finally { if (this.data.active && this.data.viewEpoch === view) this.setData({ saving: false }); }
  },
  onShow() {
    if (runtime.mode === 'cloud') {
      this.setData({ active: true });
      if (this.data.cloudSpaceId && !currentActivity(this.data.cloudSpaceId, this.data.cloudEpoch)) { this.clearCloudEditor(); this.setData({ error: '空间已变化，请返回重新打开。' }); return; }
      if (!this.data.available && !this.data.loading) return this.loadCloud();
      if (this.data.form.id && !this.data.shareDirty && !this.data.retrying && !this.data.loading) return this.prepareShare(); return;
    }
    if (this.data.available && !this.data.missing) this.refreshSource(); },
  refreshSource() {
    const store = getApp<AppOptions>().globalData.previewStore;
    if (!store) return;
    const event = this.data.form.id ? store.activities.getEvent(this.data.form.id) : null;
    if (this.data.form.id && !event) { this.setData({ missing: true }); return; }
    const sourceId = event?.collectionId || '';
    const source = sourceId ? store.activities.getCollection(sourceId) : null;
    this.setData({ sourceId, sourceTitle: source?.title || '', sourceRemoved: !!sourceId && !source });
  },
  keepDraft() {
    if (runtime.mode === 'cloud') {
      if (!currentActivity(this.data.cloudSpaceId, this.data.cloudEpoch)) return;
      const cache = spaceCache[this.data.cloudSpaceId];
      if (cache) { cache.drafts = cache.drafts || {}; cache.drafts[`event:${this.data.form.id || 'new'}`] = JSON.stringify({ form: this.data.form, expectedVersion: this.data.expectedVersion, pendingPayload: this.data.pendingPayload }); }
      wx.enableAlertBeforeUnload({ message: '未提交内容仅保留本次运行，重启后清空。' }); return;
    }
    getApp<AppOptions>().globalData.eventDrafts[this.data.form.id || 'new'] = { ...this.data.form };
    wx.enableAlertBeforeUnload({ message: '未提交活动会保留在本次运行中，重启后清空。' });
  },
  onInput(event: WechatMiniprogram.CustomEvent<{ value: string }>) {
    if (this.data.saving || this.data.retrying) return;
    const field = event.currentTarget.dataset.field as 'title' | 'note';
    if (field !== 'title' && field !== 'note') return;
    if (runtime.mode === 'cloud') { this.setData({ shareDirty: true, shareMeta: null }); wx.hideShareMenu(); }
    this.setData({ [`form.${field}`]: event.detail.value, error: '' }); this.keepDraft();
  },
  onDate(event: WechatMiniprogram.CustomEvent<{ value: string }>) { if (this.data.saving || this.data.retrying) return; if (runtime.mode === 'cloud') { this.setData({ shareDirty: true, shareMeta: null }); wx.hideShareMenu(); } this.setData({ 'form.date': event.detail.value, error: '' }); this.keepDraft(); },
  onSave() {
    if (runtime.mode === 'cloud') return this.saveCloud();
    if (!this.data.available || this.data.missing || this.data.saving) return;
    const app = getApp<AppOptions>(); const store = app.globalData.previewStore;
    if (!store) { this.setData({ error: '暂时无法保存，请稍后重试' }); return; }
    this.setData({ saving: true });
    try {
      const oldKey = this.data.form.id || 'new';
      const item = store.activities.saveEvent(this.data.form);
      delete app.globalData.eventDrafts[oldKey];
      this.setData({ retrying: false, pendingPayload: '', form: { id: item.id, date: item.date, title: item.title, note: item.note }, error: '' });
      wx.disableAlertBeforeUnload(); app.globalData.pendingCalendarDate = item.date;
      wx.navigateBack({ fail: () => this.setData({ saving: false, error: '已保存，可继续修改或回到日历查看' }) });
    } catch (error) { this.setData({ saving: false, error: (error as Error).message }); }
  },
  onDelete() {
    const view = this.data.viewEpoch, version = this.data.expectedVersion;
    const id = this.data.form.id;
    if (!id || this.data.missing || this.data.saving) return;
    wx.showModal({ title: '移除这次活动安排？', content: '只移除日历中的这次安排，原收藏、其他安排和当天日记会保留。', confirmText: '移除安排', success: result => {
      if (!result.confirm) return;
      if (runtime.mode === 'cloud') { void this.deleteCloud(view, id, version); return; }
      const app = getApp<AppOptions>(); const store = app.globalData.previewStore;
      if (!store) { this.setData({ error: '暂时无法移除活动' }); return; }
      try {
        const event = store.activities.getEvent(id);
        store.activities.deleteEvent(id); delete app.globalData.eventDrafts[id];
        app.globalData.pendingCalendarDate = event?.date || this.data.form.date;
        this.setData({ missing: true, saving: true }); wx.disableAlertBeforeUnload();
        wx.navigateBack({ fail: () => this.setData({ saving: false }) });
      } catch (error) { this.setData({ error: (error as Error).message }); }
    } });
  },
  async prepareShare() {
    const { cloudSpaceId: spaceId, cloudEpoch: epoch, viewEpoch: view } = this.data, id = this.data.form.id;
    this.setData({ shareMeta: null, shareError: '' }); wx.hideShareMenu();
    if (runtime.mode !== 'cloud' || !id || !this.data.active || this.data.missing || this.data.shareDirty || this.data.retrying || !currentActivity(spaceId, epoch)) return;
    try {
      const meta = await prepareContentShare({ spaceId, kind: 'event', id });
      if (!this.data.active || this.data.viewEpoch !== view || !currentActivity(spaceId, epoch) || this.data.form.id !== id || this.data.shareDirty || this.data.retrying) return;
      this.setData({ shareMeta: meta }); if (meta.canShare) wx.showShareMenu({ menus: ['shareAppMessage'] });
    } catch (error) { if (this.data.active && this.data.viewEpoch === view) this.setData({ shareError: '内容已保存，分享暂不可用，可重试。' }); }
  },
  onContinueEditing() { this.setData({ showSavedActions: false }); },
  onShareAppMessage() {
    const meta = this.data.active && this.data.available && !this.data.missing && !this.data.loading && !this.data.saving && !this.data.retrying && !this.data.shareDirty && currentActivity(this.data.cloudSpaceId, this.data.cloudEpoch) && this.data.shareMeta?.targetId === this.data.form.id ? this.data.shareMeta : null;
    return contentShareCard(meta);
  },
  onOpenSource() {
    if (runtime.mode === 'cloud') { if (this.data.sourceId && !this.data.sourceRemoved) wx.navigateTo({ url: `/pages/activity-detail/index?id=${encodeURIComponent(this.data.sourceId)}` }); return; }
    const store = getApp<AppOptions>().globalData.previewStore;
    if (!this.data.sourceId || !store) return;
    if (!store.activities.getCollection(this.data.sourceId)) { this.refreshSource(); return; }
    wx.navigateTo({ url: `/pages/activity-detail/index?id=${encodeURIComponent(this.data.sourceId)}` });
  },
  onBackCalendar() {
    if (this.data.available && !this.data.missing) getApp<AppOptions>().globalData.pendingCalendarDate = this.data.form.date;
    wx.switchTab({ url: '/pages/calendar/index' });
  },
});
