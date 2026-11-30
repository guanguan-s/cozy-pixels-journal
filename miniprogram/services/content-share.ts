import { ApiError, businessAvailable, callApi } from './api';
import type { ContentShareMeta, ContentShareTarget } from './api';
import { currentActivity } from './activities';
import { contextEpoch, getSession } from './session';
export interface ContentTarget { spaceId: string; kind: 'event' | 'diary'; id: string }
export function parseContentTarget(query: Record<string, string | undefined>): ContentTarget | null {
  if (Object.keys(query).some(key => !['spaceId', 'kind', 'id'].includes(key)) || !['event', 'diary'].includes(query.kind || '') || typeof query.spaceId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(query.spaceId) || typeof query.id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(query.id)) return null;
  return { spaceId: query.spaceId, kind: query.kind as 'event' | 'diary', id: query.id };
}
export function contentShareCard(meta: ContentShareMeta | null): WechatMiniprogram.Page.ICustomShareContent {
  const fallback = { title: '我们的小日子', imageUrl: '/assets/pixel/cat.png', path: '/pages/shared-content/index' };
  if (!businessAvailable() || meta?.canShare !== true || getSession()?.currentSpace?.id !== meta.spaceId || !['cat', 'couple', 'picnic', 'diary', 'house', 'flower', 'moon', 'stars', 'plant', 'clover', 'envelope'].includes(meta.coverKey) || !parseContentTarget({ spaceId: meta.spaceId, kind: meta.kind, id: meta.targetId })) return fallback;
  return { title: meta.kind === 'event' ? '和你分享一个小期待' : '和你分享这一天的小记', imageUrl: `/assets/pixel/${meta.coverKey}.png`, path: `/pages/shared-content/index?spaceId=${encodeURIComponent(meta.spaceId)}&kind=${meta.kind}&id=${encodeURIComponent(meta.targetId)}` };
}
export async function prepareContentShare(payload: Record<string, unknown>): Promise<ContentShareMeta> {
  const epoch = contextEpoch(); const result = await callApi('share.prepare', payload);
  if (!currentActivity(String(payload.spaceId), epoch)) throw new ApiError('CONFLICT');
  if (result.spaceId !== payload.spaceId || result.kind !== payload.kind || (payload.id && result.targetId !== payload.id)) throw new ApiError('PROTOCOL', true);
  return result;
}
export async function resolveContentShare(target: ContentTarget): Promise<ContentShareTarget> {
  const epoch = contextEpoch(); const result = await callApi('share.resolve', { ...target });
  if (!currentActivity(target.spaceId, epoch)) throw new ApiError('CONFLICT');
  if (result.spaceId !== target.spaceId || result.kind !== target.kind || result.targetId !== target.id) throw new ApiError('PROTOCOL', true);
  return result;
}
