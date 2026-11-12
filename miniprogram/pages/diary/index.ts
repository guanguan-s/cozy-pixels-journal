import { contentShareCard, prepareContentShare } from '../../services/content-share';
import { photos } from '../../config/photos';
import { choosePhotos, pendingPhotoBatch, resumePhotoBatch, recoverPhotoBatch, readPhoto, cancelPhotoBatch, skipPhotoBatchItem, retryPhotoReview } from '../../services/photos';
import type { PhotoProgress } from '../../services/photos';
import { purgePhotoFiles } from '../../services/photo-files';
import { runtime } from '../../config/runtime';
import { ApiError, acknowledgeMutation, errorText, loadErrorText } from '../../services/api';
import type { CloudDiaryEntry, ContentShareMeta } from '../../services/api';
import { activityContext, currentActivity } from '../../services/activities';
import { listDiary, mutateDiary } from '../../services/diary';
import { getSession, spaceCache } from '../../services/session';
import type { AppOptions } from '../../app';
import type { DiaryEntry } from '../../preview/diary';
import { STICKERS } from '../../preview/diary';
import { formatDayHeading } from '../../utils/date';

type DisplayEntry = (Omit<DiaryEntry, 'kind'> & { kind: 'text' | 'sticker' | 'photo'; mediaId?: string; photoStatus?: string; photoPath?: string; photoMessage?: string }) & { stickerAsset: string; stickerName: string; hasDraft: boolean; authorAsset: string };

