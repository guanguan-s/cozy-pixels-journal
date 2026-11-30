import { pendingProfile, saveProfile } from '../../services/profile';
import type { ProfileInput } from '../../services/profile';
import type { Member } from '../../services/api';
import { ApiError, businessAvailable, callApi, completeMutation, errorText, mutationId } from '../../services/api';
import { applySpace, contextEpoch, refreshSession, getSession } from '../../services/session';

Page({
  data: { available: businessAvailable(), token: '', inviterName: '', loading: false, invitationValid: false, profileUser: null as Member | null, profileBusy: false, profileError: '', profilePending: null as ProfileInput | null, busy: false, confirming: false, joined: false, existingSpace: false, alreadyMember: false, error: '', pendingRequestId: '', active: true, viewEpoch: 0 },
  currentView(viewEpoch: number): boolean { return this.data.active && this.data.viewEpoch === viewEpoch; },
  onLoad(options: Record<string, string | undefined>) {
    wx.hideShareMenu(); this.setData({ token: typeof options.token === 'string' ? options.token : '' });
  },
  async onShow() {
    this.setData({ active: true, viewEpoch: this.data.viewEpoch + 1, busy: false, confirming: false, profileBusy: false }); wx.hideShareMenu();
    if (!businessAvailable()) return;
    const view = this.data.viewEpoch;
    this.setData({ loading: true, error: '', existingSpace: false, alreadyMember: false, invitationValid: false, inviterName: '' });
    let hasSpace = false, invitationEpoch = contextEpoch();
    try {
      const session = await refreshSession();
      if (!this.currentView(view)) return;
      this.setData({ profileUser: session?.user || null, profilePending: pendingProfile() });
      if (this.data.joined) return;
      if (this.data.pendingRequestId) { this.setData({ loading: false }); await this.acceptConfirmed(); return; }
      hasSpace = !!session?.currentSpace; invitationEpoch = contextEpoch();
      if (this.data.token) {
        const result = await callApi('space.invitation', { token: this.data.token });
        if (!this.currentView(view)) return;
        if (contextEpoch() !== invitationEpoch) throw new ApiError('CONFLICT');
        this.setData({ inviterName: result.inviterName, invitationValid: !hasSpace && !result.joined, existingSpace: hasSpace, alreadyMember: hasSpace && result.joined === true });
      }
    } catch (error) {
      if (this.currentView(view)) {
        const existing = hasSpace && contextEpoch() === invitationEpoch && error instanceof ApiError && error.code === 'INVITE_INVALID';
        this.setData({ error: existing ? '' : errorText(error), invitationValid: false, existingSpace: existing });
      }
    }
    finally { if (this.currentView(view)) this.setData({ loading: false }); }
  },
  onHide() { this.setData({ active: false, viewEpoch: this.data.viewEpoch + 1, busy: false, confirming: false }); },
  onUnload() { this.onHide(); },
  async onAccept() {
    if (!businessAvailable() || !this.data.active || !this.data.token || this.data.busy || this.data.confirming || this.data.joined || this.data.existingSpace || this.data.loading) return;
    const viewEpoch = this.data.viewEpoch; this.setData({ confirming: true });
    wx.showModal({ title: '确认加入双人空间？', content: '加入后将与对方共享空间内容。已有空间时不能直接加入另一个空间。', confirmText: '确认加入', success: async result => {
      if (!this.currentView(viewEpoch)) return;
      this.setData({ confirming: false }); if (!result.confirm) return;
      await this.acceptConfirmed();
    }, fail: () => { if (this.currentView(viewEpoch)) this.setData({ confirming: false }); } });
  },
  async acceptConfirmed() {
    if (!this.data.active || this.data.busy || this.data.joined || this.data.existingSpace || this.data.loading || !businessAvailable()) return;
    this.setData({ busy: true, error: '' }); const payload = { token: this.data.token }; const epoch = contextEpoch(); const viewEpoch = this.data.viewEpoch; let requestId = '';
    try {
      requestId = this.data.pendingRequestId || await mutationId('space.accept', payload); if (!this.currentView(viewEpoch)) return;
      this.setData({ pendingRequestId: requestId });
      const result = await callApi('space.accept', payload, requestId); completeMutation('space.accept', requestId);
      const applied = applySpace(result.space, epoch);
      const confirmed = applied || (contextEpoch() === epoch && getSession()?.currentSpace?.id === result.space.id);
      if (confirmed && this.currentView(viewEpoch)) { this.setData({ joined: true, token: '', pendingRequestId: '', profileUser: getSession()?.user || null, profilePending: pendingProfile() }); wx.hideShareMenu(); }
    } catch (error) {
      const rejected = error instanceof ApiError && !error.uncertain && error.code !== 'PENDING_CHANGED';
      if (rejected) completeMutation('space.accept', requestId);
      if (this.currentView(viewEpoch)) this.setData({ error: errorText(error), ...(rejected ? { pendingRequestId: '' } : {}) });
    } finally { if (this.currentView(viewEpoch)) this.setData({ busy: false }); }
  },
  async onProfileSubmit(event: WechatMiniprogram.CustomEvent<ProfileInput>) {
    if (!this.data.active || !this.data.joined || this.data.profileBusy || this.data.loading) return;
    const view = this.data.viewEpoch;
    this.setData({ profileBusy: true, profileError: '' });
    try { const user = await saveProfile(event.detail, () => this.currentView(view)); if (user && this.currentView(view)) { this.setData({ profileUser: user, profilePending: null }); this.onManage(); } }
    catch (error) { if (this.currentView(view)) this.setData({ profileError: errorText(error), profilePending: pendingProfile() }); }
    finally { if (this.currentView(view)) this.setData({ profileBusy: false }); }
  },
  onManage() { if (this.data.active) wx.switchTab({ url: '/pages/us/index' }); },
});
