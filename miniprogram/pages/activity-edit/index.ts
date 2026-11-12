import { runtime } from '../../config/runtime';
import { ApiError, acknowledgeMutation, errorText, loadErrorText } from '../../services/api';
import type { CloudCollection } from '../../services/api';
import { activityContext, currentActivity, getActivity, listCategories, mutateActivity } from '../../services/activities';
import { spaceCache } from '../../services/session';
import type { AppOptions } from '../../app';
import type { CollectionDraft, PreviewCategory } from '../../preview/activities';

Page({
  data: {
    cloudMode: runtime.mode === 'cloud', active: true, retrying: false, pendingPayload: '', loading: false, viewEpoch: 0, cloudSpaceId: '', cloudEpoch: 0, expectedVersion: 0, error: '', queryId: '', queryCategoryId: '',
    available: false, missing: false, saving: false, draftKey: 'new', categoryIndex: 0, categories: [] as PreviewCategory[],
    form: { title: '', categoryId: '', note: '', addressText: '', referenceUrl: '', cover: 'couple' } as CollectionDraft,
    covers: [{ key: 'couple', name: '我们' }, { key: 'food', name: '干饭' }, { key: 'picnic', name: '出游' }, { key: 'diary', name: '日常' }, { key: 'cat', name: '猫猫' }],
  },
  onLoad(query: Record<string, string | undefined>) {
    if (runtime.mode === 'cloud') { this.setData({ queryId: query.id || '', queryCategoryId: query.categoryId || '' }); return this.loadCloud(); }
    const app = getApp<AppOptions>();
    const activities = app.globalData.previewStore?.activities;
    if (!activities) return;
    const categories = activities.listCategories();
    const card = query.id ? activities.getCollection(query.id) : null;
    if (query.id && !card) { this.setData({ available: true, missing: true }); return; }
    const draftKey = query.id || 'new';
    const draft = app.globalData.activityDrafts[draftKey];
    const categoryIndex = Math.max(0, categories.findIndex(item => item.id === (draft?.categoryId || card?.categoryId || query.categoryId)));
    const form = { ...(draft || card || this.data.form), categoryId: categories[categoryIndex]?.id || '' };
    this.setData({ available: true, categories, categoryIndex, form, draftKey });
    wx.setNavigationBarTitle({ title: card ? '编辑小期待' : '收藏一个小期待' });
    if (draft) { this.markDirty(); wx.showToast({ title: '已恢复本次运行的草稿', icon: 'none' }); }
  },
  onHide() { if (runtime.mode === 'cloud') this.setData({ active: false, loading: false, saving: false, viewEpoch: this.data.viewEpoch + 1 }); },
  onUnload() { this.onHide(); },
  onShow() {
    if (runtime.mode !== 'cloud') return;
    this.setData({ active: true });
    if (this.data.cloudSpaceId && !currentActivity(this.data.cloudSpaceId, this.data.cloudEpoch)) { this.clearCloudEditor(); this.setData({ error: '空间已变化，请返回重新打开。' }); return; }
    if (!this.data.available && !this.data.loading) return this.loadCloud();
  },
  clearCloudEditor() { this.setData({ available: false, saving: false, retrying: false, pendingPayload: '', form: { title: '', categoryId: '', note: '', addressText: '', referenceUrl: '', cover: 'couple' } , categories: [] }); },
  onReloadCloud() {
    if (runtime.mode !== 'cloud' || this.data.saving || this.data.retrying) return;
    const view = this.data.viewEpoch, spaceId = this.data.cloudSpaceId, epoch = this.data.cloudEpoch;
    wx.showModal({ title: '放弃草稿并载入最新内容？', content: '未提交的修改会丢弃，请先确认。', confirmText: '载入最新', success: async result => {
      if (!result.confirm || !this.data.active || this.data.viewEpoch !== view || !currentActivity(spaceId, epoch)) return;
      const drafts = spaceCache[spaceId]?.drafts; if (drafts) delete drafts[`collection:${this.data.draftKey}`];
      return this.loadCloud();
    } });
  },
  async loadCloud() {
    const view = this.data.viewEpoch + 1; this.setData({ active: true, viewEpoch: view, loading: true, error: '' });
    try {
      const { spaceId, epoch, cache } = await activityContext();
      if (!this.data.active || this.data.viewEpoch !== view) return;
      const categories = await listCategories(spaceId);
      const card = this.data.queryId ? await getActivity('collection.get', spaceId, this.data.queryId) as CloudCollection | null : null;
      if (!this.data.active || this.data.viewEpoch !== view || !currentActivity(spaceId, epoch)) return;
      const key = `collection:${this.data.queryId || 'new'}`, raw = cache.drafts?.[key];
      const draft = raw ? JSON.parse(raw) as { form: CollectionDraft; expectedVersion: number; pendingPayload?: string } : null;
      const categoryIndex = Math.max(0, categories.findIndex(c => c.id === (draft?.form.categoryId || card?.categoryId || this.data.queryCategoryId)));
      const form = draft?.form || (card ? { id: card.id, title: card.title, categoryId: card.categoryId, note: card.note, addressText: card.addressText, referenceUrl: card.referenceUrl, cover: card.cover } : { title: '', categoryId: categories[categoryIndex]?.id || '', note: '', addressText: '', referenceUrl: '', cover: 'couple' });
      this.setData({ pendingPayload: draft?.pendingPayload || '', retrying: !!draft?.pendingPayload, available: true, missing: !!this.data.queryId && !card, cloudSpaceId: spaceId, cloudEpoch: epoch, categories, categoryIndex, form, draftKey: this.data.queryId || 'new', expectedVersion: draft?.expectedVersion || card?.version || 0 });
    } catch (error) { if (this.data.active && this.data.viewEpoch === view) { if (this.data.cloudSpaceId && !currentActivity(this.data.cloudSpaceId, this.data.cloudEpoch)) this.clearCloudEditor(); this.setData({ error: loadErrorText(error, '收藏') }); } }
    finally { if (this.data.active && this.data.viewEpoch === view) this.setData({ loading: false }); }
  },
  async saveCloud() {
    const { cloudSpaceId: spaceId, cloudEpoch: epoch, viewEpoch: view } = this.data;
    if (!this.data.active || !this.data.available || this.data.missing || this.data.saving || !currentActivity(spaceId, epoch)) return;
    const form = this.data.form;
    const payload = this.data.pendingPayload ? JSON.parse(this.data.pendingPayload) as Record<string, unknown> : { spaceId, title: form.title.trim(), categoryId: form.categoryId, note: form.note, addressText: form.addressText, referenceUrl: form.referenceUrl, cover: form.cover, ...(form.id ? { id: form.id, expectedVersion: this.data.expectedVersion } : {}) };
    this.setData({ pendingPayload: JSON.stringify(payload), retrying: true }); this.markDirty(); this.setData({ saving: true, error: '' });
    try {
      const result = await mutateActivity('collection.save', payload, () => this.data.active && this.data.viewEpoch === view);
      if (!this.data.active || this.data.viewEpoch !== view || !currentActivity(spaceId, epoch)) return;
      const item = result.item;
      const drafts = spaceCache[spaceId]?.drafts; if (drafts) delete drafts[`collection:${this.data.draftKey}`];
      acknowledgeMutation('collection.save', payload);
      this.setData({ retrying: false, pendingPayload: '', form: { id: item.id, title: item.title, categoryId: item.categoryId, note: item.note, addressText: item.addressText, referenceUrl: item.referenceUrl, cover: item.cover }, expectedVersion: item.version, draftKey: item.id, queryId: item.id });
      wx.disableAlertBeforeUnload(); wx.showToast({ title: '已保存', icon: 'none' });
      wx.navigateBack({ fail: () => { if (this.data.active && this.data.viewEpoch === view) this.setData({ saving: false, error: '已保存，可重试返回。' }); } });
    } catch (error) {
      if (!this.data.active || this.data.viewEpoch !== view) return;
      if (!currentActivity(spaceId, epoch)) { this.clearCloudEditor(); this.setData({ error: errorText(error) }); return; }
      if (error instanceof ApiError && !error.uncertain && error.code !== 'PENDING_CHANGED') { this.setData({ retrying: false, pendingPayload: '' }); this.markDirty(); }
      this.setData({ saving: false, error: errorText(error) });
    }
  },
  markDirty() {
    if (runtime.mode === 'cloud') {
      if (!currentActivity(this.data.cloudSpaceId, this.data.cloudEpoch)) return;
      const cache = spaceCache[this.data.cloudSpaceId];
      if (cache) { cache.drafts = cache.drafts || {}; cache.drafts[`collection:${this.data.draftKey}`] = JSON.stringify({ form: this.data.form, expectedVersion: this.data.expectedVersion, pendingPayload: this.data.pendingPayload }); }
      wx.enableAlertBeforeUnload({ message: '未提交内容仅保留本次运行，重启后清空。' }); return;
    }
    getApp<AppOptions>().globalData.activityDrafts[this.data.draftKey] = { ...this.data.form };
    wx.enableAlertBeforeUnload({ message: '尚未提交，返回后本次运行仍可恢复草稿。' });
  },
  onInput(event: WechatMiniprogram.CustomEvent<{ value: string }>) {
    const field: string = event.currentTarget.dataset.field;
    if (this.data.saving || this.data.retrying) return;
    if (!['title', 'note', 'addressText', 'referenceUrl'].includes(field)) return;
    this.setData({ [`form.${field}`]: event.detail.value }); this.markDirty();
  },
  onCategoryChange(event: WechatMiniprogram.CustomEvent<{ value: string }>) {
    if (this.data.saving || this.data.retrying) return;
    const categoryIndex = Number(event.detail.value);
    if (!this.data.categories[categoryIndex]) return;
    this.setData({ categoryIndex, 'form.categoryId': this.data.categories[categoryIndex].id }); this.markDirty();
  },
  onCover(event: WechatMiniprogram.TouchEvent) { if (this.data.saving || this.data.retrying) return; this.setData({ 'form.cover': event.currentTarget.dataset.key }); this.markDirty(); },
  onSave() {
    if (runtime.mode === 'cloud') return this.saveCloud();
    if (this.data.saving || this.data.retrying) return;
    const activities = getApp<AppOptions>().globalData.previewStore?.activities;
    if (!activities) { wx.showToast({ title: '暂时无法保存', icon: 'none' }); return; }
    this.setData({ saving: true });
    try {
      const saved = activities.saveCollection(this.data.form);
      delete getApp<AppOptions>().globalData.activityDrafts[this.data.draftKey];
      this.setData({ form: { ...saved }, draftKey: saved.id });
      wx.disableAlertBeforeUnload();
      wx.showToast({ title: '已保留到本次预览', icon: 'none' });
      wx.navigateBack({ fail: () => {
        this.setData({ saving: false });
        wx.showToast({ title: '内容已保留，请重试返回', icon: 'none' });
      } });
    } catch (error) { this.setData({ saving: false }); wx.showToast({ title: (error as Error).message, icon: 'none' }); }
  },
  onBack() { wx.navigateBack(); },
});