Page({
  data: {
    photosEnabled: photos.enabled, photoProgress: null as PhotoProgress | null, photoProgressText: '', photoPending: false, photoPaths: {} as Record<string, string>, photoReadErrors: {} as Record<string, string>,
    cloudMode: runtime.mode === 'cloud', active: true, viewEpoch: 0, editorEpoch: 0, cloudSpaceId: '', cloudEpoch: 0, loading: false, cloudEntries: [] as CloudDiaryEntry[], recoverableDrafts: [] as { key: string }[], baseVersion: 0, pendingPayload: '', retrying: false, pendingDelete: '',
    shareMeta: null as ContentShareMeta | null, shareError: '',
    available: false, invalid: false, date: '', heading: '', spaceName: '', entries: [] as DisplayEntry[],
    sheet: '' as '' | 'text' | 'stickers', editingId: '', beforeEntryId: null as string | null,
    textDraft: '', selectedSticker: 'cat', stickers: STICKERS, busy: false, error: '',
    draftCount: 0, textCount: 0,
  },
  onLoad(query: Record<string, string | undefined>) {
    wx.hideShareMenu();
    const date = query.date || '';
    try { this.setData({ date, heading: formatDayHeading(date) }); }
    catch { this.setData({ invalid: true }); }
  },
  onShow() { this.setData({ active: true }); return this.refresh(); },
  onHide() { if (runtime.mode === 'cloud') { purgePhotoFiles(this.data.cloudSpaceId); this.setData({ photoPaths: {}, photoReadErrors: {}, photoProgress: null, photoProgressText: '', shareMeta: null, active: false, busy: false, loading: false, viewEpoch: this.data.viewEpoch + 1 }); this.renderCloudEntries(); } wx.hideShareMenu(); },
  onUnload() { this.onHide(); },
  onPullDownRefresh() { this.refresh(); wx.stopPullDownRefresh(); },
  async prepareShare() {
    const { cloudSpaceId: spaceId, cloudEpoch: epoch, viewEpoch: view } = this.data, date = this.data.date;
    this.setData({ shareMeta: null, shareError: '' }); wx.hideShareMenu();
    if (runtime.mode !== 'cloud' || !this.data.active || !this.data.cloudEntries.length || !currentActivity(spaceId, epoch)) return;
    try {
      const meta = await prepareContentShare({ spaceId, kind: 'diary', date });
      if (!this.currentCloud(view, epoch, spaceId) || this.data.date !== date) return;
      this.setData({ shareMeta: meta }); if (meta.canShare) wx.showShareMenu({ menus: ['shareAppMessage'] });
    } catch (error) { if (this.data.active && this.data.viewEpoch === view) this.setData({ shareError: '分享暂不可用，可稍后重试。' }); }
  },
  onShareAppMessage() {
    const meta = this.data.active && this.data.available && !this.data.loading && !this.data.sheet && !this.data.busy && !this.data.retrying && !this.data.pendingDelete && this.data.cloudEntries.length > 0 && currentActivity(this.data.cloudSpaceId, this.data.cloudEpoch) ? this.data.shareMeta : null;
    return contentShareCard(meta);
  },
  clearCloud() { purgePhotoFiles(this.data.cloudSpaceId); this.setData({ photoPaths: {}, photoReadErrors: {}, photoPending: false, photoProgress: null, photoProgressText: '', shareMeta: null, shareError: '', available: false, cloudSpaceId: '', cloudEntries: [], entries: [], recoverableDrafts: [], sheet: '', editingId: '', textDraft: '', beforeEntryId: null, selectedSticker: 'cat', baseVersion: 0, pendingPayload: '', retrying: false, pendingDelete: '', busy: false, draftCount: 0, textCount: 0, spaceName: '' }); },
  currentCloud(view: number, epoch: number, spaceId: string): boolean { return this.data.active && this.data.viewEpoch === view && this.data.cloudSpaceId === spaceId && currentActivity(spaceId, epoch); },
  async refreshCloud() {
    if (this.data.invalid || !this.data.date || !this.data.active) return;
    purgePhotoFiles(this.data.cloudSpaceId); this.setData({ photoPaths: {}, photoReadErrors: {} });
    const view = this.data.viewEpoch + 1; this.setData({ viewEpoch: view, shareMeta: null, shareError: '', loading: true, busy: false, error: '' });
    if (this.data.cloudSpaceId && getSession()?.currentSpace?.id !== this.data.cloudSpaceId) this.clearCloud();
    try {
      const { spaceId, epoch } = await activityContext();
      if (!this.data.active || this.data.viewEpoch !== view) return;
      if (this.data.cloudSpaceId && this.data.cloudSpaceId !== spaceId) this.clearCloud();
      this.setData({ cloudSpaceId: spaceId, cloudEpoch: epoch, spaceName: getSession()?.currentSpace?.name || '' });
      const entries = await listDiary(spaceId, this.data.date);
      if (!this.currentCloud(view, epoch, spaceId)) { if (this.data.active && this.data.viewEpoch === view && getSession()?.currentSpace?.id !== spaceId) this.clearCloud(); return; }
      this.setData({ available: true, cloudEntries: entries }); this.renderCloudEntries();
      const drafts = spaceCache[spaceId]?.drafts, raw = drafts?.[`diary:${this.data.date}:active`];
      if (raw) this.restoreCloudEditor(raw);
      this.setData({ pendingDelete: drafts?.[`diary:${this.data.date}:delete`] || '' });
      this.setData({ loading: false, photoPending: pendingPhotoBatch(spaceId, this.data.date) });
      if (photos.enabled && this.data.photoPending) {
        try {
          const states = await recoverPhotoBatch(spaceId, this.data.date, () => this.currentCloud(view, epoch, spaceId));
          if (this.currentCloud(view, epoch, spaceId) && states.some(state => ['unknown','uploading'].includes(state.uploadState))) this.setData({ error: new ApiError('PHOTO_UNCERTAIN').message });
        } catch (error) { if (this.currentCloud(view, epoch, spaceId)) this.setData({ error: loadErrorText(error, '日记') }); }
      }
      await this.loadApprovedPhotos(view, epoch, spaceId);
      if (this.currentCloud(view, epoch, spaceId)) await this.prepareShare();
    } catch (error) { if (this.data.active && this.data.viewEpoch === view) { if (this.data.cloudSpaceId && getSession()?.currentSpace?.id !== this.data.cloudSpaceId) this.clearCloud(); this.setData({ error: loadErrorText(error, '日记') }); } }
    finally { if (this.data.active && this.data.viewEpoch === view) this.setData({ loading: false }); }
  },
  renderCloudEntries() {
    const drafts = spaceCache[this.data.cloudSpaceId]?.drafts || {}, prefix = `diary:${this.data.date}:draft:`;
    const recoverableDrafts = Object.keys(drafts).filter(key => { if (!key.startsWith(prefix)) return false; const draft = JSON.parse(drafts[key]) as { id: string; pendingPayload: string }; return !!draft.id && !draft.pendingPayload && !this.data.cloudEntries.some(entry => entry.id === draft.id); }).map(key => ({ key }));
    this.setData({ recoverableDrafts, entries: this.data.cloudEntries.map(entry => {
      const sticker = STICKERS.find(item => item.key === entry.stickerKey);
      const photoMessage = this.data.photoReadErrors[entry.id] || (entry.photoStatus === 'rejected' ? '照片未通过检查' : entry.photoStatus === 'error' ? '照片检查暂不可用' : entry.photoStatus === 'approved' ? (photos.enabled ? '正在读取照片' : '照片功能还在准备中') : '照片正在检查中');
      return { ...entry, photoPath: this.data.photoPaths[entry.id] || '', photoMessage, authorAsset: entry.authorAvatarKey, stickerAsset: sticker?.asset || '', stickerName: sticker?.name || '', hasDraft: drafts[prefix + entry.id] !== undefined };
    }), draftCount: Object.keys(drafts).filter(key => key.startsWith(prefix)).length });
  },
  onRecoverCloudDraft(event: WechatMiniprogram.TouchEvent) {
    if (this.data.busy || this.data.loading || this.data.retrying || this.data.pendingDelete || getSession()?.currentSpace?.id !== this.data.cloudSpaceId) return;
    const key = event.currentTarget.dataset.key as string;
    if (!this.data.recoverableDrafts.some(draft => draft.key === key)) return;
    const drafts = spaceCache[this.data.cloudSpaceId]?.drafts; if (!drafts?.[key]) return;
    const draft = JSON.parse(drafts[key]) as { sheet: 'text' | 'stickers'; pendingPayload: string; id: string; version: number; before: string | null };
    const newKey = this.cloudDraftKey('', draft.sheet);
    if (drafts[newKey]) { wx.showToast({ title: '请先处理已有的新增草稿', icon: 'none' }); return; }
    const raw = JSON.stringify({ ...draft, id: '', version: 0, before: null, pendingPayload: '' });
    delete drafts[key]; this.restoreCloudEditor(raw); this.setData({ error: '', editorEpoch: this.data.editorEpoch + 1 }); this.keepCloudEditor(); this.renderCloudEntries();
  },
  cloudDraftKey(id?: string, sheet?: string): string { id = id === undefined ? this.data.editingId : id; sheet = sheet === undefined ? this.data.sheet : sheet; return `diary:${this.data.date}:draft:${id || (sheet === 'stickers' ? 'sticker-new' : 'new')}`; },
  restoreCloudEditor(raw: string) {
    const draft = JSON.parse(raw) as { sheet: 'text' | 'stickers'; id: string; text: string; sticker: string; before: string | null; version: number; pendingPayload: string };
    this.setData({ sheet: draft.sheet, editingId: draft.id, textDraft: draft.text, textCount: Array.from(draft.text).length, selectedSticker: draft.sticker, beforeEntryId: draft.before, baseVersion: draft.version, pendingPayload: draft.pendingPayload, retrying: !!draft.pendingPayload });
  },
  keepCloudEditor() {
    const cache = spaceCache[this.data.cloudSpaceId];
    if (!cache || !this.data.sheet || getSession()?.currentSpace?.id !== this.data.cloudSpaceId) return;
    cache.drafts = cache.drafts || {};
    const raw = JSON.stringify({ sheet: this.data.sheet, id: this.data.editingId, text: this.data.textDraft, sticker: this.data.selectedSticker, before: this.data.beforeEntryId, version: this.data.baseVersion, pendingPayload: this.data.pendingPayload });
    cache.drafts[this.cloudDraftKey()] = raw; cache.drafts[`diary:${this.data.date}:active`] = raw;
    wx.enableAlertBeforeUnload({ message: '未提交内容仅保留本次运行，重启后清空。' });
  },
  openCloudEditor(sheet: 'text' | 'stickers', id = '', before: string | null = null) {
    if (!this.data.available || this.data.busy || this.data.loading || this.data.retrying || this.data.pendingDelete || getSession()?.currentSpace?.id !== this.data.cloudSpaceId) return;
    const entry = id ? this.data.cloudEntries.find(item => item.id === id) : null;
    if (id && (!entry || !entry.canEdit || (sheet === 'text' ? entry.kind !== 'text' : entry.kind !== 'sticker'))) return;
    const raw = spaceCache[this.data.cloudSpaceId]?.drafts?.[this.cloudDraftKey(id, sheet)];
    this.setData({ sheet, editingId: id, beforeEntryId: before, selectedSticker: entry?.stickerKey || 'cat', textDraft: entry?.text || '', textCount: Array.from(entry?.text || '').length, baseVersion: entry?.version || 0, pendingPayload: '', retrying: false, error: '', editorEpoch: this.data.editorEpoch + 1 });
    if (raw) { this.restoreCloudEditor(raw); if (!id && sheet === 'stickers' && !this.data.retrying) this.setData({ beforeEntryId: before }); }
    this.keepCloudEditor();
  },
  async saveCloud(kind: 'text' | 'sticker') {
    const { cloudSpaceId: spaceId, cloudEpoch: epoch, viewEpoch: view, editorEpoch: editor } = this.data;
    if (!this.data.available || this.data.busy || this.data.pendingDelete || this.data.sheet !== (kind === 'text' ? 'text' : 'stickers') || !this.currentCloud(view, epoch, spaceId)) return;
    const action = this.data.editingId ? 'diary.update' : 'diary.add';
    const payload = this.data.pendingPayload ? JSON.parse(this.data.pendingPayload) as Record<string, unknown> : { spaceId, date: this.data.date, kind, ...(kind === 'text' ? { text: this.data.textDraft.trim() } : { stickerKey: this.data.selectedSticker }), ...(this.data.editingId ? { id: this.data.editingId, expectedVersion: this.data.baseVersion } : (this.data.beforeEntryId ? { beforeEntryId: this.data.beforeEntryId } : {})) };
    const key = this.cloudDraftKey(); this.setData({ busy: true, pendingPayload: JSON.stringify(payload), retrying: true, error: '' }); this.keepCloudEditor();
    try {
      await mutateDiary(action, payload, () => this.currentCloud(view, epoch, spaceId) && this.data.editorEpoch === editor);
      if (!this.currentCloud(view, epoch, spaceId) || this.data.editorEpoch !== editor) { if (this.data.active && this.data.viewEpoch === view && getSession()?.currentSpace?.id !== spaceId) this.clearCloud(); return; }
      acknowledgeMutation(action, payload); const drafts = spaceCache[spaceId]?.drafts; if (drafts) { delete drafts[key]; delete drafts[`diary:${this.data.date}:active`]; }
      this.setData({ sheet: '', textDraft: '', pendingPayload: '', retrying: false, busy: false, editorEpoch: editor + 1 }); wx.disableAlertBeforeUnload(); wx.showToast({ title: '已保存', icon: 'none' }); return this.refreshCloud();
    } catch (error) {
      if (!this.data.active || this.data.viewEpoch !== view || this.data.editorEpoch !== editor) return;
      if (getSession()?.currentSpace?.id !== spaceId) { this.clearCloud(); return; }
      if (error instanceof ApiError && !error.uncertain && error.code !== 'PENDING_CHANGED') { this.setData({ pendingPayload: '', retrying: false }); this.keepCloudEditor(); }
      this.setData({ error: errorText(error) });
    } finally { if (this.data.active && this.data.viewEpoch === view) this.setData({ busy: false }); }
  },
  confirmCloudDelete(id: string) {
    if (this.data.busy || this.data.retrying || this.data.pendingDelete) return;
    const entry = this.data.cloudEntries.find(item => item.id === id); if (!entry?.canEdit) return;
    const view = this.data.viewEpoch, epoch = this.data.cloudEpoch, spaceId = this.data.cloudSpaceId;
    wx.showModal({ title: '移除自己的这条记录？', content: '其他条目和对方的内容会保留。', confirmText: '移除记录', success: async result => {
      if (!result.confirm || !this.currentCloud(view, epoch, spaceId)) return;
      return this.deleteCloud({ spaceId, date: this.data.date, id, expectedVersion: entry.version });
    } });
  },
  async deleteCloud(payload: Record<string, unknown>) {
    const { cloudSpaceId: spaceId, cloudEpoch: epoch, viewEpoch: view } = this.data;
    if (this.data.busy || !this.currentCloud(view, epoch, spaceId)) return;
    const cache = spaceCache[spaceId]; if (!cache) return; cache.drafts = cache.drafts || {};
    const pending = JSON.stringify(payload); cache.drafts[`diary:${this.data.date}:delete`] = pending; this.setData({ busy: true, pendingDelete: pending, error: '' });
    try {
      await mutateDiary('diary.delete', payload, () => this.currentCloud(view, epoch, spaceId));
      if (!this.currentCloud(view, epoch, spaceId)) { if (this.data.active && this.data.viewEpoch === view && getSession()?.currentSpace?.id !== spaceId) this.clearCloud(); return; }
      acknowledgeMutation('diary.delete', payload); delete cache.drafts[`diary:${this.data.date}:delete`]; delete cache.drafts[this.cloudDraftKey(String(payload.id))];
      if (this.data.editingId === payload.id) { delete cache.drafts[`diary:${this.data.date}:active`]; this.setData({ sheet: '', textDraft: '', editingId: '', editorEpoch: this.data.editorEpoch + 1 }); }
      this.setData({ pendingDelete: '', busy: false }); return this.refreshCloud();
    } catch (error) {
      if (!this.data.active || this.data.viewEpoch !== view) return;
      if (getSession()?.currentSpace?.id !== spaceId) { this.clearCloud(); return; }
      if (error instanceof ApiError && !error.uncertain && error.code !== 'PENDING_CHANGED') { delete cache.drafts[`diary:${this.data.date}:delete`]; this.setData({ pendingDelete: '' }); }
      this.setData({ error: errorText(error) });
    } finally { if (this.data.active && this.data.viewEpoch === view) this.setData({ busy: false }); }
  },
  onRetryDelete() { if (this.data.pendingDelete) return this.deleteCloud(JSON.parse(this.data.pendingDelete) as Record<string, unknown>); },
  onReloadCloudEntry() {
    if (!this.data.editingId || this.data.busy || this.data.retrying) return;
    const id = this.data.editingId, view = this.data.viewEpoch, editor = this.data.editorEpoch, spaceId = this.data.cloudSpaceId, epoch = this.data.cloudEpoch;
    wx.showModal({ title: '放弃草稿并载入最新记录？', content: '未提交的修改会丢弃。', confirmText: '载入最新', success: async result => {
      if (!result.confirm || !this.currentCloud(view, epoch, spaceId) || this.data.editorEpoch !== editor) return;
      const drafts = spaceCache[spaceId]?.drafts; if (drafts) { delete drafts[this.cloudDraftKey()]; delete drafts[`diary:${this.data.date}:active`]; }
      this.setData({ sheet: '', textDraft: '', editorEpoch: editor + 1 }); const reloadView = this.data.viewEpoch + 1; await this.refreshCloud();
      if (this.data.active && this.data.viewEpoch === reloadView && this.data.editorEpoch === editor + 1 && !this.data.error && this.data.cloudSpaceId === spaceId && this.data.available) { const entry = this.data.cloudEntries.find(row => row.id === id); if (entry?.canEdit) this.openCloudEditor(entry.kind === 'text' ? 'text' : 'stickers', id); }
    } });
  },
  draftKey(id?: string) {
    const target = id === undefined ? this.data.editingId : id;
    return `${this.data.date}:${target || 'new'}`;
  },
  refresh() {
    if (runtime.mode === 'cloud') return this.refreshCloud();
    const app = getApp<AppOptions>();
    const store = app.globalData.previewStore;
    if (!store || this.data.invalid || !this.data.date) { this.setData({ available: false }); return; }
    const entries = store.diary.list(this.data.date).map(entry => {
      const sticker = STICKERS.find(item => item.key === entry.stickerKey);
      return { ...entry, authorAsset: entry.authorId, stickerAsset: sticker?.asset || '', stickerName: sticker?.name || '', hasDraft: app.globalData.diaryDrafts[this.draftKey(entry.id)] !== undefined };
    });
    const draftCount = Object.keys(app.globalData.diaryDrafts).filter(key => key.startsWith(`${this.data.date}:`)).length;
    this.setData({ available: true, spaceName: store.getSpace().name, entries, draftCount });
  },
  showText(id = '') {
    if (runtime.mode === 'cloud') { this.openCloudEditor('text', id); return; }
    const app = getApp<AppOptions>();
    const entry = this.data.entries.find(item => item.id === id);
    if (id && (!entry || !entry.canEdit || entry.kind !== 'text')) return;
    const draft = app.globalData.diaryDrafts[this.draftKey(id)];
    const textDraft = draft !== undefined ? draft : entry?.text || '';
    this.setData({ sheet: 'text', editingId: id, beforeEntryId: null, textDraft, textCount: Array.from(textDraft).length, error: '' });
    if (draft !== undefined) wx.showToast({ title: '已恢复本次运行的草稿', icon: 'none' });
  },
  onOpenText() { this.showText(); },
  onInput(event: WechatMiniprogram.CustomEvent<{ value: string }>) {
    if (this.data.busy || this.data.retrying) return;
    const textDraft = event.detail.value;
    if (runtime.mode === 'cloud') { this.setData({ textDraft, textCount: Array.from(textDraft).length, error: '' }); this.keepCloudEditor(); return; }
    getApp<AppOptions>().globalData.diaryDrafts[this.draftKey()] = textDraft;
    this.setData({ textDraft, textCount: Array.from(textDraft).length, error: '' });
    wx.enableAlertBeforeUnload({ message: '尚未提交的文字会在本次运行中保留，重启后清空。' });
  },
  onCloseSheet() {
    if (this.data.busy || this.data.retrying) return;
    if (runtime.mode === 'cloud') { const drafts = spaceCache[this.data.cloudSpaceId]?.drafts; if (drafts) delete drafts[`diary:${this.data.date}:active`]; this.setData({ sheet: '', error: '', editorEpoch: this.data.editorEpoch + 1 }); this.renderCloudEntries(); return; }
    this.setData({ sheet: '', error: '' }); this.refresh();
  },
  onSheetTap() {},
  onOpenStickers(event: WechatMiniprogram.TouchEvent) {
    const beforeEntryId = event.currentTarget.dataset.before || null;
    if (runtime.mode === 'cloud') { this.openCloudEditor('stickers', '', beforeEntryId); return; }
    this.setData({ sheet: 'stickers', editingId: '', beforeEntryId, selectedSticker: 'cat', error: '' });
  },
  onChooseSticker(event: WechatMiniprogram.TouchEvent) { if (this.data.busy || this.data.retrying) return; this.setData({ selectedSticker: event.currentTarget.dataset.key, error: '' }); if (runtime.mode === 'cloud') this.keepCloudEditor(); },
  onEdit(event: WechatMiniprogram.TouchEvent) {
    const id = event.currentTarget.dataset.id as string;
    const entry = this.data.entries.find(item => item.id === id);
    if (!entry?.canEdit) return;
    if (entry.kind === 'photo') { return this.onPhoto(event); }
    if (runtime.mode === 'cloud') { this.openCloudEditor(entry.kind === 'text' ? 'text' : 'stickers', id); return; }
    if (entry.kind === 'text') this.showText(id);
    else this.setData({ sheet: 'stickers', editingId: id, beforeEntryId: null, selectedSticker: entry.stickerKey || 'cat', error: '' });
  },
  onSaveText() {
    if (runtime.mode === 'cloud') return this.saveCloud('text');
    if (this.data.busy || this.data.sheet !== 'text') return;
    const app = getApp<AppOptions>(); const store = app.globalData.previewStore;
    if (!store) { this.setData({ error: '暂时无法保留这段文字' }); return; }
    this.setData({ busy: true });
    try {
      if (this.data.editingId) store.diary.update({ date: this.data.date, id: this.data.editingId, text: this.data.textDraft });
      else store.diary.add({ date: this.data.date, kind: 'text', text: this.data.textDraft });
      delete app.globalData.diaryDrafts[this.draftKey()];
      this.setData({ sheet: '', textDraft: '', error: '' });
      wx.disableAlertBeforeUnload(); this.refresh();
      wx.showToast({ title: '已保留到本次预览', icon: 'none' });
    } catch (error) { this.setData({ error: (error as Error).message }); }
    finally { this.setData({ busy: false }); }
  },
  onSaveSticker() {
    if (runtime.mode === 'cloud') return this.saveCloud('sticker');
    if (this.data.busy || this.data.sheet !== 'stickers') return;
    const store = getApp<AppOptions>().globalData.previewStore;
    if (!store) { this.setData({ error: '暂时无法保留贴纸' }); return; }
    this.setData({ busy: true });
    try {
      if (this.data.editingId) store.diary.update({ date: this.data.date, id: this.data.editingId, stickerKey: this.data.selectedSticker });
      else store.diary.add({ date: this.data.date, kind: 'sticker', stickerKey: this.data.selectedSticker, beforeEntryId: this.data.beforeEntryId });
      this.setData({ sheet: '', error: '' }); this.refresh();
      wx.showToast({ title: '贴好啦 · 本次预览', icon: 'none' });
    } catch (error) { this.setData({ error: (error as Error).message }); }
    finally { this.setData({ busy: false }); }
  },
  onDelete(event: WechatMiniprogram.TouchEvent) {
    const id = event.currentTarget.dataset.id as string;
    if (runtime.mode === 'cloud') { this.confirmCloudDelete(id); return; }
    if (!this.data.entries.find(item => item.id === id)?.canEdit) return;
    wx.showModal({ title: '移除自己的这条记录？', content: '其他条目和对方的内容会保留。此处只修改本次预览，重启会重置。', confirmText: '移除记录', success: result => {
      if (!result.confirm) return;
      const app = getApp<AppOptions>(); const store = app.globalData.previewStore;
      if (!store) return;
      try { store.diary.remove({ date: this.data.date, id }); delete app.globalData.diaryDrafts[this.draftKey(id)]; this.refresh(); }
      catch (error) { wx.showToast({ title: (error as Error).message, icon: 'none' }); }
    } });
  },
  onPhotoImageError(event: WechatMiniprogram.TouchEvent) {
    const { id, path } = event.currentTarget.dataset;
    if (!this.data.active || typeof id !== 'string' || !path || this.data.photoPaths[id] !== path) return;
    const photoPaths = { ...this.data.photoPaths }; delete photoPaths[id];
    this.setData({ photoPaths, photoReadErrors: { ...this.data.photoReadErrors, [id]: '照片显示失败，请刷新重试' } }); this.renderCloudEntries();
  },
  async loadApprovedPhotos(view: number, epoch: number, spaceId: string) {
    if (!photos.enabled) return;
    for (const entry of this.data.cloudEntries) {
      if (!this.currentCloud(view, epoch, spaceId)) return;
      if (entry.kind !== 'photo' || entry.photoStatus !== 'approved' || !entry.mediaId) continue;
      try {
        const path = await readPhoto(spaceId, entry.mediaId, () => this.currentCloud(view, epoch, spaceId));
        if (!path || !this.currentCloud(view, epoch, spaceId)) return;
        this.setData({ photoPaths: { ...this.data.photoPaths, [entry.id]: path } }); this.renderCloudEntries();
      } catch (error) {
        if (!this.currentCloud(view, epoch, spaceId)) return;
        this.setData({ photoReadErrors: { ...this.data.photoReadErrors, [entry.id]: error instanceof ApiError && error.code === 'PHOTO_NOT_READY' ? '照片暂不可查看，请刷新状态' : '照片读取失败，请刷新重试' } }); this.renderCloudEntries();
      }
    }
  },
  reportPhotoProgress(view: number, epoch: number, spaceId: string, progress: PhotoProgress) {
    if (!this.currentCloud(view, epoch, spaceId)) return;
    const labels = { preparing: '正在准备', uploading: '正在上传', uploaded: '已上传，等待保存', saving: '正在保存', saved: '已保存，等待审核' };
    this.setData({ photoProgress: progress, photoProgressText: `第${progress.index}张 / 共${progress.total}张：${labels[progress.stage]}` });
  },
  async onRetryPhotoReview(event: WechatMiniprogram.TouchEvent) {
    if (!photos.enabled || runtime.mode !== 'cloud' || !this.data.available || this.data.busy || this.data.loading || this.data.sheet || this.data.retrying || this.data.pendingDelete) return;
    const { cloudSpaceId: spaceId, cloudEpoch: epoch, viewEpoch: view } = this.data;
    if (!this.currentCloud(view, epoch, spaceId)) return;
    const entry = this.data.cloudEntries.find(item => item.id === event.currentTarget.dataset.id);
    if (!entry || entry.kind !== 'photo' || !entry.canEdit || !entry.canRetryReview) return;
    this.setData({ busy: true, error: '', shareMeta: null }); wx.hideShareMenu();
    try {
      await retryPhotoReview(spaceId, entry, () => this.currentCloud(view, epoch, spaceId));
      if (!this.currentCloud(view, epoch, spaceId)) return;
      this.setData({ busy: false }); await this.refreshCloud();
    } catch (error) { if (this.currentCloud(view, epoch, spaceId)) this.setData({ busy: false, error: errorText(error) }); }
  },
  onPhoto(event?: WechatMiniprogram.TouchEvent) { return this.runPhotoBatch(event, false); },
  onResumePhotos() { return this.runPhotoBatch(undefined, true); },
  async runPhotoBatch(event?: WechatMiniprogram.TouchEvent, resume = false) {
    if (!photos.enabled) { wx.showToast({ title: '照片功能还在准备中', icon: 'none' }); return; }
    if (runtime.mode !== 'cloud' || !this.data.available || !this.data.active || this.data.busy || this.data.loading || this.data.sheet || this.data.retrying || this.data.pendingDelete) return;
    const { cloudSpaceId: spaceId, cloudEpoch: epoch, viewEpoch: view } = this.data;
    if (!this.currentCloud(view, epoch, spaceId)) return;
    const entryId = event?.currentTarget?.dataset?.id as string | undefined;
    const entry = entryId ? this.data.cloudEntries.find(item => item.id === entryId) : undefined;
    if (entryId && (!entry || !entry.canEdit || entry.kind !== 'photo')) return;
    const pending = pendingPhotoBatch(spaceId, this.data.date);
    if (pending && !resume) { this.setData({ error: '请先处理未完成的照片批次，再操作其他照片。' }); return; }
    if (resume && !pending) return;
    this.setData({ busy: true, error: '', shareMeta: null }); wx.hideShareMenu();
    const progress = (value: PhotoProgress) => this.reportPhotoProgress(view, epoch, spaceId, value);
    let failure = '';
    try {
      if (!resume) await choosePhotos(spaceId, this.data.date, entry ? { entryId: entry.id, expectedVersion: entry.version } : undefined, () => this.currentCloud(view, epoch, spaceId), progress);
      if (!this.currentCloud(view, epoch, spaceId)) return;
      await resumePhotoBatch(spaceId, this.data.date, () => this.currentCloud(view, epoch, spaceId), value => this.reportPhotoProgress(view, epoch, spaceId, value));
    } catch (error) { failure = errorText(error); }
    if (!this.currentCloud(view, epoch, spaceId)) return;
    this.setData({ busy: false }); await this.refreshCloud();
    if (this.data.active && this.data.cloudSpaceId === spaceId && failure) this.setData({ error: failure });
  },
  async onSkipPhoto() {
    if (!photos.enabled || this.data.busy || this.data.loading || !this.data.photoPending) return;
    const { cloudSpaceId: spaceId, cloudEpoch: epoch, viewEpoch: view } = this.data;
    if (!this.currentCloud(view, epoch, spaceId)) return;
    this.setData({ busy: true }); let failure = '';
    try { await skipPhotoBatchItem(spaceId, this.data.date); if (this.currentCloud(view, epoch, spaceId)) await resumePhotoBatch(spaceId, this.data.date, () => this.currentCloud(view, epoch, spaceId), value => this.reportPhotoProgress(view, epoch, spaceId, value)); }
    catch (error) { failure = errorText(error); }
    if (!this.currentCloud(view, epoch, spaceId)) return;
    this.setData({ busy: false }); await this.refreshCloud();
    if (this.data.active && this.data.cloudSpaceId === spaceId && failure) this.setData({ error: failure });
  },
  async onCancelPhotos() {
    if (!photos.enabled || this.data.busy || this.data.loading) return;
    const { cloudSpaceId: spaceId, cloudEpoch: epoch, viewEpoch: view } = this.data;
    if (!this.currentCloud(view, epoch, spaceId)) return;
    this.setData({ busy: true });
    try { await cancelPhotoBatch(spaceId, this.data.date); if (this.currentCloud(view, epoch, spaceId)) this.setData({ photoPending: false, error: '' }); }
    catch (error) { if (this.currentCloud(view, epoch, spaceId)) this.setData({ error: errorText(error) }); }
    finally { if (this.currentCloud(view, epoch, spaceId)) this.setData({ busy: false }); }
  },
  onBackCalendar() { wx.switchTab({ url: '/pages/calendar/index' }); },
});
