import { runtime } from '../config/runtime';
import { formatDayHeading } from '../utils/date';
import { business } from '../config/business';

export interface Member { id: string; displayName: string; avatarKey: string; avatarImage?: string }
export interface SpaceSummary { id: string; name: string; coverKey: string; version: number; members: Member[]; canInvite: boolean }
export interface Session { user: Member; currentSpace: SpaceSummary | null }
export interface Anniversary { id: string; spaceId: string; name: string; date: string; note: string; cover: string; tone: string; order: number; version: number }
export interface CloudCategory { id: string; spaceId: string; name: string; count: number; order: number; version: number }
export interface CloudCollection { id: string; spaceId: string; title: string; categoryId: string; note: string; addressText: string; referenceUrl: string; cover: string; version: number }
export interface CloudEvent { addressText?: string; referenceUrl?: string; id: string; spaceId: string; title: string; note: string; date: string; collectionId: string; category: string; icon: string; version: number }
export interface CloudTodo { id: string; spaceId: string; date: string; text: string; completed: boolean; version: number }
export interface CloudDiaryEntry { id: string; spaceId: string; date: string; authorId: string; authorName: string; authorAvatarKey: string; kind: 'text' | 'sticker' | 'photo'; mediaId?: string; photoStatus?: PhotoStatus; canRetryReview?: boolean; retryVersion?: string; text?: string; stickerKey?: string; version: number; canEdit: boolean }
export interface CloudDiaryDay { id: string; spaceId: string; date: string; entryCount: number; contributors: string; summary: string }
export interface ContentShareMeta { spaceId: string; kind: 'event' | 'diary'; targetId: string; canShare: boolean; coverKey: string }
export interface ContentShareTarget { spaceId: string; kind: 'event' | 'diary'; targetId: string; date: string }
export type PhotoStatus = 'pending' | 'checking' | 'approved' | 'rejected' | 'error';
export interface MediaState { mediaId: string; uploadState: 'reserved' | 'uploading' | 'uploaded' | 'unknown'; binding: 'unbound' | 'bound' | 'detached' | 'deleted'; photoStatus: PhotoStatus }
export interface Results {
  'space.invitation': { inviterName: string; joined?: boolean };
  'profile.update': { user: Member };
  'media.prepare': MediaState;
  'media.upload': MediaState;
  'media.status': MediaState;
  'media.retry': { item: CloudDiaryEntry };
  'media.commit': { item: CloudDiaryEntry };
  'media.cancel': { cancelled: true };
  'media.read': { mediaId: string; imageBase64: string };
  'share.prepare': ContentShareMeta;
  'share.resolve': ContentShareTarget;
  'diary.list': { items: CloudDiaryEntry[]; nextCursor: string | null; entryCount: number };
  'diary.month': { items: CloudDiaryDay[]; nextCursor: string | null };
  'diary.add': { item: CloudDiaryEntry };
  'diary.update': { item: CloudDiaryEntry };
  'diary.delete': { deleted: true };
  'todo.list': { items: CloudTodo[]; nextCursor: string | null };
  'todo.save': { item: CloudTodo };
  'todo.complete': { item: CloudTodo };
  'todo.delete': { deleted: true };
  'category.list': { items: CloudCategory[]; nextCursor: string | null };
  'category.save': { item: CloudCategory };
  'category.delete': { deleted: true };
  'collection.list': { items: CloudCollection[]; nextCursor: string | null };
  'collection.get': { item: CloudCollection | null };
  'collection.save': { item: CloudCollection };
  'collection.delete': { deleted: true };
  'collection.schedule': { item: CloudEvent };
  'event.list': { items: CloudEvent[]; nextCursor: string | null };
  'event.get': { item: CloudEvent | null };
  'event.save': { item: CloudEvent };
  'event.delete': { deleted: true };
  'anniversary.list': { items: Anniversary[]; nextCursor: string | null };
  'anniversary.save': { item: Anniversary };
  'anniversary.delete': { deleted: true };
  'session.get': Session;
  'space.create': { space: SpaceSummary };
  'space.update': { space: SpaceSummary };
  'space.accept': { space: SpaceSummary };
  'space.invite': { token: string; expiresAt: number };
  'space.leave': { left: true };
}
export type Action = keyof Results;
export class ApiError extends Error {
  constructor(public code: string, public uncertain = false) {
    const messages: Record<string, string> = { PHOTOS_DISABLED: '照片功能还在准备中。', PHOTO_LIMIT: '照片需为不超过1600像素、512KiB的JPEG图片。', PHOTO_UNCERTAIN: '照片传输结果尚未确认，请刷新状态，不要重复上传。', PHOTO_NOT_READY: '照片尚未通过检查，暂不可查看。', CATEGORY_NOT_EMPTY: '请先移动或删除分类中的收藏。', DUPLICATE_CATEGORY: '已有同名分类。', UNAVAILABLE: '双人空间还在准备中，当前可继续体验预览。', BUSINESS_DISABLED: '双人空间还在准备中，请稍后再来。', NETWORK: '连接中断，请保留原内容重试。', PROTOCOL: '暂时无法确认结果，请保留原内容重试。', CONFLICT: '资料已变化，请刷新后重试。', FORBIDDEN: '当前无法访问这个空间，请刷新。', ALREADY_IN_SPACE: '你已有空间，请先查看当前空间。', INVITE_EXPIRED: '邀请已过期，请对方重新生成。', INVITE_INVALID: '邀请已失效，请对方重新生成。', SPACE_FULL: '空间已满。', INVALID_INPUT: '请检查名称、日期和其他填写内容。', CONTENT_REJECTED: '文字未通过检查，请修改后重试。', MODERATION_UNAVAILABLE: '文字检查暂不可用，请稍后重试。', CANNOT_INVITE: '当前空间不可邀请新人。', UNAUTHENTICATED: '暂时无法确认身份，请稍后重试。', PENDING_CHANGED: '上次结果尚未确认，请恢复原内容后重试。' };
    super(Object.prototype.hasOwnProperty.call(messages, code) ? messages[code] : '暂时无法完成，请稍后重试。');
  }
}
export function businessAvailable(): boolean { return runtime.mode === 'cloud' && business.businessEnabled === true; }
export function newRequestId(): Promise<string> {
  if (!businessAvailable()) return Promise.reject(new ApiError('UNAVAILABLE'));
  return new Promise((resolve, reject) => {
    wx.getRandomValues({ length: 16, success: result => {
      const bytes = new Uint8Array(result.randomValues);
      if (bytes.length !== 16) { reject(new ApiError('NETWORK')); return; }
      bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
      const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
      resolve(`${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`);
    }, fail: () => reject(new ApiError('NETWORK')) });
  });
}
function member(value: unknown): value is Member { const x = value as Member | null; return !!x && typeof x.id === 'string' && !!x.id && typeof x.displayName === 'string' && typeof x.avatarKey === 'string' && (x.avatarImage === undefined || (typeof x.avatarImage === 'string' && x.avatarImage.length <= 43692 && /^[A-Za-z0-9+/]+={0,2}$/.test(x.avatarImage))); }
function space(value: unknown): value is SpaceSummary {
  const x = value as SpaceSummary | null;
  return !!x && typeof x.id === 'string' && !!x.id && typeof x.name === 'string' && typeof x.coverKey === 'string' && Number.isSafeInteger(x.version) && x.version > 0 && typeof x.canInvite === 'boolean' && Array.isArray(x.members) && x.members.length >= 1 && x.members.length <= 2 && x.members.every(member);
}
function anniversary(value: unknown): value is Anniversary {
  const x = value as Anniversary | null;
  if (!x || !x.id || typeof x.id !== 'string' || !x.spaceId || typeof x.spaceId !== 'string' || typeof x.name !== 'string' || Array.from(x.name).length < 1 || Array.from(x.name).length > 30 || typeof x.note !== 'string' || Array.from(x.note).length > 1000 || !['cat', 'couple', 'picnic', 'diary', 'house', 'flower', 'moon', 'stars', 'cake', 'gift', 'balloon', 'bouquet'].includes(x.cover) || !['pink', 'mint'].includes(x.tone) || !Number.isSafeInteger(x.order) || x.order < 0 || !Number.isSafeInteger(x.version) || x.version < 1) return false;
  try { formatDayHeading(x.date); return true; } catch { return false; }
}
function activityItem(kind: string, value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const x = value as Record<string, unknown>;
  const text = (key: string, max: number, min = 0) => typeof x[key] === 'string' && Array.from(x[key] as string).length >= min && Array.from(x[key] as string).length <= max;
  if (!text('id', 128, 1) || !text('spaceId', 128, 1) || !Number.isSafeInteger(x.version) || Number(x.version) < 1) return false;
  if (kind === 'todo') {
    if (!text('text', 100, 1) || typeof x.completed !== 'boolean') return false;
    try { formatDayHeading(x.date as string); return true; } catch { return false; }
  }
  if (kind === 'category') return text('name', 12, 1) && Number.isSafeInteger(x.count) && Number(x.count) >= 0 && Number.isSafeInteger(x.order) && Number(x.order) >= 0;
  if (!text('title', kind === 'event' ? 80 : 40, 1) || !text('note', kind === 'event' ? 2000 : 500)) return false;
  if (kind === 'collection') return text('categoryId', 128, 1) && text('addressText', 120) && text('referenceUrl', 500) && ['food', 'picnic', 'couple', 'diary', 'cat', 'coffee', 'ticket', 'camera', 'suitcase'].includes(x.cover as string);
  if ((x.addressText !== undefined && !text('addressText', 120)) || (x.referenceUrl !== undefined && !text('referenceUrl', 500))) return false;
  if (!text('collectionId', 128) || !text('category', 12, 1) || !['food', 'picnic', 'couple', 'diary', 'cat', 'coffee', 'ticket', 'camera', 'suitcase'].includes(x.icon as string)) return false;
  try { formatDayHeading(x.date as string); return true; } catch { return false; }
}
function diaryEntry(value: unknown): boolean {
  const x = value as CloudDiaryEntry | null;
  if (!x || typeof x.id !== 'string' || !x.id || typeof x.spaceId !== 'string' || !x.spaceId || typeof x.authorId !== 'string' || !x.authorId || typeof x.authorName !== 'string' || !['cat', 'dog'].includes(x.authorAvatarKey) || typeof x.canEdit !== 'boolean' || !Number.isSafeInteger(x.version) || x.version < 1) return false;
  try { formatDayHeading(x.date); } catch { return false; }
  if (x.kind === 'photo') return exactKeys(x, ['id','spaceId','date','authorId','authorName','authorAvatarKey','kind','version','canEdit','mediaId','photoStatus','canRetryReview','retryVersion']) && safeMediaId(x.mediaId) && photoStatus(x.photoStatus) && typeof x.canRetryReview === 'boolean' && typeof x.retryVersion === 'string' && (x.canRetryReview ? x.canEdit && x.photoStatus === 'error' && /^[a-f0-9]{64}$/.test(x.retryVersion) : x.retryVersion === '');
  if (x.mediaId !== undefined || x.photoStatus !== undefined || x.canRetryReview !== undefined || x.retryVersion !== undefined) return false;
  return x.kind === 'text' ? (typeof x.text === 'string' && Array.from(x.text).length > 0 && Array.from(x.text).length <= 2000 && x.stickerKey === undefined) : x.kind === 'sticker' && x.text === undefined && ['cat', 'dog', 'heart', 'happy', 'food', 'picnic', 'hug', 'shy', 'sleepy', 'teary'].includes(x.stickerKey || '');
}
function diaryDay(value: unknown): boolean {
  const x = value as CloudDiaryDay | null;
  if (!x || typeof x.id !== 'string' || !x.id || typeof x.spaceId !== 'string' || !x.spaceId || !Number.isSafeInteger(x.entryCount) || x.entryCount < 0 || typeof x.summary !== 'string' || typeof x.contributors !== 'string') return false;
  try { formatDayHeading(x.date); return true; } catch { return false; }
}
function exactKeys(value: object, keys: string[]): boolean { return Object.keys(value).every(key => keys.includes(key)); }
function safeMediaId(value: unknown): value is string { return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value); }
function photoStatus(value: unknown): boolean { return ['pending', 'checking', 'approved', 'rejected', 'error'].includes(value as string); }
export function canonicalPhotoBase64(value: unknown): value is string {
  if (typeof value !== 'string' || !value.length || value.length > 699052 || value.length % 4 !== 0 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) return false;
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0;
  if (value.length / 4 * 3 - padding > 524288) return false;
  return padding === 2 ? (alphabet.indexOf(value[value.length-3]) & 15) === 0 : padding === 1 ? (alphabet.indexOf(value[value.length-2]) & 3) === 0 : true;
}
function valid(action: Action, data: unknown): boolean {
  if (!data || typeof data !== 'object') return false;
  const d = data as Record<string, unknown>;
  if (action.startsWith('media.')) {
    if (action === 'media.retry') return exactKeys(d, ['item']) && diaryEntry(d.item) && (d.item as CloudDiaryEntry).kind === 'photo' && (d.item as CloudDiaryEntry).photoStatus === 'pending' && (d.item as CloudDiaryEntry).canEdit === true && (d.item as CloudDiaryEntry).canRetryReview === false;
    if (action === 'media.commit') return exactKeys(d, ['item']) && diaryEntry(d.item) && (d.item as CloudDiaryEntry).kind === 'photo';
    if (action === 'media.cancel') return exactKeys(d, ['cancelled']) && d.cancelled === true;
    if (action === 'media.read') return exactKeys(d, ['mediaId','imageBase64']) && safeMediaId(d.mediaId) && canonicalPhotoBase64(d.imageBase64);
    return exactKeys(d, ['mediaId','uploadState','binding','photoStatus']) && safeMediaId(d.mediaId) && ['reserved','uploading','uploaded','unknown'].includes(d.uploadState as string) && ['unbound','bound','detached','deleted'].includes(d.binding as string) && photoStatus(d.photoStatus);
  }
  if (action === 'share.prepare' || action === 'share.resolve') {
    if (typeof d.spaceId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(d.spaceId) || !['event', 'diary'].includes(d.kind as string) || typeof d.targetId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(d.targetId)) return false;
    if (action === 'share.prepare') return typeof d.canShare === 'boolean' && ['cat', 'couple', 'picnic', 'diary', 'house', 'flower', 'moon', 'stars', 'plant', 'clover', 'envelope'].includes(d.coverKey as string);
    try { formatDayHeading(d.date as string); return true; } catch { return false; }
  }
  if (action.startsWith('diary.')) {
    if (action === 'diary.delete') return d.deleted === true;
    if (action === 'diary.list' || action === 'diary.month') return Array.isArray(d.items) && d.items.length <= 20 && d.items.every(action === 'diary.list' ? diaryEntry : diaryDay) && (d.nextCursor === null || (typeof d.nextCursor === 'string' && /^[A-Za-z0-9_-]{1,2048}$/.test(d.nextCursor))) && (action !== 'diary.list' || (Number.isSafeInteger(d.entryCount) && Number(d.entryCount) >= d.items.length));
    return diaryEntry(d.item);
  }
  if (/^(category|collection|event|todo)\./.test(action)) {
    const [kind, verb] = action.split('.');
    if (verb === 'delete') return d.deleted === true;
    if (verb === 'list') return Array.isArray(d.items) && d.items.length <= 20 && d.items.every(item => activityItem(kind, item)) && (d.nextCursor === null || (typeof d.nextCursor === 'string' && /^[A-Za-z0-9_-]{1,2048}$/.test(d.nextCursor)));
    if (verb === 'get' && d.item === null) return true;
    return activityItem(verb === 'schedule' ? 'event' : kind, d.item);
  }
  if (action === 'anniversary.list') return Array.isArray(d.items) && d.items.length <= 20 && d.items.every(anniversary) && (d.nextCursor === null || (typeof d.nextCursor === 'string' && d.nextCursor.length > 0));
  if (action === 'anniversary.save') return anniversary(d.item);
  if (action === 'anniversary.delete') return d.deleted === true;
  if (action === 'space.invitation') return typeof d.inviterName === 'string' && Array.from(d.inviterName).length <= 30 && (d.joined === undefined || typeof d.joined === 'boolean');
  if (action === 'profile.update') return member(d.user);
  if (action === 'session.get') return member(d.user) && (d.currentSpace === null || space(d.currentSpace));
  if (action === 'space.leave') return d.left === true;
  if (action === 'space.invite') return typeof d.token === 'string' && d.token.length > 0 && typeof d.expiresAt === 'number' && Number.isFinite(d.expiresAt);
  return space(d.space);
}
let cloudInitialized = false;
export async function callApi<A extends Action>(action: A, payload: Record<string, unknown>, requestId?: string): Promise<Results[A]> {
  if (!businessAvailable() || !runtime.cloudEnvId || !wx.cloud || typeof wx.cloud.init !== 'function' || typeof wx.cloud.callFunction !== 'function') throw new ApiError('UNAVAILABLE');
  const id = requestId || await newRequestId();
  let response;
  try { if (!cloudInitialized) { wx.cloud.init({ env: runtime.cloudEnvId, traceUser: false }); cloudInitialized = true; } response = await wx.cloud.callFunction({ name: 'api', config: { env: runtime.cloudEnvId }, data: { action, payload, requestId: id } }); }
  catch { throw new ApiError('NETWORK', true); }
  const result = response.result as { ok?: unknown; requestId?: unknown; data?: unknown; error?: { code?: unknown } } | undefined;
  if (!result || result.requestId !== id || typeof result.ok !== 'boolean') throw new ApiError('PROTOCOL', true);
  if (result.ok === false) {
    if (!result.error || typeof result.error.code !== 'string') throw new ApiError('PROTOCOL', true);
    const definitive = ['UNAUTHENTICATED', 'FORBIDDEN', 'INVALID_INPUT', 'CONFLICT', 'ALREADY_IN_SPACE', 'CANNOT_INVITE', 'INVITE_INVALID', 'CONTENT_REJECTED', 'MODERATION_UNAVAILABLE', 'BUSINESS_DISABLED', 'CATEGORY_NOT_EMPTY', 'DUPLICATE_CATEGORY', 'PHOTOS_DISABLED', 'PHOTO_LIMIT', 'PHOTO_NOT_READY'];
    throw new ApiError(result.error.code, !definitive.includes(result.error.code));
  }
  if (!valid(action, result.data)) throw new ApiError('PROTOCOL', true);
  return result.data as Results[A];
}
interface Pending { action: Action; payload: string; requestId: string }
const pending: Record<string, Pending> = {};
function mutationKey(action: Action, payload: Record<string, unknown>): string { return `${action}:${typeof payload.spaceId === 'string' ? payload.spaceId : ''}:${action.startsWith('diary.') ? `${String(payload.date)}:${String(payload.id || 'new')}` : (/^(anniversary|category|collection|event|todo)\./.test(action)) ? (payload.id || 'new') : ''}`; }
export function clearMutations(spaceId: string): void { for (const key of Object.keys(pending)) if ((JSON.parse(pending[key].payload) as Record<string, unknown>).spaceId === spaceId) delete pending[key]; }
export function mutationPayload(action: Action, payload: Record<string, unknown>): Record<string, unknown> {
  const key = mutationKey(action, payload);
  const old = pending[key];
  if (/^(anniversary|category|collection|event|todo|diary)\./.test(action) && old) {
    const frozen = JSON.parse(old.payload) as Record<string, unknown>;
    const comparable = (value: Record<string, unknown>) => JSON.stringify(Object.keys(value).filter(key => !['expectedVersion', 'version', 'order'].includes(key)).sort().map(key => [key, value[key]]));
    if (comparable(frozen) === comparable(payload)) return frozen;
  }
  if (action === 'space.update' && old) {
    const frozen = JSON.parse(old.payload) as Record<string, unknown>;
    if (frozen.spaceId === payload.spaceId && frozen.name === payload.name && frozen.coverKey === payload.coverKey) return frozen;
  }
  return payload;
}
export async function mutationId(action: Action, payload: Record<string, unknown>): Promise<string> {
  const key = mutationKey(action, payload);
  const serialized = JSON.stringify(payload); const old = pending[key];
  if (old) { if (old.payload !== serialized) throw new ApiError('PENDING_CHANGED'); return old.requestId; }
  const requestId = await newRequestId(); pending[key] = { action, payload: serialized, requestId }; return requestId;
}
export function acknowledgeMutation(action: Action, payload: Record<string, unknown>): void { delete pending[mutationKey(action, payload)]; }
export function completeMutation(action: Action, requestId: string): void {
  for (const key of Object.keys(pending)) if (pending[key].action === action && pending[key].requestId === requestId) delete pending[key];
}
export function errorText(error: unknown): string { return error instanceof ApiError ? error.message : '暂时无法完成，请稍后重试。'; }

export function loadErrorText(error: unknown, target = '内容'): string {
  if (error instanceof ApiError && error.code === 'INVALID_INPUT') return `暂时无法加载${target}，请稍后重试。`;
  return errorText(error);
}
