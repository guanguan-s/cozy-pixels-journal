import type { PreviewDiary } from './store';
export interface DiaryEntry {
  id: string; date: string; authorId: string; authorName: string; kind: 'text' | 'sticker';
  text?: string; stickerKey?: string; canEdit: boolean;
}
export interface DiaryInput { date: string; kind: 'text' | 'sticker'; text?: string; stickerKey?: string; beforeEntryId?: string | null }
export interface DiaryPreview {
  list(date: string): DiaryEntry[];
  add(input: DiaryInput): Omit<DiaryEntry, 'canEdit'>;
  update(input: { date: string; id: string; text?: string; stickerKey?: string }): Omit<DiaryEntry, 'canEdit'>;
  remove(input: { date: string; id: string }): void;
  getDates(): string[];
  getSummary(date: string): PreviewDiary | null;
}
export const STICKERS: readonly { readonly key: string; readonly name: string; readonly asset: string }[];
export function createDiaryPreview(today: string, mode: string): DiaryPreview;
