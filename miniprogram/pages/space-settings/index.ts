import { ApiError, businessAvailable, callApi, completeMutation, errorText, mutationId, mutationPayload } from '../../services/api';
import type { SpaceSummary } from '../../services/api';
import { applySpace, contextEpoch, getSession, leaveSpace, refreshSession, spaceCache } from '../../services/session';

Page({
  data: { redirecting: false, currentUserId: '', available: businessAvailable(), valid: false, busy: false, confirming: false, dirty: false, baseVersion: 0, space: null as SpaceSummary | null, name: '', coverKey: 'cat', error: '', token: '', expiresAt: 0, pendingRequestId: '', leaveStatus: '', active: true, viewEpoch: 0 },
  currentView(viewEpoch: number): boolean { return this.data.active && this.data.viewEpoch === viewEpoch; },
  onLoad() { this.setData({ redirecting: true }); wx.hideShareMenu(); wx.switchTab({ url: '/pages/us/index' }); },
  onHide() { this.setData({ active: false, valid: false, busy: false, confirming: false, token: '', expiresAt: 0, ...(!this.data.pendingRequestId ? { dirty: false } : {}), viewEpoch: this.data.viewEpoch + 1 }); wx.hideShareMenu(); },
  onUnload() { this.onHide(); },
  async onShow() {
    if (this.data.redirecting) return;
    this.setData({ active: true, valid: false, busy: false, confirming: false, token: '', expiresAt: 0, viewEpoch: this.data.viewEpoch + 1 }); wx.hideShareMenu();
    if (!businessAvailable()) return;
    const viewEpoch = this.data.viewEpoch;
    try {
      const session = await refreshSession(); if (!this.currentView(viewEpoch)) return;
      const space = session?.currentSpace || null; const changed = this.data.space?.id !== space?.id;
      this.setData({ currentUserId: session?.user?.id || '', valid: !!space, space, error: '', ...(changed || !this.data.dirty ? { name: space?.name || '', coverKey: space?.coverKey || 'cat', baseVersion: space?.version || 0, dirty: false } : {}) });
      if (space?.canInvite) await this.onInvite();
    } catch (error) { if (this.currentView(viewEpoch)) this.setData({ error: errorText(error) }); }
  },
  onResetProfile() {
    if (!businessAvailable() || !this.data.active || this.data.busy || !this.data.space || !this.data.dirty) return;
    if (this.data.pendingRequestId) { this.setData({ error: '上次结果尚未确认，请保留原内容重试保存。' }); return; }
    const view = this.data.viewEpoch; const epoch = contextEpoch(); const spaceId = this.data.space.id;
    wx.showModal({ title: '放弃资料修改？', content: '未提交的名称和封面会清除，重新读取空间最新资料。', confirmText: '重新载入', success: async result => {
      if (!result.confirm || !this.currentView(view) || epoch !== contextEpoch() || getSession()?.currentSpace?.id !== spaceId || this.data.busy) return;
      this.setData({ dirty: false, error: '' }); await this.onShow();
    } });
  },
  onNameInput(event: WechatMiniprogram.CustomEvent<{ value: string }>) { this.setData({ name: event.detail.value, dirty: true, ...(!this.data.dirty ? { baseVersion: this.data.space?.version || 0 } : {}) }); },
  onCoverChange(event: WechatMiniprogram.TouchEvent) { if (['cat', 'couple', 'picnic', 'diary'].includes(event.currentTarget.dataset.key)) this.setData({ coverKey: event.currentTarget.dataset.key, dirty: true, ...(!this.data.dirty ? { baseVersion: this.data.space?.version || 0 } : {}) }); },
  currentTarget(): SpaceSummary | null {
    const space = this.data.space;
    return businessAvailable() && this.data.active && this.data.valid && space && getSession()?.currentSpace?.id === space.id ? space : null;
  },
  async onSave() {
    const space = this.currentTarget(); if (!space || this.data.busy || this.data.confirming) return;
    const payload = mutationPayload('space.update', { spaceId: space.id, name: this.data.name, coverKey: this.data.coverKey, expectedVersion: this.data.baseVersion || space.version });
    const epoch = contextEpoch(); const viewEpoch = this.data.viewEpoch; let requestId = '';
    this.setData({ busy: true, error: '' });
    try {
      requestId = await mutationId('space.update', payload); if (!this.currentView(viewEpoch)) return;
      this.setData({ pendingRequestId: requestId });
      const result = await callApi('space.update', payload, requestId); completeMutation('space.update', requestId);
      const applied = applySpace(result.space, epoch);
      if (applied && this.currentView(viewEpoch)) this.setData({ space: result.space, name: result.space.name, coverKey: result.space.coverKey, baseVersion: result.space.version, dirty: false, pendingRequestId: '' });
    } catch (error) {
      const rejected = error instanceof ApiError && !error.uncertain && error.code !== 'PENDING_CHANGED';
      if (rejected) completeMutation('space.update', requestId);
      if (this.currentView(viewEpoch)) this.setData({ error: errorText(error), ...(rejected ? { pendingRequestId: '' } : {}), ...(error instanceof ApiError && ['CONFLICT', 'FORBIDDEN'].includes(error.code) ? { valid: false } : {}) });
    } finally { if (this.currentView(viewEpoch)) this.setData({ busy: false }); }
  },
  async onInvite() {
    const space = this.currentTarget(); if (!space?.canInvite || this.data.busy || this.data.confirming) return;
    const cached = spaceCache[space.id]?.invitation as { token: string; expiresAt: number } | undefined;
    if (cached && cached.expiresAt > Date.now()) { this.setData({ token: cached.token, expiresAt: cached.expiresAt }); return; }
    const epoch = contextEpoch(); const viewEpoch = this.data.viewEpoch; const payload = { spaceId: space.id }; let requestId = '';
    this.setData({ busy: true, error: '', token: '', expiresAt: 0 }); wx.hideShareMenu();
    try {
      requestId = await mutationId('space.invite', payload); if (!this.currentView(viewEpoch)) return;
      const result = await callApi('space.invite', payload, requestId); completeMutation('space.invite', requestId);
      if (epoch === contextEpoch() && getSession()?.currentSpace?.id === space.id && getSession()?.currentSpace?.canInvite && result.expiresAt > Date.now()) {
        spaceCache[space.id] ||= {};
        spaceCache[space.id].invitation = { token: result.token, expiresAt: result.expiresAt };
        if (this.currentView(viewEpoch) && this.currentTarget()?.id === space.id) this.setData({ token: result.token, expiresAt: result.expiresAt });
      }
    } catch (error) {
      if (error instanceof ApiError && !error.uncertain && error.code !== 'PENDING_CHANGED') completeMutation('space.invite', requestId);
      if (this.currentView(viewEpoch)) this.setData({ error: errorText(error) });
    } finally { if (this.currentView(viewEpoch)) this.setData({ busy: false }); }
  },
  onShareAppMessage(): WechatMiniprogram.Page.ICustomShareContent | WechatMiniprogram.Page.IAsyncCustomShareContent | void {
    if (!this.currentTarget()?.canInvite) return;
    if (!this.data.token || this.data.expiresAt <= Date.now()) {
      const fallback = { title: '我们的小窝', imageUrl: '/assets/pixel/cat.png', path: '/pages/invite/index' };
      return { ...fallback, promise: this.onInvite().then(() => this.data.expiresAt > Date.now() ? this.onShareAppMessage() as WechatMiniprogram.Page.ICustomShareContent || fallback : fallback) };
    }
    const coverKey = this.data.space && ['cat', 'couple', 'picnic', 'diary'].includes(this.data.space.coverKey) ? this.data.space.coverKey : 'cat';
    return { title: '邀请你一起记录我们的小日子', imageUrl: `/assets/pixel/${coverKey}.png`, path: `/pages/invite/index?token=${encodeURIComponent(this.data.token)}` };
  },
  onLeave() {
    const space = this.currentTarget(); if (!space || this.data.busy || this.data.confirming) return;
    const viewEpoch = this.data.viewEpoch; this.setData({ confirming: true });
    wx.showModal({ title: '确认退出这个空间？', content: '退出后立即失去旧空间访问权限，私人修改会被清除。另一人可继续使用；最后一人退出后关闭，30 天后清理。曾配对的旧空间不能再邀请新人。', confirmText: '确认退出', success: async result => {
      if (!this.currentView(viewEpoch)) return;
      this.setData({ confirming: false }); if (!result.confirm || this.currentTarget()?.id !== space.id) return;
      await this.leaveConfirmed(space.id);
    }, fail: () => { if (this.currentView(viewEpoch)) this.setData({ confirming: false }); } });
  },
  async leaveConfirmed(spaceId: string) {
    if (this.data.busy || this.currentTarget()?.id !== spaceId) return;
    const epoch = contextEpoch(); const viewEpoch = this.data.viewEpoch;
    this.setData({ busy: true, error: '', token: '', expiresAt: 0 }); wx.hideShareMenu();
    try {
      const requestId = await mutationId('space.leave', { spaceId }); if (!this.currentView(viewEpoch)) return;
      this.setData({ pendingRequestId: requestId }); const status = await leaveSpace(spaceId, requestId);
      if (!this.currentView(viewEpoch) || this.data.space?.id !== spaceId) return;
      if (status === 'left') {
        this.setData({ valid: false, space: null, name: '', dirty: false, pendingRequestId: '', leaveStatus: '已退出旧空间' });
        await this.onShow();
      } else if (epoch === contextEpoch()) this.setData({ leaveStatus: status === 'unknown' ? '暂时无法确认退出结果，请重试确认。' : '仍在当前空间，可以重试退出。' });
    } catch (error) { if (this.currentView(viewEpoch)) this.setData({ error: errorText(error) }); }
    finally { if (this.currentView(viewEpoch)) this.setData({ busy: false }); }
  },
  onCreate() { if (this.data.active) wx.navigateTo({ url: '/pages/onboarding/index' }); },
});
