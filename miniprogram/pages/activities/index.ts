import { runtime } from '../../config/runtime';
import { ApiError, acknowledgeMutation, errorText, loadErrorText } from '../../services/api';
import type { CloudCategory, CloudCollection } from '../../services/api';
import { activityContext, currentActivity, listCategories, listCollections, mutateActivity } from '../../services/activities';
import { getSession, spaceCache } from '../../services/session';
import type { AppOptions } from '../../app';
import type { PreviewCategory, PreviewCollection } from '../../preview/activities';

Page({
  data: {
    cloudMode: runtime.mode === 'cloud', active: true, viewEpoch: 0, cloudSpaceId: '', cloudEpoch: 0, loading: false, busy: false, error: '', categoryRetry: '', categoryUncertain: false, cloudCards: [] as CloudCollection[], cloudCategories: [] as CloudCategory[],
    noSpace: false, available: false, selected: '', categories: [] as PreviewCategory[], cards: [] as PreviewCollection[],
    total: 0, categoryName: '全部灵感', managing: false,
  },
  onShow() { this.setData({ active: true }); return this.refresh(); },
  onHide() { this.setData({ active: false, viewEpoch: this.data.viewEpoch + 1, busy: false, loading: false, available: false, cards: [], categories: [], cloudCards: [], cloudCategories: [] }); },
  onUnload() { this.onHide(); },
  async refreshCloud() {
    if (!this.data.active || this.data.loading) return;
    const view = this.data.viewEpoch + 1; this.setData({ viewEpoch: view, busy: false, loading: true, noSpace: false, error: '', available: false, cards: [], categories: [], cloudCards: [], cloudCategories: [] });
    try {
      const { spaceId, epoch, cache } = await activityContext();
      if (!this.data.active || this.data.viewEpoch !== view) return;
      const categoryRetry = cache.drafts?.['category:pending'] || '';
      this.setData({ cloudSpaceId: spaceId, cloudEpoch: epoch, categoryRetry, categoryUncertain: categoryRetry ? !!(JSON.parse(categoryRetry) as { uncertain: boolean }).uncertain : false });
      const categories = await listCategories(spaceId), cards = await listCollections(spaceId);
      if (!this.data.active || this.data.viewEpoch !== view || !currentActivity(spaceId, epoch)) return;
      this.setData({ available: true, cloudCategories: categories, cloudCards: cards }); this.filterCloud();
    } catch (error) { if (this.data.active && this.data.viewEpoch === view) this.setData({ noSpace: error instanceof ApiError && error.code === 'FORBIDDEN' && !getSession()?.currentSpace, error: error instanceof ApiError && error.code === 'FORBIDDEN' && !getSession()?.currentSpace ? '' : loadErrorText(error, '活动') }); }
    finally { if (this.data.active && this.data.viewEpoch === view) this.setData({ loading: false }); }
  },
  filterCloud() {
    const categories = this.data.cloudCategories, selected = categories.some(c => c.id === this.data.selected) ? this.data.selected : '';
    const cards = this.data.cloudCards.filter(c => !selected || c.categoryId === selected).map(c => ({ ...c, categoryName: categories.find(cat => cat.id === c.categoryId)?.name || '分类已更新' }));
    this.setData({ categories, selected, cards, total: this.data.cloudCards.length, categoryName: categories.find(c => c.id === selected)?.name || '全部灵感' });
  },
  async mutateCategory(action: 'category.save' | 'category.delete', payload: Record<string, unknown>, view: number) {
    const spaceId = this.data.cloudSpaceId, epoch = this.data.cloudEpoch;
    if (this.data.busy || !this.data.active || this.data.viewEpoch !== view || !currentActivity(spaceId, epoch)) return;
    const cache = spaceCache[spaceId];
    const categoryRetry = JSON.stringify({ action, payload, uncertain: true });
    if (cache) { cache.drafts = cache.drafts || {}; cache.drafts['category:pending'] = categoryRetry; }
    this.setData({ categoryRetry, categoryUncertain: true });
    this.setData({ busy: true, error: '' });
    try {
      await mutateActivity(action, { spaceId, ...payload }, () => this.data.active && this.data.viewEpoch === view);
      if (!this.data.active || this.data.viewEpoch !== view || !currentActivity(spaceId, epoch)) return;
      acknowledgeMutation(action, { spaceId, ...payload }); if (cache?.drafts) delete cache.drafts['category:pending']; this.setData({ categoryRetry: '', categoryUncertain: false, busy: false }); return this.refreshCloud();
    } catch (error) {
      if (!this.data.active || this.data.viewEpoch !== view) return;
      if (!currentActivity(spaceId, epoch)) { this.setData({ available: false, cards: [], categories: [], cloudCards: [], cloudCategories: [], categoryRetry: '', categoryUncertain: false, error: errorText(error) }); return; }
      const uncertain = !(error instanceof ApiError) || error.uncertain || error.code === 'PENDING_CHANGED';
      const retry = JSON.stringify({ action, payload, uncertain }); if (cache?.drafts) cache.drafts['category:pending'] = retry;
      this.setData({ categoryRetry: retry, categoryUncertain: uncertain, error: errorText(error) });
    }
    finally { if (this.data.active && this.data.viewEpoch === view) this.setData({ busy: false }); }
  },
  onRetryCategory() {
    if (!this.data.categoryRetry) return;
    const retry = JSON.parse(this.data.categoryRetry) as { action: 'category.save' | 'category.delete'; payload: Record<string, unknown> };
    return this.mutateCategory(retry.action, retry.payload, this.data.viewEpoch);
  },
  onPullDownRefresh() { this.refresh(); wx.stopPullDownRefresh(); },
  refresh() {
    if (runtime.mode === 'cloud') return this.refreshCloud();
    const activities = getApp<AppOptions>().globalData.previewStore?.activities;
    if (!activities) { this.setData({ available: false }); return; }
    const categories = activities.listCategories();
    const selected = categories.some(item => item.id === this.data.selected) ? this.data.selected : '';
    this.setData({ available: true, categories, selected, cards: activities.listCollections(selected), total: activities.listCollections().length, categoryName: categories.find(item => item.id === selected)?.name || '全部灵感' });
  },
  onSelect(event: WechatMiniprogram.TouchEvent) { this.setData({ selected: event.currentTarget.dataset.id }); if (runtime.mode === 'cloud') this.filterCloud(); else this.refresh(); },
  onOpen(event: WechatMiniprogram.TouchEvent) { wx.navigateTo({ url: `/pages/activity-detail/index?id=${encodeURIComponent(event.currentTarget.dataset.id)}` }); },
  onSpace() { wx.navigateTo({ url: '/pages/space-settings/index' }); },
  onAdd() { if (!this.data.available || this.data.loading || this.data.busy) return; if (!this.data.categories.length) { this.setData({ managing: true }); this.onCategorySave(); return; } wx.navigateTo({ url: `/pages/activity-edit/index?categoryId=${encodeURIComponent(this.data.selected)}` }); },
  onManage() { this.setData({ managing: !this.data.managing }); },
  onCategorySave(event?: WechatMiniprogram.TouchEvent) {
    if (this.data.busy || this.data.categoryUncertain) return;
    const view = this.data.viewEpoch;
    const id: string = event?.currentTarget.dataset.id || '';
    const version = this.data.cloudCategories.find(c => c.id === id)?.version;
    const current = this.data.categories.find(item => item.id === id);
    const retry = this.data.categoryRetry ? JSON.parse(this.data.categoryRetry) as { payload: { id?: string; name?: string } } : null;
    const previousName = retry?.payload.id === (id || undefined) ? retry?.payload.name : '';
    wx.showModal({ title: id ? '给分类改个名字' : '新建一个小分区', editable: true, placeholderText: '例如：电影、运动、展览', content: previousName || current?.name || '', success: result => {
      if (!result.confirm) return;
      if (runtime.mode === 'cloud') { void this.mutateCategory('category.save', { name: (result.content || '').trim(), ...(id ? { id, expectedVersion: version } : {}) }, view); return; }
      try {
        getApp<AppOptions>().globalData.previewStore?.activities.saveCategory({ id: id || undefined, name: result.content || '' });
        this.refresh();
      } catch (error) { wx.showToast({ title: (error as Error).message, icon: 'none' }); }
    } });
  },
  onCategoryDelete(event: WechatMiniprogram.TouchEvent) {
    const id: string = event.currentTarget.dataset.id;
    if (this.data.busy || this.data.categoryUncertain) return;
    const view = this.data.viewEpoch, version = this.data.cloudCategories.find(c => c.id === id)?.version;
    const category = this.data.categories.find(item => item.id === id);
    if (category?.count) { wx.showToast({ title: '请先移动或删除分类中的收藏', icon: 'none' }); return; }
    wx.showModal({ title: '删除这个空分类？', content: category?.name || '', confirmText: '删除', success: result => {
      if (!result.confirm) return;
      if (runtime.mode === 'cloud') { void this.mutateCategory('category.delete', { id, expectedVersion: version }, view); return; }
      try { getApp<AppOptions>().globalData.previewStore?.activities.deleteCategory(id); this.refresh(); }
      catch (error) { wx.showToast({ title: (error as Error).message, icon: 'none' }); }
    } });
  },
});
