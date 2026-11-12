import { photos } from '../config/photos';
import { ApiError, businessAvailable, callApi, canonicalPhotoBase64, newRequestId } from './api';
import type { CloudDiaryEntry, MediaState } from './api';
import { getSession, spaceCache } from './session';
import { sha256 } from '../utils/photo-hash';
import { forgetPhotoFile, photoFileGeneration, writePhotoFile } from './photo-files';

export interface PhotoProgress { index: number; total: number; stage: 'preparing' | 'uploading' | 'uploaded' | 'saving' | 'saved' }
export type PhotoProgressCallback = (progress: PhotoProgress) => void;
export interface PreparedPhoto { imageBase64: string; bytes: number; sha256: string }
interface Replacement { entryId: string; expectedVersion: number }
interface PhotoTask { photo: PreparedPhoto; prepareId: string; uploadId: string; commitId: string; statusId: string; cancelId: string; mediaId?: string; uploadAttempted: boolean; prepareAttempted?: boolean; saved?: CloudDiaryEntry; skipped?: boolean }
interface PhotoBatch { tasks: PhotoTask[]; replacement?: Replacement; running: boolean }
function enabled(): void { if (!photos.enabled) throw new ApiError('PHOTOS_DISABLED'); if (!businessAvailable()) throw new ApiError('UNAVAILABLE'); }
function current(spaceId: string): boolean { return getSession()?.currentSpace?.id === spaceId; }
function batchKey(date: string): string { return `photos:${date}`; }
export function pendingPhotoBatch(spaceId: string, date: string): boolean { const batch = spaceCache[spaceId]?.[batchKey(date)] as PhotoBatch | undefined; return !!batch && (batch.running || batch.tasks.some(task => !task.saved && !task.skipped)); }
function decode(value: string): Uint8Array {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', bytes: number[] = [];
  for (let i = 0; i < value.length; i += 4) {
    const n = (alphabet.indexOf(value[i]) << 18) | (alphabet.indexOf(value[i+1]) << 12) | ((alphabet.indexOf(value[i+2]) & 63) << 6) | (alphabet.indexOf(value[i+3]) & 63);
    bytes.push((n >>> 16) & 255); if (value[i+2] !== '=') bytes.push((n >>> 8) & 255); if (value[i+3] !== '=') bytes.push(n & 255);
  }
  return new Uint8Array(bytes);
}
export async function preparePhoto(path: string): Promise<PreparedPhoto> {
  enabled();
  const initial = await new Promise<WechatMiniprogram.GetImageInfoSuccessCallbackResult>((resolve, reject) => wx.getImageInfo({ src: path, success: resolve, fail: reject }));
  if (!Number.isFinite(initial.width) || !Number.isFinite(initial.height) || initial.width < 1 || initial.height < 1) throw new ApiError('PHOTO_LIMIT');
  const scale = Math.min(1, photos.maxEdge / Math.max(initial.width, initial.height));
  for (const quality of [80, 60, 40, 20]) {
    const result = await new Promise<WechatMiniprogram.CompressImageSuccessCallbackResult>((resolve, reject) => wx.compressImage({ src: path, quality, compressedWidth: Math.max(1, Math.floor(initial.width * scale)), compressedHeight: Math.max(1, Math.floor(initial.height * scale)), success: resolve, fail: reject }));
    const info = await new Promise<WechatMiniprogram.GetImageInfoSuccessCallbackResult>((resolve, reject) => wx.getImageInfo({ src: result.tempFilePath, success: resolve, fail: reject }));
    if (info.type.toLowerCase() !== 'jpeg' && info.type.toLowerCase() !== 'jpg') throw new ApiError('PHOTO_LIMIT');
    if (!Number.isSafeInteger(info.width) || !Number.isSafeInteger(info.height) || info.width < 1 || info.height < 1 || info.width > photos.maxEdge || info.height > photos.maxEdge) throw new ApiError('PHOTO_LIMIT');
    const fs = wx.getFileSystemManager();
    const size = await new Promise<number>((resolve, reject) => fs.getFileInfo({ filePath: result.tempFilePath, success: value => resolve(value.size), fail: reject }));
    if (!Number.isSafeInteger(size) || size < 1) throw new ApiError('PHOTO_LIMIT');
    if (size > photos.maxBytes) continue;
    const imageBase64 = await new Promise<string>((resolve, reject) => fs.readFile({ filePath: result.tempFilePath, encoding: 'base64', success: value => typeof value.data === 'string' ? resolve(value.data) : reject(new ApiError('PHOTO_LIMIT')), fail: reject }));
    if (!canonicalPhotoBase64(imageBase64)) throw new ApiError('PHOTO_LIMIT');
    const bytes = decode(imageBase64);
    if (bytes.length !== size || bytes[0] !== 255 || bytes[1] !== 216 || bytes[bytes.length-2] !== 255 || bytes[bytes.length-1] !== 217) throw new ApiError('PHOTO_LIMIT');
    return { imageBase64, bytes: size, sha256: sha256(bytes) };
  }
  throw new ApiError('PHOTO_LIMIT');
}
export async function choosePhotos(spaceId: string, date: string, replacement?: Replacement, isCurrent: () => boolean = () => true, onProgress?: PhotoProgressCallback): Promise<void> {
  enabled();
  if (!current(spaceId) || !isCurrent()) throw new ApiError('FORBIDDEN');
  if (pendingPhotoBatch(spaceId, date)) throw new ApiError('PENDING_CHANGED');
  const result = await new Promise<WechatMiniprogram.ChooseMediaSuccessCallbackResult>((resolve, reject) => wx.chooseMedia({ count: replacement ? 1 : photos.maxImages, mediaType: ['image'], sourceType: ['album','camera'], success: resolve, fail: reject }));
  if (!current(spaceId) || !isCurrent()) throw new ApiError('FORBIDDEN');
  if (!result.tempFiles.length || result.tempFiles.length > (replacement ? 1 : photos.maxImages)) throw new ApiError('PHOTO_LIMIT');
  const prepared: PreparedPhoto[] = [];
  for (const file of result.tempFiles) { if (!current(spaceId) || !isCurrent()) throw new ApiError('FORBIDDEN'); onProgress?.({ index: prepared.length + 1, total: result.tempFiles.length, stage: 'preparing' }); prepared.push(await preparePhoto(file.tempFilePath)); if (!current(spaceId) || !isCurrent()) throw new ApiError('FORBIDDEN'); }
  await startPhotoBatch(spaceId, date, prepared, replacement);
}
export async function startPhotoBatch(spaceId: string, date: string, images: PreparedPhoto[], replacement?: Replacement): Promise<void> {
  enabled(); if (!current(spaceId)) throw new ApiError('FORBIDDEN');
  if (pendingPhotoBatch(spaceId,date)) throw new ApiError('PENDING_CHANGED');
  if (!images.length || images.length > (replacement ? 1 : photos.maxImages)) throw new ApiError('PHOTO_LIMIT');
  const cache = spaceCache[spaceId] = spaceCache[spaceId] || {};
  const batch: PhotoBatch = { tasks: [], replacement, running: true };
  cache[batchKey(date)] = batch;
  try {
    for (const photo of images) {
      const ids: string[] = [];
      for (let i = 0; i < 5; i++) ids.push(await newRequestId());
      if (!current(spaceId) || spaceCache[spaceId] !== cache) throw new ApiError('FORBIDDEN');
      batch.tasks.push({ photo, prepareId: ids[0], uploadId: ids[1], commitId: ids[2], statusId: ids[3], cancelId: ids[4], uploadAttempted: false });
    }
  } catch (error) { if (cache[batchKey(date)] === batch) delete cache[batchKey(date)]; throw error; }
  finally { batch.running = false; }
}
export async function resumePhotoBatch(spaceId: string, date: string, isCurrent: () => boolean = () => true, onProgress?: PhotoProgressCallback): Promise<CloudDiaryEntry[]> {
  enabled(); const cache = spaceCache[spaceId], batch = cache?.[batchKey(date)] as PhotoBatch | undefined;
  if (!batch) return [];
  if (batch.running) throw new ApiError('PENDING_CHANGED');
  const check = () => { if (!current(spaceId) || spaceCache[spaceId] !== cache || !isCurrent()) throw new ApiError('FORBIDDEN'); };
  batch.running = true;
  try {
    for (const task of batch.tasks) {
      check(); if (task.saved || task.skipped) continue;
      const report = (stage: PhotoProgress['stage']) => { check(); onProgress?.({ index: batch.tasks.indexOf(task) + 1, total: batch.tasks.length, stage }); };
      let state: MediaState;
      if (!task.mediaId) {
        report('preparing'); task.prepareAttempted = true;
        try { state = await callApi('media.prepare', { spaceId, date, bytes: task.photo.bytes, sha256: task.photo.sha256, ...batch.replacement }, task.prepareId); }
        catch (error) { if (error instanceof ApiError && !error.uncertain) task.prepareAttempted = false; throw error; }
        task.mediaId = state.mediaId;
        check();
      }
      if (task.uploadAttempted) {
        state = await callApi('media.status', { spaceId, mediaId: task.mediaId }, task.statusId); check();
        if (state.mediaId !== task.mediaId) throw new ApiError('PROTOCOL', true);
        if (state.uploadState !== 'uploaded' || !['unbound','bound'].includes(state.binding)) throw new ApiError('PHOTO_UNCERTAIN', true);
      } else {
        report('uploading'); task.uploadAttempted = true;
        state = await callApi('media.upload', { spaceId, mediaId: task.mediaId, imageBase64: task.photo.imageBase64 }, task.uploadId); check();
        if (state.mediaId !== task.mediaId || state.uploadState !== 'uploaded' || state.binding !== 'unbound') throw new ApiError('PHOTO_UNCERTAIN', true);
      }
      report('uploaded'); report('saving');
      const result = await callApi('media.commit', { spaceId, mediaId: task.mediaId }, task.commitId);
      if (result.item.spaceId !== spaceId || result.item.date !== date || result.item.mediaId !== task.mediaId) throw new ApiError('PROTOCOL', true);
      task.saved = result.item; task.photo.imageBase64 = ''; check(); report('saved');
    }
    return batch.tasks.flatMap(task => task.saved ? [task.saved] : []);
  } finally { batch.running = false; }
}
export async function recoverPhotoBatch(spaceId: string, date: string, isCurrent: () => boolean = () => true): Promise<MediaState[]> {
  enabled(); const cache = spaceCache[spaceId], batch = cache?.[batchKey(date)] as PhotoBatch | undefined;
  if (!batch || batch.running) return [];
  const states: MediaState[] = [];
  for (const task of batch.tasks) {
    if (!current(spaceId) || spaceCache[spaceId] !== cache || !isCurrent()) throw new ApiError('FORBIDDEN');
    if (!task.mediaId || task.saved || task.skipped) continue;
    const state = await callApi('media.status', { spaceId, mediaId: task.mediaId }, task.statusId);
    if (!current(spaceId) || spaceCache[spaceId] !== cache || !isCurrent()) throw new ApiError('FORBIDDEN');
    if (state.mediaId !== task.mediaId) throw new ApiError('PROTOCOL', true);
    states.push(state);
  }
  return states;
}
export async function skipPhotoBatchItem(spaceId: string, date: string): Promise<void> {
  enabled(); const cache = spaceCache[spaceId], batch = cache?.[batchKey(date)] as PhotoBatch | undefined;
  if (!batch) return; if (!current(spaceId) || batch.running) throw new ApiError('PENDING_CHANGED');
  const task = batch.tasks.find(item => !item.saved && !item.skipped); if (!task) return;
  const check = () => { if (!current(spaceId) || spaceCache[spaceId] !== cache) throw new ApiError('FORBIDDEN'); };
  batch.running = true;
  try {
    if (!task.mediaId && task.prepareAttempted) {
      const state = await callApi('media.prepare', { spaceId, date, bytes: task.photo.bytes, sha256: task.photo.sha256, ...batch.replacement }, task.prepareId);
      task.mediaId = state.mediaId; check();
    }
    if (task.mediaId) {
      const state = await callApi('media.status', { spaceId, mediaId: task.mediaId }, task.statusId); check();
      if (state.mediaId !== task.mediaId) throw new ApiError('PROTOCOL', true);
      if (state.binding === 'bound') {
        const result = await callApi('media.commit', { spaceId, mediaId: task.mediaId }, task.commitId); check();
        if (result.item.spaceId !== spaceId || result.item.date !== date || result.item.mediaId !== task.mediaId) throw new ApiError('PROTOCOL', true);
        task.saved = result.item;
      } else { await callApi('media.cancel', { spaceId, mediaId: task.mediaId }, task.cancelId); check(); }
    }
    task.skipped = !task.saved; task.photo.imageBase64 = '';
  } finally { batch.running = false; }
}
export async function cancelPhotoBatch(spaceId: string, date: string): Promise<void> {
  enabled(); const cache = spaceCache[spaceId], batch = cache?.[batchKey(date)] as PhotoBatch | undefined;
  if (!batch) return; if (!current(spaceId) || batch.running) throw new ApiError('PENDING_CHANGED');
  batch.running = true;
  try {
    for (const task of batch.tasks) {
      if (!current(spaceId) || spaceCache[spaceId] !== cache) throw new ApiError('FORBIDDEN');
      if (!task.saved && !task.skipped && !task.mediaId && task.prepareAttempted) {
        const state = await callApi('media.prepare', { spaceId, date, bytes: task.photo.bytes, sha256: task.photo.sha256, ...batch.replacement }, task.prepareId);
        task.mediaId = state.mediaId;
        if (!current(spaceId) || spaceCache[spaceId] !== cache) throw new ApiError('FORBIDDEN');
      }
      if (!task.saved && !task.skipped && task.mediaId) await callApi('media.cancel', { spaceId, mediaId: task.mediaId }, task.cancelId);
    }
    delete cache[batchKey(date)];
  } finally { batch.running = false; }
}
export async function readPhoto(spaceId: string, mediaId: string, isCurrent: () => boolean): Promise<string> {
  enabled(); const generation = photoFileGeneration(spaceId);
  const valid = () => current(spaceId) && isCurrent() && generation === photoFileGeneration(spaceId);
  if (!valid()) return '';
  const result = await callApi('media.read', { spaceId, mediaId });
  if (!valid()) return '';
  if (result.mediaId !== mediaId) throw new ApiError('PROTOCOL');
  const path = await writePhotoFile(spaceId, result.imageBase64);
  if (!valid()) { forgetPhotoFile(spaceId, path); return ''; }
  return path;
}

