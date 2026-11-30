import { PreviewDay } from '../../preview/store';

Component({
  properties: {
    diaryAvailable: { type: Boolean, value: true },
    todoAvailable: { type: Boolean, value: true },
    eventsAvailable: { type: Boolean, value: true },
    eventsLoading: { type: Boolean, value: false },
    todoLoading: { type: Boolean, value: false },
    diaryLoading: { type: Boolean, value: false },
    todoBusy: { type: Boolean, value: false },
    cloudMode: { type: Boolean, value: false },
    day: { type: Object, value: { events: [], todos: [], diary: null } as PreviewDay },
    heading: { type: String, value: '' },
    isToday: { type: Boolean, value: false },
  },
  methods: {
    onOpenDiary() { this.triggerEvent('opendiary'); },
    onAddEvent() { this.triggerEvent('addevent'); },
    onOpenEvent(event: WechatMiniprogram.TouchEvent) { this.triggerEvent('openevent', { id: event.currentTarget.dataset.id }); },
    onAddTodo() { this.triggerEvent('addtodo'); },
    onEditTodo(event: WechatMiniprogram.TouchEvent) { this.triggerEvent('edittodo', { id: event.currentTarget.dataset.id }); },
    onDeleteTodo(event: WechatMiniprogram.TouchEvent) { this.triggerEvent('deletetodo', { id: event.currentTarget.dataset.id }); },
    onToggleTodo(event: WechatMiniprogram.TouchEvent) {
      const item = this.data.day.todos.find(todo => todo.id === event.currentTarget.dataset.id);
      if (item) this.triggerEvent('toggletodo', { id: item.id, completed: !item.completed });
    },
  },
});
