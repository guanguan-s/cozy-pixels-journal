import { ApiError, callApi, completeMutation, clearMutations } from './api';
import type { Member, SpaceSummary } from './api';
import { purgePhotoFiles } from './photo-files';

interface SessionState { user: Member | null; currentSpace: SpaceSummary | null }
let session: SessionState | null = null;
let epoch = 0;
let latest = 0;
export const spaceCache: Record<string, { drafts?: Record<string, string>; [key: string]: unknown }> = {};
export function getSession(): SessionState | null { return session; }
export function contextEpoch(): number { return epoch; }
export function applySpace(space: SpaceSummary, expectedEpoch = epoch): boolean {
  if (expectedEpoch !== epoch || (session?.currentSpace?.id === space.id && session.currentSpace.version > space.version)) return false;
  const previous = session?.currentSpace?.id;
  if (previous && previous !== space.id) { purgePhotoFiles(previous); delete spaceCache[previous]; clearMutations(previous); }
  latest += 1; epoch += 1;
  session = { user: session?.user || null, currentSpace: space }; return true;
}
export async function refreshSession(): Promise<SessionState | null> {
  const request = ++latest; const started = epoch;
  const result = await callApi('session.get', {});
  if (request !== latest || started !== epoch) return session;
  if (session?.currentSpace && result.currentSpace?.id === session.currentSpace.id && result.currentSpace.version < session.currentSpace.version) return session;
  if (session?.currentSpace?.id === result.currentSpace?.id && session?.currentSpace?.version !== result.currentSpace?.version) epoch += 1;
  if (session?.currentSpace?.id !== result.currentSpace?.id) {
    const previous = session?.currentSpace?.id;
    if (previous) { purgePhotoFiles(previous); delete spaceCache[previous]; clearMutations(previous); }
    epoch += 1;
  }
  session = result; return session;
}
export function clearSpace(spaceId: string): void {
  purgePhotoFiles(spaceId); delete spaceCache[spaceId]; clearMutations(spaceId);
  if (session?.currentSpace?.id === spaceId) { session = { ...session, currentSpace: null }; epoch += 1; latest += 1; }
}
export async function leaveSpace(spaceId: string, requestId: string): Promise<'left' | 'retryable' | 'unknown'> {
  try {
    await callApi('space.leave', { spaceId }, requestId); clearSpace(spaceId); completeMutation('space.leave', requestId); return 'left';
  } catch (error) {
    if (error instanceof ApiError && !error.uncertain && error.code !== 'FORBIDDEN') throw error;
    try {
      const current = await refreshSession();
      if (!current) return 'unknown';
      if (current.currentSpace?.id === spaceId) return 'retryable';
      clearSpace(spaceId); completeMutation('space.leave', requestId); return 'left';
    } catch { return 'unknown'; }
  }
}
