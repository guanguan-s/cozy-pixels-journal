import { sha256 } from '../utils/photo-hash';

const owned: Record<string, Set<string>> = {};
const generations: Record<string, number> = {};
const runId = Date.now().toString(36) + Math.random().toString(36).slice(2);
let serial = 0;
const photoFilename = /^diary-photo-([a-f0-9]{64})-([a-z0-9]+)-(\d+)-(\d+)\.jpg$/;
function scope(spaceId: string): string { return sha256(Uint8Array.from(Array.from(spaceId, char => char.charCodeAt(0)))); }
export function photoFileGeneration(spaceId: string): number { return generations[spaceId] || 0; }
export function forgetPhotoFile(spaceId: string, path: string): void {
  // Keep failed deletions discoverable both in this runtime and by filename after restart.
  (owned[spaceId] = owned[spaceId] || new Set()).add(path);
  wx.getFileSystemManager().unlink({ filePath: path, success: () => { owned[spaceId]?.delete(path); }, fail: () => {} });
}
export function purgePhotoFiles(spaceId: string): void {
  const cutoff = photoFileGeneration(spaceId) + 1;
  generations[spaceId] = cutoff;
  for (const path of owned[spaceId] || []) forgetPhotoFile(spaceId, path);
  if (!spaceId || !wx.env?.USER_DATA_PATH || typeof wx.getFileSystemManager !== 'function') return;
  const fs = wx.getFileSystemManager(), expected = scope(spaceId);
  if (typeof fs.readdir !== 'function') return;
  fs.readdir({ dirPath: wx.env.USER_DATA_PATH, success: result => {
    for (const name of result.files) {
      const match = photoFilename.exec(name);
      if (match && match[1] === expected && (match[2] !== runId || Number(match[3]) < cutoff)) forgetPhotoFile(spaceId, `${wx.env.USER_DATA_PATH}/${name}`);
    }
  }, fail: () => {} });
}
export function purgeStalePhotoFiles(): void {
  if (!wx.env?.USER_DATA_PATH || typeof wx.getFileSystemManager !== 'function') return;
  const fs = wx.getFileSystemManager();
  if (typeof fs.readdir !== 'function') return;
  fs.readdir({ dirPath: wx.env.USER_DATA_PATH, success: result => {
    for (const name of result.files) {
      const match = photoFilename.exec(name);
      if (match && match[2] !== runId) fs.unlink({ filePath: `${wx.env.USER_DATA_PATH}/${name}`, success: () => {}, fail: () => {} });
    }
  }, fail: () => {} });
}
export function writePhotoFile(spaceId: string, imageBase64: string): Promise<string> {
  const path = `${wx.env.USER_DATA_PATH}/diary-photo-${scope(spaceId)}-${runId}-${photoFileGeneration(spaceId)}-${++serial}.jpg`;
  (owned[spaceId] = owned[spaceId] || new Set()).add(path);
  return new Promise((resolve, reject) => wx.getFileSystemManager().writeFile({ filePath: path, data: imageBase64, encoding: 'base64', success: () => resolve(path), fail: error => { forgetPhotoFile(spaceId, path); reject(error); } }));
}
