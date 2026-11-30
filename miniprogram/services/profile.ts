import { ApiError, callApi, completeMutation, mutationId } from './api';
import type { Member } from './api';
import { applyProfile, contextEpoch, getSession } from './session';

export interface ProfileInput { displayName: string; avatarKey?: string; avatarImage?: string }
export const animalAvatars = [{ key: 'cat', name: '猫猫' }, { key: 'dog', name: '小狗' }, { key: 'rabbit', name: '兔兔' }, { key: 'bear', name: '小熊' }, { key: 'fox', name: '狐狸' }, { key: 'panda', name: '熊猫' }];
export const spaceCovers = [{ key: 'house', name: '小窝' }, { key: 'couple', name: '相伴' }, { key: 'cat', name: '猫猫' }, { key: 'flower', name: '花草' }, { key: 'moon', name: '月亮' }, { key: 'stars', name: '星星' }, { key: 'plant', name: '盆栽' }, { key: 'clover', name: '四叶草' }, { key: 'envelope', name: '信封' }];
let pending: { userId: string; payload: ProfileInput } | null = null;
export function pendingProfile(): ProfileInput | null { return pending && pending.userId === getSession()?.user?.id ? pending.payload : null; }
export function avatarSource(user: Pick<Member, 'avatarKey' | 'avatarImage'>): string {
  return user.avatarKey === 'native' && user.avatarImage ? `data:image/jpeg;base64,${user.avatarImage}` : `/assets/pixel/${animalAvatars.some(item => item.key === user.avatarKey) ? user.avatarKey : 'cat'}.png`;
}
export async function saveProfile(input: ProfileInput, isCurrent: () => boolean = () => true): Promise<Member | null> {
  const user = getSession()?.user; if (!user) throw new ApiError('UNAUTHENTICATED');
  const epoch = contextEpoch();
  const payload = pendingProfile() || { ...input, displayName: input.displayName.trim() };
  if (!payload.displayName || Array.from(payload.displayName).length > 30) throw new ApiError('INVALID_INPUT');
  pending = { userId: user.id, payload };
  let requestId = '';
  try {
    requestId = await mutationId('profile.update', { ...payload });
    if (!isCurrent() || epoch !== contextEpoch()) return null;
    const result = await callApi('profile.update', { ...payload }, requestId);
    if (!isCurrent() || epoch !== contextEpoch() || !applyProfile(result.user, epoch)) return null;
    completeMutation('profile.update', requestId); pending = null;
    return result.user;
  } catch (error) {
    if (error instanceof ApiError && !error.uncertain && error.code !== 'PENDING_CHANGED') { completeMutation('profile.update', requestId); if (pending?.payload === payload) pending = null; }
    throw error;
  }
}
export async function prepareNativeAvatar(path: string): Promise<string> {
  const info = await new Promise<WechatMiniprogram.GetImageInfoSuccessCallbackResult>((resolve, reject) => wx.getImageInfo({ src: path, success: resolve, fail: reject }));
  if (!Number.isSafeInteger(info.width) || !Number.isSafeInteger(info.height) || info.width < 1 || info.height < 1) throw new ApiError('INVALID_INPUT');
  const scale = Math.min(1, 256 / Math.max(info.width, info.height));
  for (const quality of [80, 60, 40, 20]) {
    const result = await new Promise<WechatMiniprogram.CompressImageSuccessCallbackResult>((resolve, reject) => wx.compressImage({ src: path, quality, compressedWidth: Math.max(1, Math.floor(info.width * scale)), compressedHeight: Math.max(1, Math.floor(info.height * scale)), success: resolve, fail: reject }));
    const actual = await new Promise<WechatMiniprogram.GetImageInfoSuccessCallbackResult>((resolve, reject) => wx.getImageInfo({ src: result.tempFilePath, success: resolve, fail: reject }));
    if (!['jpeg', 'jpg'].includes(actual.type.toLowerCase()) || actual.width > 256 || actual.height > 256) throw new ApiError('INVALID_INPUT');
    const fs = wx.getFileSystemManager();
    const size = await new Promise<number>((resolve, reject) => fs.getFileInfo({ filePath: result.tempFilePath, success: value => resolve(value.size), fail: reject }));
    if (size > 32768) continue;
    const data = await new Promise<string>((resolve, reject) => fs.readFile({ filePath: result.tempFilePath, encoding: 'base64', success: value => typeof value.data === 'string' ? resolve(value.data) : reject(new ApiError('INVALID_INPUT')), fail: reject }));
    if (!data || data.length > 43692) throw new ApiError('INVALID_INPUT');
    return data;
  }
  throw new ApiError('INVALID_INPUT');
}
