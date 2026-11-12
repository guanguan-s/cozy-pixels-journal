Component({
  properties: { items: { type: Array, value: [] as { id: string }[] } },
  data: { current: 0 },
  observers: {
    items(items: { id: string }[]) {
      if (this.data.current >= items.length) this.setData({ current: 0 });
    },
  },
  methods: {
    onChange(event: WechatMiniprogram.CustomEvent<{ current: number }>) {
      this.setData({ current: event.detail.current });
    },
  },
});
