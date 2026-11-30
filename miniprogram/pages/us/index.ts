import { avatarSource, pendingProfile, saveProfile, spaceCovers } from '../../services/profile';
import type { ProfileInput } from '../../services/profile';
import { ApiError, callApi, acknowledgeMutation, completeMutation, mutationId, mutationPayload, businessAvailable, errorText, loadErrorText } from '../../services/api';
import type { Anniversary, Member } from '../../services/api';
import { applySpace, leaveSpace, spaceCache, clearSpace, contextEpoch, getSession, ensureSession } from '../../services/session';
import { listAnniversaries, saveAnniversary, deleteAnniversary } from '../../services/anniversaries';
import type { AppOptions } from '../../app';
import type { AnniversaryDraft, PreviewAnniversary, PreviewSpace } from '../../preview/store';
import { anniversaryLabel, todayInShanghai } from '../../utils/date';
import { runtime } from '../../config/runtime';
import { developmentChecksAvailable } from '../../services/cloud-readiness';

const ANNIVERSARY_COVERS = [{ key: 'cat', name: '猫猫' }, { key: 'couple', name: '我们' }, { key: 'picnic', name: '出游' }, { key: 'diary', name: '手账' }, { key: 'cake', name: '蛋糕' }, { key: 'gift', name: '礼物' }, { key: 'balloon', name: '气球' }, { key: 'bouquet', name: '花束' }];