export async function retryPhotoReview(spaceId: string, entry: CloudDiaryEntry, isCurrent: () => boolean): Promise<CloudDiaryEntry> {
  enabled();
  if (!current(spaceId) || !isCurrent()) throw new ApiError('FORBIDDEN');
  const cache = spaceCache[spaceId] = spaceCache[spaceId] || {};
  const check = () => { if (!current(spaceId) || spaceCache[spaceId] !== cache || !isCurrent()) throw new ApiError('FORBIDDEN'); };
  check();
  if (!entry.canEdit || !entry.canRetryReview || !entry.mediaId || !entry.retryVersion) throw new ApiError('FORBIDDEN');
  const key = `photo-review:${entry.id}:${entry.retryVersion}`;
  const requestId = (cache[key] as string | undefined) || await newRequestId(); check(); cache[key] = requestId;
  const result = await callApi('media.retry', { spaceId, mediaId: entry.mediaId, entryId: entry.id, expectedVersion: entry.version, expectedRetryVersion: entry.retryVersion }, requestId);
  check();
  if (result.item.id !== entry.id || result.item.mediaId !== entry.mediaId || result.item.spaceId !== spaceId || result.item.version !== entry.version || result.item.date !== entry.date) throw new ApiError('PROTOCOL', true);
  return result.item;
}
