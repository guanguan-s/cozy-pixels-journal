import { runtime } from './config/runtime';
import { purgeStalePhotoFiles } from './services/photo-files';
import { createPreviewStore, PreviewStore } from './preview/store';
import { todayInShanghai } from './utils/date';
import type { CollectionDraft, EventDraft } from './preview/activities';

export interface AppOptions {
  globalData: { previewStore: PreviewStore | null; pendingCalendarDate: string | null; activityDrafts: Record<string, CollectionDraft>; diaryDrafts: Record<string, string>; eventDrafts: Record<string, EventDraft> };
  onLaunch(): void;
}

App<AppOptions>({
  globalData: { previewStore: null, pendingCalendarDate: null, activityDrafts: {}, diaryDrafts: {}, eventDrafts: {} },
  onLaunch() {
    if (runtime.mode === 'cloud') purgeStalePhotoFiles();
    if (runtime.mode === 'preview') {
      this.globalData.previewStore = createPreviewStore(todayInShanghai(Date.now()), runtime.mode);
    }
  },
});
