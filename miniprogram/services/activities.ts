import { ApiError, callApi, completeMutation, mutationId, mutationPayload, businessAvailable } from './api';
import type { CloudCategory, CloudCollection, CloudEvent, CloudTodo } from './api';
import { clearSpace, contextEpoch, getSession, ensureSession, spaceCache } from './session';
type ListAction = 'category.list' | 'collection.list' | 'event.list' | 'todo.list';
export type ActivityMutation = 'category.save' | 'category.delete' | 'collection.save' | 'collection.delete' | 'collection.schedule' | 'event.save' | 'event.delete' | 'todo.save' | 'todo.complete' | 'todo.delete';
type Item = CloudCategory | CloudCollection | CloudEvent | CloudTodo;
interface Paging { items: Item[]; cursor: string | null; seen: string[]; epoch: number; complete: boolean; updatedAt?: number; inFlight?: Promise<Item[]> }
export async function activityContext(force = false) {
  if (!businessAvailable()) throw new ApiError('UNAVAILABLE');
  const session = await ensureSession(force);
  if (!session?.currentSpace) throw new ApiError('FORBIDDEN');
  const spaceId = session.currentSpace.id;
  const cache = spaceCache[spaceId] || (spaceCache[spaceId] = {});
  return { spaceId, epoch: contextEpoch(), cache };
}
export function currentActivity(spaceId: string, epoch: number): boolean { return getSession()?.currentSpace?.id === spaceId && contextEpoch() === epoch; }
async function list(action: ListAction, spaceId: string, month = '', reuse = false): Promise<Item[]> {
  const epoch = contextEpoch(), cache = spaceCache[spaceId] || (spaceCache[spaceId] = {}), key = `activity:${action}:${month}`;
  let state = cache[key] as Paging | undefined;
  if (reuse && state?.complete && state.epoch === epoch && Date.now() - (state.updatedAt || 0) < 10000) return state.items.slice();
  if (!state || state.epoch !== epoch || state.complete) { state = { items: [], cursor: null, seen: [], epoch, complete: false }; cache[key] = state; }
  if (state.inFlight) return state.inFlight;
  const current = state;
  current.inFlight = (async () => {
    try {
      do {
        const result = await callApi(action, { spaceId, ...(month ? { month } : {}), ...(current.cursor ? { cursor: current.cursor } : {}) });
        if (!currentActivity(spaceId, epoch) || spaceCache[spaceId] !== cache || cache[key] !== current) throw new ApiError('CONFLICT');
        let last = current.items[current.items.length - 1];
        for (const item of result.items) { if (item.spaceId !== spaceId || (last && ((action === 'event.list' || action === 'todo.list') ? ((item as CloudEvent).date < (last as CloudEvent).date || ((item as CloudEvent).date === (last as CloudEvent).date && item.id <= last.id)) : item.id <= last.id)) || ((action === 'event.list' || action === 'todo.list') && !(item as CloudEvent).date.startsWith(month + '-'))) throw new ApiError('PROTOCOL', true); last = item; }
        if (result.nextCursor && (current.seen.includes(result.nextCursor) || result.items.length === 0)) throw new ApiError('PROTOCOL', true);
        current.items = current.items.concat(result.items); current.cursor = result.nextCursor;
        if (current.cursor) current.seen.push(current.cursor);
      } while (current.cursor);
      current.updatedAt = Date.now(); current.complete = true; return current.items.slice();
    } catch (error) {
      if (error instanceof ApiError && ['CONFLICT', 'PROTOCOL'].includes(error.code) && cache[key] === current) delete cache[key];
      if (error instanceof ApiError && error.code === 'FORBIDDEN') clearSpace(spaceId);
      throw error;
    }
  })();
  try { return await current.inFlight; } finally { delete current.inFlight; }
}
export async function listCategories(spaceId: string, reuse = false): Promise<CloudCategory[]> { return (await list('category.list', spaceId, '', reuse)) as CloudCategory[]; }
export async function listCollections(spaceId: string, reuse = false): Promise<CloudCollection[]> { return (await list('collection.list', spaceId, '', reuse)) as CloudCollection[]; }
export async function listEvents(spaceId: string, month: string, reuse = false): Promise<CloudEvent[]> { return (await list('event.list', spaceId, month, reuse)) as CloudEvent[]; }
export async function listTodos(spaceId: string, month: string, reuse = false): Promise<CloudTodo[]> { return (await list('todo.list', spaceId, month, reuse)) as CloudTodo[]; }
export async function getActivity<A extends 'collection.get' | 'event.get'>(action: A, spaceId: string, id: string) {
  const epoch = contextEpoch();
  try {
    const result = await callApi(action, { spaceId, id });
    if (!currentActivity(spaceId, epoch)) throw new ApiError('CONFLICT');
    if (result.item && (result.item.id !== id || result.item.spaceId !== spaceId)) throw new ApiError('PROTOCOL', true);
    return result.item;
  } catch (error) { if (error instanceof ApiError && error.code === 'FORBIDDEN') clearSpace(spaceId); throw error; }
}
export async function mutateActivity<A extends ActivityMutation>(action: A, original: Record<string, unknown>, shouldSend: () => boolean = () => true) {
  const payload = mutationPayload(action, original), epoch = contextEpoch(); let requestId = '';
  try {
    requestId = await mutationId(action, payload);
    if (!shouldSend() || !currentActivity(String(payload.spaceId), epoch)) throw new ApiError('CANCELLED', true);
    const result = await callApi(action, payload, requestId);
    if ('item' in result && result.item.spaceId !== payload.spaceId) throw new ApiError('PROTOCOL', true);
    const cache = spaceCache[String(payload.spaceId)];
    const resources = action === 'collection.schedule' || action.startsWith('event.') ? ['event.list']
      : action.startsWith('collection.') ? ['category.list', 'collection.list']
      : action.startsWith('category.') ? ['category.list'] : ['todo.list'];
    if (cache) for (const key of Object.keys(cache)) if (resources.some(resource => key.startsWith(`activity:${resource}:`))) delete cache[key];
    return result;
  } catch (error) {
    if (error instanceof ApiError && !error.uncertain && error.code !== 'PENDING_CHANGED') completeMutation(action, requestId);
    if (error instanceof ApiError && error.code === 'FORBIDDEN') clearSpace(String(payload.spaceId));
    throw error;
  }
}
