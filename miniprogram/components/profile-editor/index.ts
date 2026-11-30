import { animalAvatars, avatarSource, prepareNativeAvatar } from '../../services/profile';
import type { ProfileInput } from '../../services/profile';
import type { Member } from '../../services/api';
Component({
  properties: { user: { type: Object, value: null }, pending: { type: Object, value: null }, busy: { type: Boolean, value: false }, locked: { type: Boolean, value: false }, disabled: { type: Boolean, value: false }, error: { type: String, value: '' }, saveLabel: { type: String, value: '保存资料' } },
  data: { nickname: '', avatarKey: 'cat', avatarImage: '', avatarSrc: '/assets/pixel/cat.png', animals: animalAvatars, preparing: false, localError: '', dirty: false, userId: '', generation: 0 },
  observers: {
    'user, pending': function(user: Member | null, pending: ProfileInput | null) {
      if (!user) return;
      if (pending || user.id !== this.data.userId || !this.data.dirty) {
        const value = pending || user;
        this.setData({ userId: user.id, nickname: value.displayName === '空间成员' ? '' : value.displayName, avatarKey: value.avatarKey || user.avatarKey, avatarImage: value.avatarImage || '', avatarSrc: avatarSource({ avatarKey: value.avatarKey || user.avatarKey, avatarImage: value.avatarImage }), dirty: false });
      }
    },
  },
  lifetimes: { detached() { this.setData({ generation: this.data.generation + 1 }); } },
  methods: {
    onNicknameInput(event: WechatMiniprogram.CustomEvent<{ value: string }>) { if (!this.data.busy && !this.data.pending && !this.data.locked) this.setData({ nickname: event.detail.value, dirty: true, localError: '' }); },
    onAnimal(event: WechatMiniprogram.TouchEvent) {
      if (this.data.busy || this.data.pending || this.data.locked || this.data.preparing) return;
      const key = event.currentTarget.dataset.key;
      if (!animalAvatars.some(item => item.key === key)) return;
      this.setData({ avatarKey: key, avatarImage: '', avatarSrc: avatarSource({ avatarKey: key }), dirty: true, localError: '' });
    },
    async onChooseAvatar(event: WechatMiniprogram.CustomEvent<{ avatarUrl: string }>) {
      if (this.data.busy || this.data.pending || this.data.locked || this.data.preparing || !event.detail.avatarUrl) return;
      const generation = this.data.generation;
      this.setData({ preparing: true, localError: '' });
      try { const avatarImage = await prepareNativeAvatar(event.detail.avatarUrl); if (generation === this.data.generation) this.setData({ avatarKey: 'native', avatarImage, avatarSrc: avatarSource({ avatarKey: 'native', avatarImage }), dirty: true }); }
      catch { if (generation === this.data.generation) this.setData({ localError: '这张头像暂时无法使用，请重新选择。' }); }
      finally { if (generation === this.data.generation) this.setData({ preparing: false }); }
    },
    onSubmit() {
      if (this.data.busy || this.data.preparing || this.data.disabled) return;
      const name = this.data.nickname.trim();
      if (!name || Array.from(name).length > 30) { this.setData({ localError: '请填写不超过30字的昵称。' }); return; }
      this.triggerEvent('submit', this.data.pending || { displayName: name, avatarKey: this.data.avatarKey, ...(this.data.avatarKey === 'native' ? { avatarImage: this.data.avatarImage } : {}) });
    },
  },
});