Page({
  data: {
    cloudMode: runtime.mode === 'cloud', anniversaryReady: false, cloudError: '', cloudLoading: false, cloudSpaceId: '', cloudItems: [] as Anniversary[], active: true, viewEpoch: 0, cloudBusy: false, dayAvailable: runtime.mode === 'preview',
    spaceBusy: false, inviteBusy: false, leaveConfirming: false, spaceError: '', spaceVersion: 0, spacePayload: '', canInvite: false, members: [] as (Member & { isSelf: boolean; avatarSrc: string })[], profileEditing: false, profileUser: null as Member | null, profilePending: null as ProfileInput | null, spaceCovers, profileBusy: false, profileError: '',
    noSpace: false, available: false, today: '',
    showCloudCheck: developmentChecksAvailable(),
    space: { name: '', cover: 'cat', subtitle: '', memberNames: [] } as PreviewSpace,
    anniversaries: [] as (PreviewAnniversary & { label: string })[],
    spaceEditing: false, spaceDirty: false, spaceForm: { name: '', cover: 'cat' },
    anniversaryBase: null as Anniversary | null, anniversaryEditing: false, anniversaryDirty: false,
    anniversaryForm: { id: '', name: '', date: '', note: '', cover: 'couple', tone: 'pink' } as AnniversaryDraft,
    covers: ANNIVERSARY_COVERS, coverGroups: [{ title: '我们的日子', items: ANNIVERSARY_COVERS.slice(0, 4) }, { title: '庆祝时刻', items: ANNIVERSARY_COVERS.slice(4) }],
  },
  onHide() { this.setData({ active: false, spaceBusy: false, inviteBusy: false, leaveConfirming: false, cloudLoading: false, cloudBusy: false, viewEpoch: this.data.viewEpoch + 1 }); },
  onUnload() { this.onHide(); },
  onShow() {
    wx.hideShareMenu();
    this.setData({ active: true, profileBusy: false, viewEpoch: this.data.viewEpoch + 1 });
    if (runtime.mode === 'cloud') return this.refreshCloud(); this.refresh(); },
  onPullDownRefresh() { const result = runtime.mode === 'cloud' ? this.refreshCloud(true) : this.refresh(); return Promise.resolve(result).finally(() => wx.stopPullDownRefresh()); },
  onEditProfile(event: WechatMiniprogram.TouchEvent) {
    if (!this.currentSpace() || this.data.spaceBusy || this.data.inviteBusy || this.data.profileBusy || this.data.spaceEditing || !event.currentTarget.dataset.self) return;
    this.setData({ profileEditing: true, profileUser: getSession()?.user || null, profilePending: pendingProfile(), profileError: '' });
  },
  onCancelProfile() { if (!this.data.profileBusy && !pendingProfile()) this.setData({ profileEditing: false, profileError: '' }); },
  async onProfileSubmit(event: WechatMiniprogram.CustomEvent<ProfileInput>) {
    if (!this.currentSpace() || this.data.profileBusy || this.data.spaceBusy || this.data.inviteBusy) return;
    const view = this.data.viewEpoch;
    this.setData({ profileBusy: true, profileError: '' });
    try {
      const user = await saveProfile(event.detail, () => this.data.active && this.data.viewEpoch === view);
      if (!user || !this.data.active || this.data.viewEpoch !== view) return;
      const session = getSession();
      this.setData({ profileEditing: false, profilePending: null, profileUser: user, 'space.subtitle': (session?.currentSpace?.members || []).map(member => member.displayName).join(' · '), 'space.memberNames': (session?.currentSpace?.members || []).map(member => member.displayName), members: (session?.currentSpace?.members || []).map(member => ({ ...member, isSelf: member.id === user.id, avatarSrc: avatarSource(member) })) });
      wx.showToast({ title: '资料已更新', icon: 'none' });
    } catch (error) { if (this.data.active && this.data.viewEpoch === view) this.setData({ profileError: errorText(error), profilePending: pendingProfile() }); }
    finally { if (this.data.active && this.data.viewEpoch === view) this.setData({ profileBusy: false }); }
  },
  onSpaceManagement() { if (getSession()?.currentSpace) return this.refreshCloud(true); wx.navigateTo({ url: '/pages/onboarding/index' }); },
  onCloudCheck() { if (developmentChecksAvailable()) wx.navigateTo({ url: '/pages/cloud-check/index' }); },
  currentCloud(view: number, epoch: number, spaceId: string): boolean { return this.data.active && this.data.viewEpoch === view && contextEpoch() === epoch && getSession()?.currentSpace?.id === spaceId && this.data.cloudSpaceId === spaceId; },
  clearCloud() { this.setData({ anniversaryReady: false, spaceEditing: false, spaceDirty: false, spacePayload: '', spaceError: '', spaceBusy: false, inviteBusy: false, leaveConfirming: false, available: false, canInvite: false, members: [], profileEditing: false, profileUser: null, profilePending: null, cloudSpaceId: '', cloudItems: [], anniversaries: [], anniversaryBase: null, space: { name: '', cover: 'cat', subtitle: '', memberNames: [] }, anniversaryEditing: false, anniversaryDirty: false, anniversaryForm: { id: '', name: '', date: '', note: '', cover: 'couple', tone: 'pink' }, }); },
  async refreshCloud(force = false) {
    if (!this.data.active) return;
    const view = this.data.viewEpoch + 1; this.setData({ viewEpoch: view, cloudLoading: true, noSpace: false, cloudError: '' });
    if (!businessAvailable()) { this.clearCloud(); this.setData({ cloudLoading: false, cloudError: '双人空间还在准备中，请稍后再来。' }); return; }
    const known = getSession()?.currentSpace?.id;
    if (this.data.cloudSpaceId && known !== this.data.cloudSpaceId) this.clearCloud();
    try {
      const session = await ensureSession(force);
      if (!this.data.active || this.data.viewEpoch !== view) return;
      const space = session?.currentSpace;
      if (!space) { this.clearCloud(); this.setData({ noSpace: true, cloudError: '' }); return; }
      if (this.data.cloudSpaceId !== space.id) this.clearCloud();
      const epoch = contextEpoch();
      this.setData({ profileUser: session.user ? { ...session.user } : null, profilePending: pendingProfile() });
      const today = todayInShanghai(Date.now());
      this.setData({ available: true, canInvite: space.canInvite, members: space.members.map(member => ({ ...member, isSelf: member.id === session.user?.id, avatarSrc: avatarSource(member) })), cloudSpaceId: space.id, today, space: { name: space.name, cover: space.coverKey, subtitle: space.members.map(member => member.displayName === '空间成员' ? (member.id === session.user?.id ? '我' : '另一位成员') : member.displayName).join(' · '), memberNames: space.members.map(member => member.displayName) },  });
      const items = await listAnniversaries(space.id, !force);
      if (!this.currentCloud(view, epoch, space.id)) return;
      this.setData({ available: true, anniversaryReady: true, cloudItems: items, anniversaries: items.map(item => ({ ...item, label: anniversaryLabel(item.date, today) })), cloudError: '' });
    } catch (error) {
      if (!this.data.active || this.data.viewEpoch !== view) return;
      if (error instanceof ApiError && error.code === 'FORBIDDEN') { if (this.data.cloudSpaceId) clearSpace(this.data.cloudSpaceId); this.clearCloud(); }
      if (this.data.cloudSpaceId && getSession()?.currentSpace?.id !== this.data.cloudSpaceId) this.clearCloud();
      this.setData({ cloudError: loadErrorText(error, '空间') });
    } finally { if (this.data.active && this.data.viewEpoch === view) this.setData({ cloudLoading: false }); }
  },
  refresh() {
    if (runtime.mode === 'cloud') return this.refreshCloud();
    const store = getApp<AppOptions>().globalData.previewStore;
    if (!store) { this.setData({ available: false }); return; }
    const today = todayInShanghai(Date.now());
    this.setData({ available: true, today, space: store.getSpace(), anniversaries: store.getAnniversaries().map(item => ({ ...item, label: anniversaryLabel(item.date, today) })) });
  },
  currentSpace() { return this.data.active && this.data.available && getSession()?.currentSpace?.id === this.data.cloudSpaceId ? getSession()?.currentSpace : null; },
  async saveCloudSpace() {
    const space = this.currentSpace(); if (!space || !this.data.spaceEditing || this.data.spaceBusy || this.data.profileBusy || this.data.inviteBusy) return;
    const epoch = contextEpoch(), view = this.data.viewEpoch;
    const payload = this.data.spacePayload ? JSON.parse(this.data.spacePayload) : mutationPayload('space.update', { spaceId: space.id, name: this.data.spaceForm.name, coverKey: this.data.spaceForm.cover, expectedVersion: this.data.spaceVersion });
    this.setData({ spaceBusy: true, spaceError: '', spacePayload: JSON.stringify(payload) }); let requestId = '';
    try {
      requestId = await mutationId('space.update', payload); if (!this.currentCloud(view, epoch, space.id)) return;
      const result = await callApi('space.update', payload, requestId);
      if (!this.currentCloud(view, epoch, space.id) || !applySpace(result.space, epoch)) return;
      completeMutation('space.update', requestId);
      this.setData({ space: { name: result.space.name, cover: result.space.coverKey, subtitle: result.space.members.map(member => member.displayName).join(' · '), memberNames: result.space.members.map(member => member.displayName) }, canInvite: result.space.canInvite, members: result.space.members.map(member => ({ ...member, isSelf: member.id === getSession()?.user?.id, avatarSrc: avatarSource(member) })), spaceVersion: result.space.version, spaceEditing: false, spaceDirty: false, spacePayload: '' });
      wx.showToast({ title: '资料已保存', icon: 'none' });
    } catch (error) {
      const rejected = error instanceof ApiError && !error.uncertain && error.code !== 'PENDING_CHANGED'; if (rejected) completeMutation('space.update', requestId);
      if (this.data.active && this.data.viewEpoch === view) this.setData({ spaceError: errorText(error), ...(rejected ? { spacePayload: '' } : {}) });
    } finally { if (this.data.active && this.data.viewEpoch === view) this.setData({ spaceBusy: false }); }
  },
  async prepareInvitation(): Promise<{ token: string; expiresAt: number } | null> {
    const space = this.currentSpace(); if (!space?.canInvite || this.data.spaceBusy || this.data.profileBusy || this.data.inviteBusy) return null;
    const cached = spaceCache[space.id]?.invitation as { token: string; expiresAt: number } | undefined;
    if (cached && cached.expiresAt > Date.now()) return cached;
    const epoch = contextEpoch(), view = this.data.viewEpoch, payload = { spaceId: space.id }; let requestId = '';
    this.setData({ inviteBusy: true, spaceError: '' });
    try {
      requestId = await mutationId('space.invite', payload);
      if (epoch !== contextEpoch() || getSession()?.currentSpace?.id !== space.id || !getSession()?.currentSpace?.canInvite) return null;
      const result = await callApi('space.invite', payload, requestId); completeMutation('space.invite', requestId);
      if (epoch !== contextEpoch() || getSession()?.currentSpace?.id !== space.id || !getSession()?.currentSpace?.canInvite || result.expiresAt <= Date.now()) return null;
      spaceCache[space.id] ||= {}; spaceCache[space.id].invitation = result; return result;
    } catch (error) {
      if (error instanceof ApiError && !error.uncertain && error.code !== 'PENDING_CHANGED') completeMutation('space.invite', requestId);
      if (this.data.active && this.data.viewEpoch === view) this.setData({ spaceError: errorText(error) }); return null;
    } finally { if (this.data.active && this.data.viewEpoch === view) this.setData({ inviteBusy: false }); }
  },
  onShareAppMessage(): WechatMiniprogram.Page.IAsyncCustomShareContent {
    const name = getSession()?.user?.displayName;
    const fallback = { title: name && name !== '空间成员' ? `${name} 邀请你一起记录生活` : '邀请你一起记录我们的小日子', imageUrl: '/assets/pixel/couple.png', path: '/pages/invite/index' };
    const space = this.currentSpace(), epoch = contextEpoch();
    return { ...fallback, promise: this.prepareInvitation().then((invitation: { token: string; expiresAt: number } | null) => invitation && epoch === contextEpoch() && getSession()?.currentSpace?.id === space?.id && getSession()?.currentSpace?.canInvite ? { ...fallback, path: `/pages/invite/index?token=${encodeURIComponent(invitation.token)}` } : fallback) };
  },
  onLeaveSpace() {
    const space = this.currentSpace(); if (!space || this.data.spaceBusy || this.data.profileBusy || this.data.inviteBusy || this.data.leaveConfirming) return;
    const view = this.data.viewEpoch, epoch = contextEpoch(); this.setData({ leaveConfirming: true });
    wx.showModal({ title: '确认退出这个空间？', content: '退出后失去当前空间访问权限，另一位成员可继续使用；最后一人退出后关闭，30天后清理。曾配对的空间不能再邀请新人。', confirmText: '确认退出', success: async result => {
      if (!this.currentCloud(view, epoch, space.id)) return; this.setData({ leaveConfirming: false }); if (!result.confirm) return;
      this.setData({ spaceBusy: true, spaceError: '' });
      try { const requestId = await mutationId('space.leave', { spaceId: space.id }); if (!this.currentCloud(view, epoch, space.id)) return; const status = await leaveSpace(space.id, requestId); if (!this.data.active || this.data.viewEpoch !== view) return; if (status === 'left') { this.clearCloud(); await this.refreshCloud(true); } else this.setData({ spaceError: status === 'unknown' ? '暂时无法确认退出结果，请重试确认。' : '仍在当前空间，可以重试退出。' }); }
      catch (error) { if (this.data.active && this.data.viewEpoch === view) this.setData({ spaceError: errorText(error) }); }
      finally { if (this.data.active && this.data.viewEpoch === view) this.setData({ spaceBusy: false }); }
    }, fail: () => { if (this.data.active && this.data.viewEpoch === view) this.setData({ leaveConfirming: false }); } });
  },
  onEditSpace() {
    if (runtime.mode === 'cloud') { const space = this.currentSpace(); if (!space || this.data.spaceBusy || this.data.inviteBusy || this.data.profileBusy || this.data.spaceEditing || this.data.profileEditing) return; this.setData({ spaceEditing: true, spaceVersion: space.version, spaceDirty: false, spaceError: '', spaceForm: { name: space.name, cover: space.coverKey } }); return; }
    if (this.data.spaceEditing) return;
    this.setData({ spaceEditing: true, spaceDirty: false, spaceForm: { name: this.data.space.name, cover: this.data.space.cover } });
  },
  onSpaceInput(event: WechatMiniprogram.CustomEvent<{ value: string }>) { if (this.data.spaceBusy || this.data.spacePayload) return; this.setData({ 'spaceForm.name': event.detail.value, spaceDirty: true }); },
  onSpaceCover(event: WechatMiniprogram.TouchEvent) { if (this.data.spaceBusy || this.data.spacePayload) return; this.setData({ 'spaceForm.cover': event.currentTarget.dataset.key, spaceDirty: true }); },
  onSaveSpace() {
    if (runtime.mode === 'cloud') return this.saveCloudSpace();
    if (!this.data.spaceEditing) return;
    const store = getApp<AppOptions>().globalData.previewStore;
    if (!store) { wx.showToast({ title: '暂时无法保留修改', icon: 'none' }); return; }
    try {
      store.saveSpace(this.data.spaceForm);
      this.setData({ spaceEditing: false, spaceDirty: false }); this.refresh();
      wx.showToast({ title: '已更新本次预览', icon: 'none' });
    } catch (error) { wx.showToast({ title: (error as Error).message, icon: 'none' }); }
  },
  onCancelSpace() {
    if (this.data.spaceBusy) return;
    if (this.data.spacePayload) { wx.showToast({ title: '请先重试确认上次保存', icon: 'none' }); return; }
    if (!this.data.spaceDirty) { this.setData({ spaceEditing: false }); return; }
    wx.showModal({ title: '放弃这次资料修改？', content: '未提交的空间名称和封面会被清除。', confirmText: '放弃修改', success: result => {
      if (result.confirm) this.setData({ spaceEditing: false, spaceDirty: false });
    } });
  },
  onEditAnniversary(event: WechatMiniprogram.TouchEvent) {
    if (runtime.mode === 'cloud' && (!this.data.available || this.data.cloudBusy || this.data.cloudLoading || this.data.cloudError)) return;
    if (this.data.anniversaryEditing) { wx.showToast({ title: '请先完成或取消当前编辑', icon: 'none' }); return; }
    const id = event.currentTarget.dataset.id as string | undefined;
    const item = this.data.anniversaries.find(value => value.id === id);
    if (id && !item) { this.refresh(); return; }
    const anniversaryForm = item ? { id: item.id, name: item.name, date: item.date, note: item.note, cover: item.cover, tone: item.tone } : { id: '', name: '', date: this.data.today, note: '', cover: 'couple', tone: 'pink' };
    this.setData({ anniversaryEditing: true, anniversaryDirty: false, anniversaryForm, ...(runtime.mode === 'cloud' ? { anniversaryBase: this.data.cloudItems.find(value => value.id === id) || null } : {}) });
  },
  onAnniversaryInput(event: WechatMiniprogram.CustomEvent<{ value: string }>) {
    const field = event.currentTarget.dataset.field as string;
    if (!['name', 'note'].includes(field)) return;
    this.setData({ [`anniversaryForm.${field}`]: event.detail.value, anniversaryDirty: true });
  },
  onAnniversaryDate(event: WechatMiniprogram.CustomEvent<{ value: string }>) { this.setData({ 'anniversaryForm.date': event.detail.value, anniversaryDirty: true }); },
  onAnniversaryCover(event: WechatMiniprogram.TouchEvent) { this.setData({ 'anniversaryForm.cover': event.currentTarget.dataset.key, anniversaryDirty: true }); },
  onAnniversaryTone(event: WechatMiniprogram.TouchEvent) { this.setData({ 'anniversaryForm.tone': event.currentTarget.dataset.tone, anniversaryDirty: true }); },
  onSaveAnniversary() {
    if (runtime.mode === 'cloud') return this.saveCloudAnniversary();
    if (!this.data.anniversaryEditing) return;
    const store = getApp<AppOptions>().globalData.previewStore;
    if (!store) { wx.showToast({ title: '暂时无法保留纪念日', icon: 'none' }); return; }
    try {
      store.saveAnniversary(this.data.anniversaryForm);
      this.setData({ anniversaryEditing: false, anniversaryDirty: false }); this.refresh();
      wx.showToast({ title: '已保留到本次预览', icon: 'none' });
    } catch (error) { wx.showToast({ title: error instanceof RangeError ? '请选择有效的公历日期' : (error as Error).message, icon: 'none' }); }
  },
  async saveCloudAnniversary() {
    if (!this.data.anniversaryEditing || !this.data.available || this.data.cloudBusy || this.data.cloudLoading) return;
    const spaceId = this.data.cloudSpaceId; const epoch = contextEpoch(); const view = this.data.viewEpoch;
    if (!this.currentCloud(view, epoch, spaceId)) { this.clearCloud(); return; }
    const form = this.data.anniversaryForm; const old = form.id ? this.data.anniversaryBase : null;
    if (form.id && !old) return;
    const payload = { spaceId, name: form.name, date: form.date, note: form.note, cover: form.cover, tone: form.tone, order: old ? old.order : Math.max(-1, ...this.data.cloudItems.map(item => item.order)) + 1, ...(old ? { id: old.id, expectedVersion: old.version } : {}) };
    this.setData({ cloudBusy: true, cloudError: '' });
    try {
      await saveAnniversary(payload, () => this.currentCloud(view, epoch, spaceId));
      if (!this.currentCloud(view, epoch, spaceId)) return;
      acknowledgeMutation('anniversary.save', payload);
      this.setData({ anniversaryEditing: false, anniversaryDirty: false, cloudBusy: false });
      await this.refreshCloud();
    } catch (error) { this.cloudMutationError(error, view, epoch, spaceId); }
    finally { if (this.data.active && this.data.viewEpoch === view) this.setData({ cloudBusy: false }); }
  },
  deleteCloudAnniversary(id: string) {
    if (!this.data.available || this.data.cloudBusy || this.data.cloudLoading || this.data.anniversaryEditing) return;
    const item = this.data.cloudItems.find(value => value.id === id); if (!item) return;
    const view = this.data.viewEpoch; const epoch = contextEpoch(); const spaceId = this.data.cloudSpaceId;
    wx.showModal({ title: '移除这个纪念日？', content: `「${item.name}」将从空间和首页轮播中移除。`, confirmText: '移除', success: async result => {
      if (!result.confirm || !this.currentCloud(view, epoch, spaceId) || this.data.cloudBusy) return;
      this.setData({ cloudBusy: true, cloudError: '' });
      try { await deleteAnniversary({ spaceId, id, expectedVersion: item.version }, () => this.currentCloud(view, epoch, spaceId)); if (this.currentCloud(view, epoch, spaceId)) { this.setData({ cloudBusy: false }); await this.refreshCloud(); } }
      catch (error) { this.cloudMutationError(error, view, epoch, spaceId); }
      finally { if (this.data.active && this.data.viewEpoch === view) this.setData({ cloudBusy: false }); }
    } });
  },
  cloudMutationError(error: unknown, view: number, epoch: number, spaceId: string) {
    if (!this.data.active || this.data.viewEpoch !== view) return;
    if (error instanceof ApiError && error.code === 'FORBIDDEN') { clearSpace(spaceId); this.clearCloud(); this.setData({ cloudError: errorText(error) }); return; }
    if (!this.currentCloud(view, epoch, spaceId)) { this.clearCloud(); return; }
    this.setData({ cloudError: error instanceof ApiError && error.code === 'CONFLICT' ? '这个纪念日已变化，请保留输入，取消后重新打开最新内容再编辑。' : errorText(error) });
  },
  onCancelAnniversary() {
    if (this.data.cloudBusy) return;
    if (!this.data.anniversaryDirty) { this.setData({ anniversaryEditing: false }); return; }
    const view = this.data.viewEpoch; const epoch = contextEpoch(); const spaceId = this.data.cloudSpaceId;
    wx.showModal({ title: '放弃这个未提交的纪念日？', content: '已保存的纪念日不会受到影响。', confirmText: '放弃修改', success: result => {
      if (runtime.mode === 'cloud' && !this.currentCloud(view, epoch, spaceId)) return;
      if (result.confirm) this.setData({ anniversaryEditing: false, anniversaryDirty: false });
    } });
  },
  onDeleteAnniversary(event: WechatMiniprogram.TouchEvent) {
    if (runtime.mode === 'cloud') return this.deleteCloudAnniversary(event.currentTarget.dataset.id as string);
    const id = event.currentTarget.dataset.id as string;
    if (this.data.anniversaryEditing && this.data.anniversaryForm.id === id) { wx.showToast({ title: '请先完成或取消当前编辑', icon: 'none' }); return; }
    const item = this.data.anniversaries.find(value => value.id === id);
    wx.showModal({ title: '移除这个纪念日？', content: `「${item?.name || '纪念日'}」将从本次预览和首页轮播中移除。`, confirmText: '移除', success: result => {
      if (!result.confirm) return;
      const store = getApp<AppOptions>().globalData.previewStore;
      if (!store) return;
      try { store.deleteAnniversary(id); this.refresh(); }
      catch (error) { wx.showToast({ title: (error as Error).message, icon: 'none' }); }
    } });
  },
});
