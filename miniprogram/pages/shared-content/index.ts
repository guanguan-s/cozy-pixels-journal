import { businessAvailable, errorText } from '../../services/api';
import { contentShareCard, parseContentTarget, resolveContentShare } from '../../services/content-share';
import type { ContentTarget } from '../../services/content-share';
import { contextEpoch, getSession, refreshSession } from '../../services/session';
Page({
  data: { target: null as ContentTarget | null, active: true, viewEpoch: 0, loading: false, error: '', generic: true },
  onLoad(query: Record<string, string | undefined>) { wx.hideShareMenu(); const target = parseContentTarget(query); this.setData({ target, generic: !target }); },
  onHide() { this.setData({ active: false, loading: false, viewEpoch: this.data.viewEpoch + 1 }); wx.hideShareMenu(); },
  onUnload() { this.onHide(); },
  onShow() { this.setData({ active: true }); return this.openContent(); },
  async openContent() {
    const target = this.data.target; if (!target || !businessAvailable() || !this.data.active) return;
    const view = this.data.viewEpoch + 1; this.setData({ viewEpoch: view, loading: true, error: '' });
    try {
      const session = await refreshSession();
      if (!this.data.active || this.data.viewEpoch !== view) return;
      if (session?.currentSpace?.id !== target.spaceId) { this.setData({ error: '当前无法访问这份内容，请回到自己的空间。' }); return; }
      const epoch = contextEpoch(), result = await resolveContentShare(target);
      if (!this.data.active || this.data.viewEpoch !== view || contextEpoch() !== epoch || getSession()?.currentSpace?.id !== target.spaceId) return;
      const url = result.kind === 'event' ? `/pages/event-edit/index?id=${encodeURIComponent(result.targetId)}` : `/pages/diary/index?date=${encodeURIComponent(result.date)}`;
      wx.redirectTo({ url, fail: () => { if (this.data.active && this.data.viewEpoch === view) this.setData({ error: '暂时无法打开，请重试。' }); } });
    } catch (error) { if (this.data.active && this.data.viewEpoch === view) this.setData({ error: errorText(error) }); }
    finally { if (this.data.active && this.data.viewEpoch === view) this.setData({ loading: false }); }
  },
  onHome() { wx.switchTab({ url: '/pages/calendar/index' }); },
  onShareAppMessage() { return contentShareCard(null); },
});
