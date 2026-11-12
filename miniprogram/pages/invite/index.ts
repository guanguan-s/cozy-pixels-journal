import { ApiError, businessAvailable, callApi, completeMutation, errorText, mutationId } from '../../services/api';
import { applySpace, contextEpoch } from '../../services/session';

Page({
  data: { available: businessAvailable(), token: '', busy: false, confirming: false, joined: false, error: '', pendingRequestId: '', active: true, viewEpoch: 0 },
  currentView(viewEpoch: number): boolean { return this.data.active && this.data.viewEpoch === viewEpoch; },
  onLoad(options: Record<string, string | undefined>) {
    wx.hideShareMenu(); this.setData({ token: typeof options.token === 'string' ? options.token : '' });
  },
  onShow() { this.setData({ active: true, viewEpoch: this.data.viewEpoch + 1, busy: false, confirming: false }); wx.hideShareMenu(); },
  onHide() { this.setData({ active: false, viewEpoch: this.data.viewEpoch + 1, busy: false, confirming: false }); },
  onUnload() { this.onHide(); },
  async onAccept() {
    if (!businessAvailable() || !this.data.active || !this.data.token || this.data.busy || this.data.confirming || this.data.joined) return;
    const viewEpoch = this.data.viewEpoch; this.setData({ confirming: true });
    wx.showModal({ title: '确认加入双人空间？', content: '加入后将与对方共享空间内容。已有空间时不能直接加入另一个空间。', confirmText: '确认加入', success: async result => {
      if (!this.currentView(viewEpoch)) return;
      this.setData({ confirming: false }); if (!result.confirm) return;
      await this.acceptConfirmed();
    }, fail: () => { if (this.currentView(viewEpoch)) this.setData({ confirming: false }); } });
  },
  async acceptConfirmed() {
    if (!this.data.active || this.data.busy || this.data.joined || !businessAvailable()) return;
    this.setData({ busy: true, error: '' }); const payload = { token: this.data.token }; const epoch = contextEpoch(); const viewEpoch = this.data.viewEpoch; let requestId = '';
    try {
      requestId = await mutationId('space.accept', payload); if (!this.currentView(viewEpoch)) return;
      this.setData({ pendingRequestId: requestId });
      const result = await callApi('space.accept', payload, requestId); completeMutation('space.accept', requestId);
      const applied = applySpace(result.space, epoch);
      if (applied && this.currentView(viewEpoch)) { this.setData({ joined: true, token: '', pendingRequestId: '' }); wx.hideShareMenu(); }
    } catch (error) {
      const rejected = error instanceof ApiError && !error.uncertain && error.code !== 'PENDING_CHANGED';
      if (rejected) completeMutation('space.accept', requestId);
      if (this.currentView(viewEpoch)) this.setData({ error: errorText(error), ...(rejected ? { pendingRequestId: '' } : {}) });
    } finally { if (this.currentView(viewEpoch)) this.setData({ busy: false }); }
  },
  onManage() { if (this.data.active) wx.redirectTo({ url: '/pages/space-settings/index' }); },
});
