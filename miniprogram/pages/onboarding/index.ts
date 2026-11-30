import { pendingProfile, saveProfile, spaceCovers } from '../../services/profile';
import type { ProfileInput } from '../../services/profile';
import type { Member } from '../../services/api';
import { ApiError, businessAvailable, callApi, completeMutation, errorText, mutationId } from '../../services/api';
import { applySpace, contextEpoch, refreshSession } from '../../services/session';

Page({
  data: { loading: false, available: businessAvailable(), name: '', coverKey: 'house', covers: spaceCovers, profileUser: null as Member | null, profileBusy: false, profileError: '', profilePending: null as ProfileInput | null, busy: false, error: '', pendingRequestId: '', joined: false, active: true, viewEpoch: 0 },
  currentView(viewEpoch: number): boolean { return this.data.active && this.data.viewEpoch === viewEpoch; },
  onHide() { this.setData({ active: false, loading: false, viewEpoch: this.data.viewEpoch + 1, busy: false }); },
  onUnload() { this.onHide(); },
  async onShow() {
    this.setData({ active: true, viewEpoch: this.data.viewEpoch + 1, busy: false });
    const viewEpoch = this.data.viewEpoch;
    if (!businessAvailable()) return;
    this.setData({ loading: true, error: '' });
    try { const session = await refreshSession(); if (this.currentView(viewEpoch)) this.setData({ joined: !!session?.currentSpace, profileUser: session?.user || null, profilePending: pendingProfile(), profileBusy: false }); }
    catch (error) { if (this.currentView(viewEpoch)) this.setData({ error: errorText(error) }); }
    finally { if (this.currentView(viewEpoch)) this.setData({ loading: false }); }
  },
  onNameInput(event: WechatMiniprogram.CustomEvent<{ value: string }>) { if (this.data.busy || this.data.profileBusy || this.data.pendingRequestId) return; this.setData({ name: event.detail.value }); },
  onCoverChange(event: WechatMiniprogram.TouchEvent) { if (this.data.busy || this.data.profileBusy || this.data.pendingRequestId) return; if (spaceCovers.some(item => item.key === event.currentTarget.dataset.key)) this.setData({ coverKey: event.currentTarget.dataset.key }); },
  async onProfileSubmit(event: WechatMiniprogram.CustomEvent<ProfileInput>) {
    if (!this.data.active || this.data.busy || this.data.profileBusy || this.data.loading || this.data.joined) return;
    if (this.data.pendingRequestId) return this.onCreate();
    if (!this.data.name.trim() || Array.from(this.data.name.trim()).length > 30) { this.setData({ error: '请给小窝填写不超过30字的名字。' }); return; }
    const view = this.data.viewEpoch;
    this.setData({ profileBusy: true, profileError: '' });
    try {
      const user = await saveProfile(event.detail, () => this.currentView(view));
      if (user && this.currentView(view)) { this.setData({ profileUser: user, profilePending: null, profileBusy: false }); await this.onCreate(); }
    } catch (error) { if (this.currentView(view)) this.setData({ profileError: errorText(error), profilePending: pendingProfile() }); }
    finally { if (this.currentView(view)) this.setData({ profileBusy: false }); }
  },
  onManage() { if (this.data.active) wx.switchTab({ url: '/pages/us/index' }); },
  async onCreate() {
    if (!businessAvailable() || !this.data.active || this.data.busy || this.data.loading || this.data.joined) return;
    this.setData({ busy: true, error: '' });
    const payload = { name: this.data.name.trim(), coverKey: this.data.coverKey }; const epoch = contextEpoch(); const viewEpoch = this.data.viewEpoch; let requestId = '';
    try {
      requestId = await mutationId('space.create', payload); if (!this.currentView(viewEpoch)) return;
      this.setData({ pendingRequestId: requestId });
      const result = await callApi('space.create', payload, requestId); completeMutation('space.create', requestId);
      const applied = applySpace(result.space, epoch);
      if (applied && this.currentView(viewEpoch)) { this.setData({ joined: true, pendingRequestId: '' }); wx.switchTab({ url: '/pages/us/index' }); }
    } catch (error) {
      const rejected = error instanceof ApiError && !error.uncertain && error.code !== 'PENDING_CHANGED';
      if (rejected) completeMutation('space.create', requestId);
      if (this.currentView(viewEpoch)) this.setData({ error: errorText(error), ...(rejected ? { pendingRequestId: '' } : {}) });
    } finally { if (this.currentView(viewEpoch)) this.setData({ busy: false }); }
  },
});
