import { monthGrid, formatDayHeading } from '../../utils/date';
import { PreviewMark } from '../../preview/store';

Component({
  properties: {
    month: { type: String, value: '' },
    selected: { type: String, value: '' },
    today: { type: String, value: '' },
    marks: { type: Object, value: {} as Record<string, PreviewMark> },
  },
  data: {
    gesture: null as { x: number; y: number; id: number; axis: string } | null,
    skipTap: false,
    weekdays: ['一', '二', '三', '四', '五', '六', '日'],
    cells: [] as { date: string; day: number; inMonth: boolean; selectable: boolean; eventCount: number; incompleteTodoCount: number; hasDiary: boolean }[],
  },
  observers: {
    'month, marks': function (month: string, marks: Record<string, PreviewMark>) {
      if (!month) return;
      this.setData({
        cells: monthGrid(month).map(cell => ({
          ...cell,
          selectable: /^\d{4}-\d{2}-\d{2}$/.test(cell.date) && !cell.date.startsWith('0000-'),
          eventCount: marks[cell.date]?.eventCount || 0,
          incompleteTodoCount: marks[cell.date]?.incompleteTodoCount || 0,
          hasDiary: marks[cell.date]?.hasDiary || false,
        })),
      });
    },
  },
  methods: {
    onTouchStart(event: WechatMiniprogram.TouchEvent) {
      const touch = event.touches.length === 1 ? event.touches[0] : null;
      this.setData({ gesture: touch ? { x: touch.clientX, y: touch.clientY, id: touch.identifier, axis: '' } : null, skipTap: !touch });
    },
    onTouchMove(event: WechatMiniprogram.TouchEvent) {
      const gesture = this.data.gesture;
      if (!gesture) return;
      if (event.touches.length !== 1 || event.touches[0].identifier !== gesture.id) { this.onTouchCancel(); return; }
      const touch = event.touches[0];
      const x = Math.abs(touch.clientX - gesture.x); const y = Math.abs(touch.clientY - gesture.y);
      if (!gesture.axis && Math.max(x, y) >= 12) this.setData({ gesture: { ...gesture, axis: x > y * 1.5 ? 'x' : 'y' } });
    },
    onTouchCancel() { this.setData({ gesture: null, skipTap: true }); },
    onTouchEnd(event: WechatMiniprogram.TouchEvent) {
      const gesture = this.data.gesture;
      this.setData({ gesture: null });
      if (!gesture || event.touches.length || event.changedTouches.length !== 1) return;
      const touch = event.changedTouches[0];
      if (touch.identifier !== gesture.id) return;
      const x = touch.clientX - gesture.x; const y = touch.clientY - gesture.y;
      const swiped = gesture.axis !== 'y' && Math.abs(x) >= 50 && Math.abs(x) > Math.abs(y) * 1.5;
      this.setData({ skipTap: swiped || gesture.axis === 'y' || Math.max(Math.abs(x), Math.abs(y)) >= 12 });
      if (swiped) this.triggerEvent('shiftmonth', { offset: x < 0 ? 1 : -1 });
    },
    selectDate(event: WechatMiniprogram.TouchEvent) {
      if (this.data.skipTap) return;
      try { formatDayHeading(event.currentTarget.dataset.date); } catch { return; }
      this.triggerEvent('selectdate', { date: event.currentTarget.dataset.date });
    },
  },
});
