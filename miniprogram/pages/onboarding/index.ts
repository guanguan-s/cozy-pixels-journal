import { ApiError, businessAvailable, callApi, completeMutation, errorText, mutationId } from '../../services/api';
import { applySpace, contextEpoch, refreshSession } from '../../services/session';

Page({
  data: { available: businessAvailable(), name: '', coverKey: 'cat', busy: false, error: '', pendingRequestId: '', joined: false, active: true, viewEpoch: 0 },
  currentView(viewEpoch: number): boolean { return this.data.active && this.data.viewEpoch === viewEpoch; },
  onHide() { this.setData({ active: false, viewEpoch: this.data.viewEpoch + 1, busy: false }); },
  onUnload() { this.onHide(); },
  async onShow() {
    this.setData({ active: true, viewEpoch: this.data.viewEpoch + 1, busy: false });
    const viewEpoch = this.data.viewEpoch;
    if (!businessAvailable()) return;
    try { const session = await refreshSession(); if (this.currentView(viewEpoch)) this.setData({ joined: !!session?.currentSpace }); }
    catch (error) { if (this.currentView(viewEpoch)) this.setData({ error: errorText(error) }); }
  },
  onNameInput(event: WechatMiniprogram.CustomEvent<{ value: string }>) { this.setData({ name: event.detail.value }); },
  onCoverChange(event: WechatMiniprogram.TouchEvent) { if (['cat', 'couple', 'picnic', 'diary'].includes(event.currentTarget.dataset.key)) this.setData({ coverKey: event.currentTarget.dataset.key }); },
  onManage() { if (this.data.active) wx.navigateTo({ url: '/pages/space-settings/index' }); },
  async onCreate() {
    if (!businessAvailable() || !this.data.active || this.data.busy || this.data.joined) return;
    this.setData({ busy: true, error: '' });
    const payload = { name: this.data.name, coverKey: this.data.coverKey }; const epoch = contextEpoch(); const viewEpoch = this.data.viewEpoch; let requestId = '';
    try {
      requestId = await mutationId('space.create', payload); if (!this.currentView(viewEpoch)) return;
      this.setData({ pendingRequestId: requestId });
      const result = await callApi('space.create', payload, requestId); completeMutation('space.create', requestId);
      const applied = applySpace(result.space, epoch);
      if (applied && this.currentView(viewEpoch)) { this.setData({ joined: true, pendingRequestId: '' }); wx.redirectTo({ url: '/pages/space-settings/index' }); }
    } catch (error) {
      const rejected = error instanceof ApiError && !error.uncertain && error.code !== 'PENDING_CHANGED';
      if (rejected) completeMutation('space.create', requestId);
      if (this.currentView(viewEpoch)) this.setData({ error: errorText(error), ...(rejected ? { pendingRequestId: '' } : {}) });
    } finally { if (this.currentView(viewEpoch)) this.setData({ busy: false }); }
  },
});
