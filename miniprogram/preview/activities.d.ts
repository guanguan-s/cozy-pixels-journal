import type { PreviewEvent } from './store';
export interface PreviewCategory { id: string; name: string; count: number }
export interface CollectionDraft { id?: string; title: string; categoryId: string; note: string; addressText: string; referenceUrl: string; cover: string }
export interface PreviewCollection extends CollectionDraft { id: string; categoryName: string }
export type ScheduledEvent = PreviewEvent & { date: string };
export interface EventDraft { id?: string; date: string; title: string; note: string }
export interface ActivityPreview {
  listCategories(): PreviewCategory[];
  listCollections(categoryId?: string): PreviewCollection[];
  getCollection(id: string): PreviewCollection | null;
  saveCategory(input: { id?: string; name: string }): { id: string; name: string };
  deleteCategory(id: string): void;
  saveCollection(input: CollectionDraft): PreviewCollection;
  deleteCollection(id: string): void;
  scheduleCollection(id: string, date: string): ScheduledEvent;
  getEvent(id: string): ScheduledEvent | null;
  saveEvent(input: EventDraft): ScheduledEvent;
  deleteEvent(id: string): void;
  getEvents(date: string): PreviewEvent[];
  getEventDates(): string[];
}
export function createActivityPreview(mode: string, seedEvents?: ScheduledEvent[]): ActivityPreview;
