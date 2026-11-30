import { ApiError, callApi, completeMutation, mutationId, mutationPayload } from './api';
import type { Anniversary } from './api';
import { clearSpace, contextEpoch, spaceCache } from './session';
interface Paging { items: Anniversary[]; cursor: string | null; seen: string[]; epoch: number; complete: boolean; updatedAt?: number; inFlight?: Promise<Anniversary[]> }
export async function listAnniversaries(spaceId: string, reuse = false): Promise<Anniversary[]> {
  const epoch = contextEpoch();
  const cache = spaceCache[spaceId] || (spaceCache[spaceId] = {});
  let state = cache.anniversaryPaging as Paging | undefined;
  if (reuse && state?.complete && state.epoch === epoch && Date.now() - (state.updatedAt || 0) < 10000) return state.items.slice();
  if (!state || state.epoch !== epoch || state.complete) { state = { items: [], cursor: null, seen: [], epoch, complete: false }; cache.anniversaryPaging = state; }
  if (state.inFlight) return state.inFlight;
  state.inFlight = readPages(spaceId, epoch, cache, state);
  try { return await state.inFlight; } finally { delete state.inFlight; }
}
async function readPages(spaceId: string, epoch: number, cache: Record<string, unknown>, state: Paging): Promise<Anniversary[]> {
  try {
    do {
      const result = await callApi('anniversary.list', { spaceId, ...(state.cursor ? { cursor: state.cursor } : {}) });
      if (epoch !== contextEpoch() || spaceCache[spaceId] !== cache || cache.anniversaryPaging !== state) throw new ApiError('CONFLICT');
      const previous = state.items[state.items.length - 1];
      let last = previous; const ids = new Set(state.items.map(item => item.id));
      for (const item of result.items) {
        if (item.spaceId !== spaceId || ids.has(item.id) || (last && (item.order < last.order || (item.order === last.order && item.id <= last.id)))) throw new ApiError('PROTOCOL', true);
        last = item; ids.add(item.id);
      }
      if (result.nextCursor !== null && (state.seen.includes(result.nextCursor) || result.items.length === 0)) throw new ApiError('PROTOCOL', true);
      state.items = state.items.concat(result.items);
      state.cursor = result.nextCursor;
      if (state.cursor) state.seen.push(state.cursor);
    } while (state.cursor !== null);
    state.updatedAt = Date.now(); state.complete = true; return state.items.slice();
  } catch (error) {
    if (error instanceof ApiError && ['CONFLICT', 'PROTOCOL'].includes(error.code) && cache.anniversaryPaging === state) delete cache.anniversaryPaging;
    if (error instanceof ApiError && error.code === 'FORBIDDEN') clearSpace(spaceId);
    throw error;
  }
}
export async function saveAnniversary(payload: Record<string, unknown>, shouldSend: () => boolean = () => true): Promise<Anniversary> {
  return (await mutate('anniversary.save', payload, shouldSend)).item;
}
export async function deleteAnniversary(payload: Record<string, unknown>, shouldSend: () => boolean = () => true): Promise<void> { await mutate('anniversary.delete', payload, shouldSend); }
async function mutate<A extends 'anniversary.save' | 'anniversary.delete'>(action: A, original: Record<string, unknown>, shouldSend: () => boolean) {
  const payload = mutationPayload(action, original); const epoch = contextEpoch(); let requestId = '';
  try {
    requestId = await mutationId(action, payload);
    if (!shouldSend() || epoch !== contextEpoch()) throw new ApiError('CANCELLED', true);
    const result = await callApi(action, payload, requestId);
    if (action === 'anniversary.save' && (result as { item: Anniversary }).item.spaceId !== payload.spaceId) throw new ApiError('PROTOCOL', true);
    // A hidden editor must replay this same save until the visible page acknowledges it.
    if (action !== 'anniversary.save') completeMutation(action, requestId);
    const cache = spaceCache[String(payload.spaceId)]; if (cache) delete cache.anniversaryPaging;
    return result;
  } catch (error) {
    if (error instanceof ApiError && !error.uncertain && error.code !== 'PENDING_CHANGED') completeMutation(action, requestId);
    if (error instanceof ApiError && error.code === 'FORBIDDEN') clearSpace(String(payload.spaceId));
    throw error;
  }
}
