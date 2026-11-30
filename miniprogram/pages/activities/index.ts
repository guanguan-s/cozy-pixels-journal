import { runtime } from '../../config/runtime';
import { ApiError, acknowledgeMutation, errorText, loadErrorText } from '../../services/api';
import type { CloudCategory, CloudCollection } from '../../services/api';
import { activityContext, currentActivity, listCategories, listCollections, mutateActivity } from '../../services/activities';
import { clearSpace, getSession, spaceCache } from '../../services/session';
import type { AppOptions } from '../../app';
import type { PreviewCategory, PreviewCollection } from '../../preview/activities';

Page({
  data: {
    cloudMode: runtime.mode === 'cloud', active: true, viewEpoch: 0, cloudSpaceId: '', cloudEpoch: 0, loading: false, busy: false, categoryBusyLabel: '', error: '', categoryRetry: '', categoryUncertain: false, cloudCards: [] as CloudCollection[], cloudCategories: [] as CloudCategory[],
    noSpace: false, available: false, selected: '', categories: [] as PreviewCategory[], cards: [] as PreviewCollection[],
    total: 0, categoryName: '全部灵感', managing: false,
  },
  onShow() { this.setData({ active: true }); return this.refresh(); },
  onHide() { this.setData({ active: false, viewEpoch: this.data.viewEpoch + 1, busy: false, loading: false }); },
  onUnload() { this.onHide(); },
  clearCloud() { this.setData({ available: false, cloudSpaceId: '', cloudEpoch: 0, selected: '', cards: [], categories: [], cloudCards: [], cloudCategories: [], total: 0, categoryRetry: '', categoryUncertain: false }); },
  async refreshCloud(force = false) {
    if (!this.data.active || this.data.loading) return;
    if (this.data.cloudSpaceId && this.data.cloudSpaceId !== getSession()?.currentSpace?.id) this.clearCloud();
    const view = this.data.viewEpoch + 1; this.setData({ viewEpoch: view, busy: false, loading: true, noSpace: false, error: '' });
    try {
      const { spaceId, epoch, cache } = await activityContext(force);
      if (!this.data.active || this.data.viewEpoch !== view) return;
      if (this.data.cloudSpaceId && this.data.cloudSpaceId !== spaceId) this.clearCloud();
      const categoryRetry = cache.drafts?.['category:pending'] || '';
      this.setData({ cloudSpaceId: spaceId, cloudEpoch: epoch, categoryRetry, categoryUncertain: categoryRetry ? !!(JSON.parse(categoryRetry) as { uncertain: boolean }).uncertain : false });
      const [categories, cards] = await Promise.all([listCategories(spaceId, !force), listCollections(spaceId, !force)]);
      if (!this.data.active || this.data.viewEpoch !== view) return;
      if (!currentActivity(spaceId, epoch)) { if (getSession()?.currentSpace?.id !== spaceId) this.clearCloud(); return; }
      this.setData({ available: true, cloudCategories: categories, cloudCards: cards }); this.filterCloud();
    } catch (error) { if (this.data.active && this.data.viewEpoch === view) { if (error instanceof ApiError && error.code === 'FORBIDDEN' && this.data.cloudSpaceId) clearSpace(this.data.cloudSpaceId); if ((error instanceof ApiError && error.code === 'FORBIDDEN') || this.data.cloudSpaceId !== getSession()?.currentSpace?.id) this.clearCloud(); this.setData({ noSpace: error instanceof ApiError && error.code === 'FORBIDDEN' && !getSession()?.currentSpace, error: error instanceof ApiError && error.code === 'FORBIDDEN' && !getSession()?.currentSpace ? '' : loadErrorText(error, '活动') }); } }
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
    this.setData({ categoryRetry, categoryUncertain: true, busy: true, error: '', categoryBusyLabel: action === 'category.delete' ? '正在删除分类' : payload.id ? '正在保存分类' : '正在添加分类' });
    try {
      const result = await mutateActivity(action, { spaceId, ...payload }, () => this.data.active && this.data.viewEpoch === view);
      if (!this.data.active || this.data.viewEpoch !== view || !currentActivity(spaceId, epoch)) return;
      const selected = action === 'category.save' && !payload.id && 'item' in result ? result.item.id : this.data.selected;
      acknowledgeMutation(action, { spaceId, ...payload }); if (cache?.drafts) delete cache.drafts['category:pending']; this.setData({ categoryRetry: '', categoryUncertain: false, busy: false, selected, cloudCategories: !('item' in result) ? this.data.cloudCategories.filter(item => item.id !== payload.id) : [...this.data.cloudCategories.filter(item => item.id !== result.item.id), result.item as CloudCategory].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)) }); this.filterCloud();
      wx.showToast({ title: action === 'category.delete' ? '分类已删除' : payload.id ? '分类已改名' : '分类已添加', icon: 'success' });
    } catch (error) {
      if (!this.data.active || this.data.viewEpoch !== view) return;
      if (!currentActivity(spaceId, epoch)) { this.setData({ available: false, cards: [], categories: [], cloudCards: [], cloudCategories: [], categoryRetry: '', categoryUncertain: false, error: errorText(error) }); return; }
      const uncertain = !(error instanceof ApiError) || error.uncertain || error.code === 'PENDING_CHANGED';
      const retry = JSON.stringify({ action, payload, uncertain }); if (cache?.drafts) cache.drafts['category:pending'] = retry;
      this.setData({ categoryRetry: retry, categoryUncertain: uncertain, error: errorText(error) });
    }
    finally { if (this.data.active && this.data.viewEpoch === view) this.setData({ busy: false }); }
  },
  onCategoryBusyTouch() {},
  onRetryCategory() {
    if (!this.data.categoryRetry) return;
    const retry = JSON.parse(this.data.categoryRetry) as { action: 'category.save' | 'category.delete'; payload: Record<string, unknown> };
    return this.mutateCategory(retry.action, retry.payload, this.data.viewEpoch);
  },
  async onPullDownRefresh() { try { if (runtime.mode === 'cloud') await this.refreshCloud(true); else this.refresh(); } finally { wx.stopPullDownRefresh(); } },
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
  onSpace() { if (this.data.noSpace && !getSession()?.currentSpace) { wx.navigateTo({ url: '/pages/onboarding/index' }); return; } wx.switchTab({ url: '/pages/us/index' }); },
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
      if (!result.confirm || !this.data.active || this.data.viewEpoch !== view) return;
      if (runtime.mode === 'cloud') { void this.mutateCategory('category.save', { name: (result.content || '').trim(), ...(id ? { id, expectedVersion: version } : {}) }, view); return; }
      try {
        const category = getApp<AppOptions>().globalData.previewStore?.activities.saveCategory({ id: id || undefined, name: result.content || '' });
        if (!category) return;
        if (!id) this.setData({ selected: category.id });
        this.refresh(); wx.showToast({ title: id ? '分类已改名' : '分类已添加', icon: 'success' });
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
      if (!result.confirm || !this.data.active || this.data.viewEpoch !== view) return;
      if (runtime.mode === 'cloud') { void this.mutateCategory('category.delete', { id, expectedVersion: version }, view); return; }
      try { getApp<AppOptions>().globalData.previewStore?.activities.deleteCategory(id); this.refresh(); wx.showToast({ title: '分类已删除', icon: 'success' }); }
      catch (error) { wx.showToast({ title: (error as Error).message, icon: 'none' }); }
    } });
  },
});
