import { runtime } from '../../config/runtime';
import { ApiError, acknowledgeMutation, businessAvailable, errorText, loadErrorText } from '../../services/api';
import type { Anniversary, CloudEvent, CloudTodo, CloudDiaryDay } from '../../services/api';
import { clearSpace, contextEpoch, getSession, ensureSession, spaceCache } from '../../services/session';
import { listDiaryMonth } from '../../services/diary';
import { listEvents, listTodos, mutateActivity } from '../../services/activities';
import { listAnniversaries } from '../../services/anniversaries';
import type { AppOptions } from '../../app';
import type { PreviewDay, PreviewMark } from '../../preview/store';
import { anniversaryLabel, formatDayHeading, shiftMonth, todayInShanghai } from '../../utils/date';

Page({
  data: {
    cloudMode: runtime.mode === 'cloud', cloudError: '', cloudLoading: false, cloudSpaceId: '', cloudItems: [] as Anniversary[], cloudEvents: [] as CloudEvent[], cloudEventMonth: '', active: true, viewEpoch: 0, cloudBusy: false, dayAvailable: runtime.mode === 'preview',
    cloudDiaryDays: [] as CloudDiaryDay[], diaryAvailable: runtime.mode === 'preview', diaryLoadError: '',
    cloudTodos: [] as CloudTodo[], cloudTodoMonth: '', todoAvailable: runtime.mode === 'preview', eventsAvailable: runtime.mode === 'preview', todoLoadError: '', todoVersion: 0, todoCompleted: false, todoRetrying: false, todoPendingPayload: '', todoPendingAction: '', todoActionError: '', todoEditEpoch: 0,
    noSpace: false, available: false,
    cloudMonth: '', anniversaryReady: false, anniversaryLoadError: '', anniversaryLoading: false, eventsLoading: false, todoLoading: false, diaryLoading: false,
    today: '', selected: '', month: '', monthTitle: '', heading: '',
    space: { name: '', subtitle: '', cover: 'cat', memberNames: [] as string[] },
    anniversaries: [] as { id: string; name: string; label: string; note: string; cover: string; tone: string }[],
    marks: {} as Record<string, PreviewMark>,
    day: { events: [], todos: [], diary: null } as PreviewDay,
    todoOpen: false, todoDate: '', todoHeading: '', todoId: '', todoText: '', todoInitialText: '',
    todoCount: 0, todoBusy: false, todoError: '',
  },
  onLoad() {
    const today = todayInShanghai(Date.now());
    this.setData({ today, selected: today, month: today.slice(0, 7) });
  },
  onHide() { this.setData({ active: false, cloudLoading: false, cloudBusy: false, todoBusy: false, anniversaryLoading: false, eventsLoading: false, todoLoading: false, diaryLoading: false, viewEpoch: this.data.viewEpoch + 1 }); },
  onUnload() { this.onHide(); },
  onShow() {
    this.setData({ active: true, viewEpoch: this.data.viewEpoch + 1 });
    const app = getApp<AppOptions>();
    const date = app.globalData.pendingCalendarDate;
    if (date) {
      this.setData({ selected: date, month: date.slice(0, 7) });
      app.globalData.pendingCalendarDate = null;
    }
    return this.refresh();
  },
  onPullDownRefresh() {
    const result = runtime.mode === 'cloud' ? this.refreshCloud(true) : this.refresh();
    return Promise.resolve(result).finally(() => wx.stopPullDownRefresh());
  },
  currentCloud(view: number, epoch: number, spaceId: string): boolean { return this.data.active && this.data.viewEpoch === view && contextEpoch() === epoch && getSession()?.currentSpace?.id === spaceId && this.data.cloudSpaceId === spaceId; },
  clearCloud() { this.setData({ available: false, cloudLoading: false, anniversaryLoading: false, eventsLoading: false, todoLoading: false, diaryLoading: false, cloudSpaceId: '', cloudMonth: '', anniversaryReady: false, anniversaryLoadError: '', dayAvailable: false, cloudItems: [], cloudEvents: [], cloudEventMonth: '', anniversaries: [], space: { name: '', cover: 'cat', subtitle: '', memberNames: [] }, marks: {}, day: { events: [], todos: [], diary: null }, todoOpen: false, todoText: '', todoInitialText: '', todoDate: '', todoId: '', todoVersion: 0, todoCompleted: false, todoBusy: false, todoRetrying: false, todoPendingPayload: '', todoPendingAction: '', todoActionError: '', todoLoadError: '', cloudTodos: [], cloudTodoMonth: '', todoAvailable: false, eventsAvailable: false, cloudDiaryDays: [], diaryAvailable: false, diaryLoadError: '' }); },
  prepareCloudMonth() {
    const month = this.data.month, selected = this.data.selected;
    const presentation = { monthTitle: `${Number(month.slice(0, 4))}年 ${Number(month.slice(5, 7))}月`, heading: formatDayHeading(selected) };
    if (this.data.cloudMonth !== month) this.setData({ ...presentation, cloudMonth: month, cloudEvents: [], cloudEventMonth: '', cloudTodos: [], cloudTodoMonth: '', cloudDiaryDays: [], eventsAvailable: false, todoAvailable: false, diaryAvailable: false, dayAvailable: false, eventsLoading: true, todoLoading: true, diaryLoading: true, todoLoadError: '', diaryLoadError: '', marks: {}, day: { events: [], todos: [], diary: null } });
    else if (this.data.monthTitle !== presentation.monthTitle || this.data.heading !== presentation.heading) this.setData(presentation);
  },
  async refreshCloud(force = false) {
    if (!this.data.active) return;
    const view = this.data.viewEpoch + 1; this.setData({ viewEpoch: view, noSpace: false, cloudError: '', todoBusy: false });
    if (!businessAvailable()) { this.clearCloud(); this.setData({ cloudLoading: false, cloudError: '双人空间还在准备中，请稍后再来。' }); return; }
    const known = getSession()?.currentSpace?.id;
    if (this.data.cloudSpaceId && known !== this.data.cloudSpaceId) this.clearCloud();
    this.prepareCloudMonth(); this.setData({ cloudLoading: true });
    try {
      const session = await ensureSession(force);
      if (!this.data.active || this.data.viewEpoch !== view) return;
      const space = session?.currentSpace;
      if (!space) { this.clearCloud(); this.setData({ noSpace: true, cloudError: '' }); return; }
      if (this.data.cloudSpaceId !== space.id) this.clearCloud();
      const epoch = contextEpoch();
      const today = todayInShanghai(Date.now());
      const month = this.data.month;
      this.prepareCloudMonth();
      this.setData({ available: true, cloudLoading: true, cloudSpaceId: space.id, today, space: { name: space.name, cover: space.coverKey, subtitle: space.members.map(member => member.displayName === '空间成员' ? (member.id === session.user?.id ? '我' : '另一位成员') : member.displayName).join(' · '), memberNames: space.members.map(member => member.displayName) }, anniversaryLoading: true, eventsLoading: true, todoLoading: true, diaryLoading: true, anniversaryLoadError: '', todoLoadError: '', diaryLoadError: '' });
      this.renderCloudDay(); this.restoreCloudTodo();
      const current = () => {
        if (!this.data.active || this.data.viewEpoch !== view) return false;
        if (getSession()?.currentSpace?.id !== space.id) { this.clearCloud(); return false; }
        return this.currentCloud(view, epoch, space.id);
      };
      const read = async <T>(request: Promise<T>, apply: (items: T) => void, reject: (error: unknown) => void) => {
        try { const items = await request; if (current()) apply(items); }
        catch (error) {
          if (error instanceof ApiError && error.code === 'FORBIDDEN' && this.data.active && this.data.viewEpoch === view) {
            clearSpace(space.id); this.clearCloud(); this.setData({ cloudLoading: false, noSpace: !getSession()?.currentSpace }); return;
          }
          if (current()) reject(error);
        }
      };
      await Promise.all([
        read(listAnniversaries(space.id, !force), items => {
          this.setData({ anniversaryReady: true, anniversaryLoading: false, cloudItems: items, anniversaries: items.map(item => ({ ...item, label: anniversaryLabel(item.date, today) })) });
        }, error => this.setData({ anniversaryLoading: false, anniversaryLoadError: loadErrorText(error, '纪念日') })),
        read(listEvents(space.id, month, !force), items => {
          this.setData({ eventsLoading: false, eventsAvailable: true, dayAvailable: true, cloudEvents: items, cloudEventMonth: month }); this.renderCloudDay();
        }, error => this.setData({ eventsLoading: false, cloudError: loadErrorText(error, '活动') })),
        read(listTodos(space.id, month, !force), items => {
          this.setData({ todoLoading: false, todoAvailable: true, dayAvailable: true, cloudTodos: items, cloudTodoMonth: month }); this.renderCloudDay();
        }, error => this.setData({ todoLoading: false, todoLoadError: loadErrorText(error, '待办') })),
        read(listDiaryMonth(space.id, month, !force), items => {
          this.setData({ diaryLoading: false, diaryAvailable: true, dayAvailable: true, cloudDiaryDays: items }); this.renderCloudDay();
        }, error => this.setData({ diaryLoading: false, diaryLoadError: loadErrorText(error, '日记') })),
      ]);
    } catch (error) {
      if (!this.data.active || this.data.viewEpoch !== view) return;
      if (error instanceof ApiError && error.code === 'FORBIDDEN') { if (this.data.cloudSpaceId) clearSpace(this.data.cloudSpaceId); this.clearCloud(); }
      if (this.data.cloudSpaceId && getSession()?.currentSpace?.id !== this.data.cloudSpaceId) this.clearCloud();
      this.setData({ cloudError: loadErrorText(error, '空间') });
    } finally { if (this.data.active && this.data.viewEpoch === view) this.setData({ cloudLoading: false, anniversaryLoading: false, eventsLoading: false, todoLoading: false, diaryLoading: false }); }
  },
  refresh() {
    if (runtime.mode === 'cloud') return this.refreshCloud();
    const store = getApp<AppOptions>().globalData.previewStore;
    if (!store) { this.setData({ available: false }); return; }
    const today = todayInShanghai(Date.now());
    const month = this.data.month || today.slice(0, 7);
    const selected = this.data.selected || today;
    this.setData({
      available: true, today, month, selected,
      monthTitle: `${Number(month.slice(0, 4))}年 ${Number(month.slice(5, 7))}月`,
      heading: formatDayHeading(selected),
      space: store.getSpace(),
      anniversaries: store.getAnniversaries().map(item => ({ ...item, label: anniversaryLabel(item.date, today) })),
      marks: store.getMonthMarks(month),
      day: store.getDay(selected),
    });
  },
  onSelectDate(event: WechatMiniprogram.CustomEvent<{ date: string }>) {
    const selected = event.detail.date;
    try { formatDayHeading(selected); }
    catch { wx.showToast({ title: '请选择有效日期', icon: 'none' }); return; }
    this.setData({ selected, month: selected.slice(0, 7) });
    if (runtime.mode === 'cloud' && this.data.available && this.data.cloudMonth === selected.slice(0, 7)) { this.setData({ heading: formatDayHeading(selected) }); this.renderCloudDay(); return; }
    this.refresh();
  },
  onShiftMonth(event: WechatMiniprogram.TouchEvent) {
    this.shiftCalendarMonth(Number(event.currentTarget.dataset.offset));
  },
  onSwipeMonth(event: WechatMiniprogram.CustomEvent<{ offset: number }>) { this.shiftCalendarMonth(event.detail.offset); },
  shiftCalendarMonth(offset: number) {
    if (offset !== -1 && offset !== 1) return;
    try { this.showMonth(shiftMonth(this.data.month, offset)); }
    catch { wx.showToast({ title: '已到支持的月份边界', icon: 'none' }); }
  },
  showMonth(month: string) {
    if (month === this.data.month) return;
    this.setData({ month, selected: `${month}-01` }); this.refresh();
  },
  onChooseMonth(event: WechatMiniprogram.CustomEvent<{ value: string }>) {
    try { this.showMonth(shiftMonth(event.detail.value, 0)); }
    catch { wx.showToast({ title: '请选择有效的年份和月份', icon: 'none' }); }
  },
  onToday() {
    const today = todayInShanghai(Date.now());
    this.setData({ selected: today, month: today.slice(0, 7) });
    this.refresh();
  },
  renderCloudDay(selected?: string) {
    selected = selected || this.data.selected;
    const marks: Record<string, PreviewMark> = {};
    for (const event of this.data.cloudEvents) { if (!marks[event.date]) marks[event.date] = { eventCount: 0, incompleteTodoCount: 0, hasDiary: false }; marks[event.date].eventCount += 1; }
    for (const todo of this.data.cloudTodos) { if (todo.completed) continue; if (!marks[todo.date]) marks[todo.date] = { eventCount: 0, incompleteTodoCount: 0, hasDiary: false }; marks[todo.date].incompleteTodoCount += 1; }
    for (const day of this.data.cloudDiaryDays) { if (!day.entryCount) continue; if (!marks[day.date]) marks[day.date] = { eventCount: 0, incompleteTodoCount: 0, hasDiary: false }; marks[day.date].hasDiary = true; }
    this.setData({ marks, day: { events: this.data.cloudEvents.filter(event => event.date === selected), todos: this.data.cloudTodos.filter(todo => todo.date === selected), diary: this.data.cloudDiaryDays.find(day => day.date === selected && day.entryCount > 0) || null } });
  },
  restoreCloudTodo() {
    const drafts = spaceCache[this.data.cloudSpaceId]?.drafts, raw = drafts?.['todo:editor'];
    if (raw) {
      const draft = JSON.parse(raw) as { id: string; date: string; text: string; initialText: string; version: number; completed: boolean; pendingPayload: string };
      this.setData({ todoOpen: true, todoId: draft.id, todoDate: draft.date, todoHeading: formatDayHeading(draft.date), todoText: draft.text, todoInitialText: draft.initialText, todoVersion: draft.version, todoCompleted: draft.completed, todoPendingPayload: draft.pendingPayload, todoRetrying: !!draft.pendingPayload, todoCount: Array.from(draft.text).length });
    }
    this.setData({ todoPendingAction: drafts?.['todo:action'] || '' });
  },
  keepCloudTodo() {
    const id = this.data.cloudSpaceId;
    if (!this.data.active || getSession()?.currentSpace?.id !== id || !this.data.todoOpen) return;
    const cache = spaceCache[id]; if (!cache) return; cache.drafts = cache.drafts || {};
    if (!this.data.todoPendingPayload) { delete cache.drafts['todo:editor']; return; }
    cache.drafts['todo:editor'] = JSON.stringify({ id: this.data.todoId, date: this.data.todoDate, text: this.data.todoText, initialText: this.data.todoInitialText, version: this.data.todoVersion, completed: this.data.todoCompleted, pendingPayload: this.data.todoPendingPayload });
  },
  openCloudTodo(id = '') {
    if (!this.data.active || !this.data.todoAvailable || this.data.todoOpen || this.data.todoPendingAction || this.data.todoBusy || getSession()?.currentSpace?.id !== this.data.cloudSpaceId) return;
    const item = id ? this.data.cloudTodos.find(todo => todo.id === id && todo.date === this.data.selected) : null;
    if (id && !item) return;
    this.setData({ todoOpen: true, todoDate: item?.date || this.data.selected, todoHeading: formatDayHeading(item?.date || this.data.selected), todoId: id, todoText: item?.text || '', todoInitialText: item?.text || '', todoVersion: item?.version || 0, todoCompleted: item?.completed || false, todoCount: Array.from(item?.text || '').length, todoError: '', todoPendingPayload: '', todoRetrying: false, todoEditEpoch: this.data.todoEditEpoch + 1 });
    this.keepCloudTodo();
  },
  applyCloudTodo(item: CloudTodo | null, id: string) {
    const items = this.data.cloudTodos.filter(todo => todo.id !== id);
    if (item && item.date.startsWith(this.data.month + '-')) items.push(item);
    items.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    this.setData({ cloudTodos: items }); this.renderCloudDay();
  },
  async saveCloudTodo() {
    const spaceId = this.data.cloudSpaceId, epoch = contextEpoch(), view = this.data.viewEpoch, editor = this.data.todoEditEpoch;
    if (!this.data.active || !this.data.todoOpen || this.data.todoBusy || this.data.todoPendingAction || getSession()?.currentSpace?.id !== spaceId) return;
    const payload = this.data.todoPendingPayload ? JSON.parse(this.data.todoPendingPayload) as Record<string, unknown> : { spaceId, date: this.data.todoDate, text: this.data.todoText.trim(), completed: this.data.todoCompleted, ...(this.data.todoId ? { id: this.data.todoId, expectedVersion: this.data.todoVersion } : {}) };
    this.setData({ todoBusy: true, todoPendingPayload: JSON.stringify(payload), todoRetrying: true, todoError: '' }); this.keepCloudTodo();
    try {
      const result = await mutateActivity('todo.save', payload, () => this.currentCloud(view, epoch, spaceId) && this.data.todoEditEpoch === editor);
      if (!this.currentCloud(view, epoch, spaceId) || this.data.todoEditEpoch !== editor) { if (this.data.active && this.data.viewEpoch === view && getSession()?.currentSpace?.id !== spaceId) this.clearCloud(); return; }
      acknowledgeMutation('todo.save', payload); this.applyCloudTodo(result.item, result.item.id); this.closeTodo();
      wx.showToast({ title: '已保存', icon: 'none' });
    } catch (error) {
      if (!this.data.active || this.data.viewEpoch !== view || this.data.todoEditEpoch !== editor) return;
      if (getSession()?.currentSpace?.id !== spaceId) { this.clearCloud(); return; }
      if (error instanceof ApiError && !error.uncertain && error.code !== 'PENDING_CHANGED') { this.setData({ todoRetrying: false, todoPendingPayload: '' }); this.keepCloudTodo(); }
      this.setData({ todoError: errorText(error) });
    } finally { if (this.data.active && this.data.viewEpoch === view) this.setData({ todoBusy: false }); }
  },
  async runTodoAction(action: 'todo.complete' | 'todo.delete', payload: Record<string, unknown>) {
    const spaceId = this.data.cloudSpaceId, epoch = contextEpoch(), view = this.data.viewEpoch;
    if (!this.data.active || this.data.todoBusy || getSession()?.currentSpace?.id !== spaceId) return;
    const cache = spaceCache[spaceId]; if (!cache) return; cache.drafts = cache.drafts || {};
    const pending = JSON.stringify({ action, payload }); cache.drafts['todo:action'] = pending;
    this.setData({ todoBusy: true, todoPendingAction: pending, todoActionError: '' });
    try {
      const result = await mutateActivity(action, payload, () => this.currentCloud(view, epoch, spaceId));
      if (!this.currentCloud(view, epoch, spaceId)) { if (this.data.active && this.data.viewEpoch === view && getSession()?.currentSpace?.id !== spaceId) this.clearCloud(); return; }
      acknowledgeMutation(action, payload); delete cache.drafts['todo:action'];
      this.setData({ todoPendingAction: '' }); this.applyCloudTodo('item' in result ? result.item : null, String(payload.id));
      if (action === 'todo.delete' && this.data.todoId === payload.id) this.closeTodo();
    } catch (error) {
      if (!this.data.active || this.data.viewEpoch !== view) return;
      if (getSession()?.currentSpace?.id !== spaceId) { this.clearCloud(); return; }
      if (error instanceof ApiError && !error.uncertain && error.code !== 'PENDING_CHANGED') { delete cache.drafts['todo:action']; this.setData({ todoPendingAction: '' }); }
      this.setData({ todoActionError: errorText(error) });
    } finally { if (this.data.active && this.data.viewEpoch === view) this.setData({ todoBusy: false }); }
  },
  onRetryTodoAction() {
    if (!this.data.todoPendingAction) return;
    const pending = JSON.parse(this.data.todoPendingAction) as { action: 'todo.complete' | 'todo.delete'; payload: Record<string, unknown> };
    return this.runTodoAction(pending.action, pending.payload);
  },
  onReloadTodo() {
    if (this.data.todoBusy || this.data.todoRetrying || !this.data.todoId) return;
    const view = this.data.viewEpoch, editor = this.data.todoEditEpoch, epoch = contextEpoch(), spaceId = this.data.cloudSpaceId, id = this.data.todoId, date = this.data.todoDate;
    wx.showModal({ title: '放弃修改并载入最新待办？', content: '未提交的修改会丢弃。', confirmText: '载入最新', success: async result => {
      if (!result.confirm || !this.currentCloud(view, epoch, spaceId) || this.data.todoEditEpoch !== editor) return;
      this.setData({ todoBusy: true });
      try {
        const items = await listTodos(spaceId, date.slice(0, 7));
        if (!this.currentCloud(view, epoch, spaceId) || this.data.todoEditEpoch !== editor) { if (this.data.active && this.data.viewEpoch === view && getSession()?.currentSpace?.id !== spaceId) this.clearCloud(); return; }
        const item = items.find(todo => todo.id === id && todo.date === date);
        if (!item) { this.closeTodo(); this.setData({ todoActionError: '这条待办已被移除。' }); return; }
        this.setData({ todoText: item.text, todoInitialText: item.text, todoVersion: item.version, todoCompleted: item.completed, todoCount: Array.from(item.text).length, todoError: '' }); this.keepCloudTodo();
      } catch (error) { if (this.data.active && this.data.viewEpoch === view) { if (getSession()?.currentSpace?.id !== spaceId) this.clearCloud(); else this.setData({ todoError: errorText(error) }); } }
      finally { if (this.data.active && this.data.viewEpoch === view) this.setData({ todoBusy: false }); }
    } });
  },
  onAddTodo() {
    if (runtime.mode === 'cloud') { this.openCloudTodo(); return; }
    if (this.data.todoOpen) return;
    this.setData({ todoOpen: true, todoDate: this.data.selected, todoHeading: formatDayHeading(this.data.selected), todoId: '', todoText: '', todoInitialText: '', todoCount: 0, todoError: '' });
  },
  onEditTodo(event: WechatMiniprogram.CustomEvent<{ id: string }>) {
    if (runtime.mode === 'cloud') { this.openCloudTodo(event.detail.id); return; }
    if (this.data.todoOpen) return;
    const item = this.data.day.todos.find(todo => todo.id === event.detail.id);
    if (!item) return;
    this.setData({ todoOpen: true, todoDate: this.data.selected, todoHeading: formatDayHeading(this.data.selected), todoId: item.id, todoText: item.text, todoInitialText: item.text, todoCount: Array.from(item.text).length, todoError: '' });
  },
  onTodoInput(event: WechatMiniprogram.CustomEvent<{ value: string }>) {
    if (this.data.todoBusy || this.data.todoRetrying) return;
    this.setData({ todoText: event.detail.value, todoCount: Array.from(event.detail.value).length, todoError: '' });
    if (runtime.mode === 'cloud') this.keepCloudTodo();
  },
  closeTodo() {
    if (runtime.mode === 'cloud') { const drafts = spaceCache[this.data.cloudSpaceId]?.drafts; if (drafts) delete drafts['todo:editor']; }
    this.setData({ todoOpen: false, todoText: '', todoInitialText: '', todoError: '', todoCount: 0, todoVersion: 0, todoCompleted: false, todoPendingPayload: '', todoRetrying: false, todoEditEpoch: this.data.todoEditEpoch + 1 });
  },
  onCloseTodo() {
    if (this.data.todoBusy || this.data.todoRetrying) return;
    const view = this.data.viewEpoch, editor = this.data.todoEditEpoch;
    if (this.data.todoText === this.data.todoInitialText) { this.closeTodo(); return; }
    wx.showModal({ title: '放弃这次修改？', content: '待办尚未保存，放弃后需要重新填写。', confirmText: '放弃修改', success: result => { if (result.confirm && (runtime.mode !== 'cloud' || (this.data.active && this.data.viewEpoch === view && this.data.todoEditEpoch === editor))) this.closeTodo(); } });
  },
  onTodoSheetTap() {},
  onSaveTodo() {
    if (runtime.mode === 'cloud') return this.saveCloudTodo();
    if (!this.data.todoOpen || this.data.todoBusy) return;
    const store = getApp<AppOptions>().globalData.previewStore;
    if (!store) { this.setData({ todoError: '暂时无法保存，请稍后重试' }); return; }
    this.setData({ todoBusy: true });
    try {
      const existing = store.todos.list(this.data.todoDate).find(item => item.id === this.data.todoId);
      store.todos.save({ date: this.data.todoDate, id: this.data.todoId || undefined, text: this.data.todoText, completed: existing?.completed || false });
      this.closeTodo(); this.refresh();
      wx.showToast({ title: '已保留到本次预览', icon: 'none' });
    } catch (error) { this.setData({ todoError: (error as Error).message }); }
    finally { this.setData({ todoBusy: false }); }
  },
  onToggleTodo(event: WechatMiniprogram.CustomEvent<{ id: string; completed: boolean }>) {
    if (runtime.mode === 'cloud') {
      const item = this.data.cloudTodos.find(todo => todo.id === event.detail.id && todo.date === this.data.selected);
      if (!item || this.data.todoBusy || this.data.todoOpen || this.data.todoPendingAction || !this.data.todoAvailable) return;
      return this.runTodoAction('todo.complete', { spaceId: this.data.cloudSpaceId, id: item.id, date: item.date, expectedVersion: item.version, completed: event.detail.completed });
    }
    const store = getApp<AppOptions>().globalData.previewStore;
    if (!store) { wx.showToast({ title: '暂时无法更新待办', icon: 'none' }); return; }
    try { store.todos.setCompleted({ date: this.data.selected, id: event.detail.id, completed: event.detail.completed }); this.refresh(); }
    catch (error) { wx.showToast({ title: (error as Error).message, icon: 'none' }); }
  },
  onDeleteTodo(event: WechatMiniprogram.CustomEvent<{ id: string }>) {
    if (runtime.mode === 'cloud') {
      const item = this.data.cloudTodos.find(todo => todo.id === event.detail.id && todo.date === this.data.selected);
      const view = this.data.viewEpoch;
      if (!item || this.data.todoBusy || this.data.todoPendingAction || !this.data.todoAvailable) return;
      wx.showModal({ title: '移除这条待办？', content: '只移除这条共享待办，活动和日记会保留。', confirmText: '移除待办', success: async result => {
        if (!result.confirm || !this.data.active || this.data.viewEpoch !== view) return;
        return this.runTodoAction('todo.delete', { spaceId: this.data.cloudSpaceId, id: item.id, date: item.date, expectedVersion: item.version });
      } }); return;
    }
    const date = this.data.selected; const id = event.detail.id;
    if (!this.data.day.todos.some(item => item.id === id)) return;
    wx.showModal({ title: '移除这条待办？', content: '此处只修改本次预览，活动和日记会保留。', confirmText: '移除待办', success: result => {
      if (!result.confirm) return;
      const store = getApp<AppOptions>().globalData.previewStore;
      if (!store) { wx.showToast({ title: '暂时无法移除待办', icon: 'none' }); return; }
      try { store.todos.remove({ date, id }); this.refresh(); }
      catch (error) { wx.showToast({ title: (error as Error).message, icon: 'none' }); }
    } });
  },
  onAddEvent() {
    wx.navigateTo({ url: `/pages/event-edit/index?date=${this.data.selected}` }); },
  onOpenEvent(event: WechatMiniprogram.CustomEvent<{ id: string }>) {
    wx.navigateTo({ url: `/pages/event-edit/index?id=${encodeURIComponent(event.detail.id)}` }); },
  onSpaceManagement() { if (this.data.noSpace && !getSession()?.currentSpace) { wx.navigateTo({ url: '/pages/onboarding/index' }); return; } wx.switchTab({ url: '/pages/us/index' }); },
  onOpenUs() { wx.switchTab({ url: '/pages/us/index' }); },
  onOpenDiary() {
    if (runtime.mode === 'cloud' && !this.data.diaryAvailable) return; wx.navigateTo({ url: `/pages/diary/index?date=${this.data.selected}` }); },
});
