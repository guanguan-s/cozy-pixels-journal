import { ApiError, callApi, completeMutation, mutationId, mutationPayload } from './api';
import type { CloudDiaryEntry, CloudDiaryDay } from './api';
import { currentActivity } from './activities';
import { clearSpace, contextEpoch, spaceCache } from './session';
interface Paging { items: (CloudDiaryEntry | CloudDiaryDay)[]; cursor: string | null; seen: string[]; epoch: number; complete: boolean; updatedAt?: number; count?: number; inFlight?: Promise<(CloudDiaryEntry | CloudDiaryDay)[]> }
async function read(action: 'diary.list' | 'diary.month', spaceId: string, date: string, reuse = false) {
  const epoch = contextEpoch(), cache = spaceCache[spaceId] || (spaceCache[spaceId] = {}), key = `diary:pages:${action}:${date}`;
  let state = cache[key] as Paging | undefined;
  if (reuse && state?.complete && state.epoch === epoch && Date.now() - (state.updatedAt || 0) < 10000) return state.items.slice();
  if (!state || state.epoch !== epoch || state.complete) { state = { items: [], cursor: null, seen: [], epoch, complete: false }; cache[key] = state; }
  if (state.inFlight) return state.inFlight;
  const current = state;
  current.inFlight = (async () => {
    try {
      do {
        const result = await callApi(action, { spaceId, ...(action === 'diary.list' ? { date } : { month: date }), ...(current.cursor ? { cursor: current.cursor } : {}) });
        if (!currentActivity(spaceId, epoch) || spaceCache[spaceId] !== cache || cache[key] !== current) throw new ApiError('CONFLICT');
        const ids = new Set(current.items.map(item => item.id)); let last = current.items[current.items.length - 1];
        for (const item of result.items) {
          if (item.spaceId !== spaceId || ids.has(item.id) || (action === 'diary.list' ? item.date !== date : (!item.date.startsWith(date + '-') || (last && (item.date < last.date || (item.date === last.date && item.id <= last.id)))))) throw new ApiError('PROTOCOL', true);
          ids.add(item.id); last = item;
        }
        if ('entryCount' in result) { if (current.count !== undefined && current.count !== result.entryCount) throw new ApiError('CONFLICT'); current.count = result.entryCount; }
        if (result.nextCursor && (current.seen.includes(result.nextCursor) || !result.items.length)) throw new ApiError('PROTOCOL', true);
        current.items = current.items.concat(result.items); current.cursor = result.nextCursor;
        if (current.cursor) current.seen.push(current.cursor);
      } while (current.cursor);
      if (action === 'diary.list' && current.items.length !== current.count) throw new ApiError('PROTOCOL', true);
      current.updatedAt = Date.now(); current.complete = true; return current.items.slice();
    } catch (error) {
      if (error instanceof ApiError && ['CONFLICT', 'PROTOCOL'].includes(error.code) && cache[key] === current) delete cache[key];
      if (error instanceof ApiError && error.code === 'FORBIDDEN') clearSpace(spaceId);
      throw error;
    }
  })();
  try { return await current.inFlight; } finally { delete current.inFlight; }
}
export async function listDiary(spaceId: string, date: string): Promise<CloudDiaryEntry[]> { return await read('diary.list', spaceId, date) as CloudDiaryEntry[]; }
export async function listDiaryMonth(spaceId: string, month: string, reuse = false): Promise<CloudDiaryDay[]> { return await read('diary.month', spaceId, month, reuse) as CloudDiaryDay[]; }
export async function mutateDiary<A extends 'diary.add' | 'diary.update' | 'diary.delete'>(action: A, original: Record<string, unknown>, shouldSend: () => boolean = () => true) {
  const payload = mutationPayload(action, original), epoch = contextEpoch(); let requestId = '';
  try {
    requestId = await mutationId(action, payload);
    if (!shouldSend() || !currentActivity(String(payload.spaceId), epoch)) throw new ApiError('CANCELLED', true);
    const result = await callApi(action, payload, requestId);
    if ('item' in result && (result.item.spaceId !== payload.spaceId || result.item.date !== payload.date || (payload.id && result.item.id !== payload.id))) throw new ApiError('PROTOCOL', true);
    const cache = spaceCache[String(payload.spaceId)]; if (cache) for (const key of Object.keys(cache)) if (key.startsWith('diary:pages:')) delete cache[key];
    return result;
  } catch (error) {
    if (error instanceof ApiError && !error.uncertain && error.code !== 'PENDING_CHANGED') completeMutation(action, requestId);
    if (error instanceof ApiError && error.code === 'FORBIDDEN') clearSpace(String(payload.spaceId));
    throw error;
  }
}
