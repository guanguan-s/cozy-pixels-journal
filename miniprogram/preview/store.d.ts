import type { ActivityPreview } from './activities';
import type { DiaryPreview } from './diary';
import type { TodoPreview, PreviewTodo } from './todos';
export type { PreviewTodo } from './todos';
export interface PreviewEvent { addressText?: string; referenceUrl?: string; id: string; title: string; category: string; note: string; icon: string; collectionId?: string }
export interface PreviewDiary { contributors: string; summary: string; entryCount: number }
export interface PreviewDay { events: PreviewEvent[]; todos: PreviewTodo[]; diary: PreviewDiary | null }
export interface PreviewMark { eventCount: number; incompleteTodoCount: number; hasDiary: boolean }
export interface PreviewAnniversary { id: string; name: string; date: string; note: string; cover: string; tone: string }
export type AnniversaryDraft = Omit<PreviewAnniversary, 'id'> & { id?: string };
export interface PreviewSpace { name: string; cover: string; subtitle: string; memberNames: string[] }
export interface PreviewStore {
  activities: ActivityPreview;
  diary: DiaryPreview;
  todos: TodoPreview;
  getSpace(): PreviewSpace;
  getAnniversaries(): PreviewAnniversary[];
  saveSpace(input: { name: string; cover: string }): PreviewSpace;
  saveAnniversary(input: AnniversaryDraft): PreviewAnniversary;
  deleteAnniversary(id: string): void;
  getDay(date: string): PreviewDay;
  getMonthMarks(month: string): Record<string, PreviewMark>;
}
export function createPreviewStore(today: string, mode: string): PreviewStore;
