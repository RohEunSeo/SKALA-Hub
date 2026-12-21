<script setup>
// 화면 하단 토스트 알림 - App.vue에 한 번만 마운트
import { computed } from 'vue'
import { useToastStore } from '../stores/toast'

const toastStore = useToastStore()

function runAction(action) {
  toastStore.hide()
  action.onClick()
}

// 오류 알림은 첫 줄 = 제목, "1. "로 시작하는 줄 = 단계, 나머지 = 보충 문구로 나눠 보여준다
const errorParts = computed(() => {
  const [title, ...rest] = toastStore.message.split('\n')
  const steps = rest.filter((l) => /^\d\.\s/.test(l)).map((l) => l.replace(/^\d\.\s/, ''))
  const notes = rest.filter((l) => !/^\d\.\s/.test(l))
  return { title, steps, notes }
})
</script>

<template>
  <Transition name="toast-fade">
    <div v-if="toastStore.visible && toastStore.type === 'error'" class="toast-error" role="alert">
      <span class="toast-error-close" @click="toastStore.hide">✕</span>
      <strong class="toast-error-title">{{ errorParts.title }}</strong>
      <ol v-if="errorParts.steps.length" class="toast-error-steps">
        <li v-for="(step, i) in errorParts.steps" :key="i">
          <span class="toast-error-num">{{ i + 1 }}</span>
          <span>{{ step }}</span>
        </li>
      </ol>
      <p v-for="(note, i) in errorParts.notes" :key="`n${i}`" class="toast-error-note">{{ note }}</p>
      <div v-if="toastStore.actions.length" class="toast-error-actions">
        <button
          v-for="(action, i) in toastStore.actions"
          :key="i"
          type="button"
          class="toast-error-action"
          :class="{ secondary: !action.primary }"
          @click="runAction(action)"
        >
          {{ action.label }}
        </button>
      </div>
    </div>
    <div v-else-if="toastStore.visible" class="toast">
      <span class="toast-message">{{ toastStore.message }}</span>
      <span v-if="toastStore.actionLabel" class="toast-action" @click="toastStore.triggerAction">
        {{ toastStore.actionLabel }}
      </span>
      <span class="toast-close" @click="toastStore.hide">✕</span>
    </div>
  </Transition>
</template>

<style scoped>
.toast {
  position: fixed;
  bottom: 32px;
  left: 50%;
  transform: translateX(-50%);
  background: #1a1a2e;
  color: #fff;
  padding: 14px 20px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  gap: 16px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25);
  z-index: 1000;
  font-size: 13.5px;
  white-space: nowrap;
}

.toast-error {
  position: fixed;
  top: 24px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 1400;
  width: min(420px, calc(100vw - 32px));
  padding: 20px 22px 18px;
  background: #f6f4ff;
  border: 1px solid #ddd6fb;
  border-radius: 18px;
  box-shadow: 0 12px 32px rgba(74, 63, 143, 0.2);
}

.toast-error-close {
  position: absolute;
  top: 14px;
  right: 16px;
  cursor: pointer;
  color: #9a93c9;
  font-size: 12px;
}

.toast-error-close:hover {
  color: #4a3f8f;
}

.toast-error-title {
  display: block;
  padding-right: 20px;
  font-size: 15.5px;
  font-weight: 700;
  color: #4a3f8f;
}

.toast-error-steps {
  list-style: none;
  margin: 14px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.toast-error-steps li {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  font-size: 13.5px;
  line-height: 1.55;
  color: #1a1a2e;
}

.toast-error-num {
  flex: none;
  width: 20px;
  height: 20px;
  margin-top: 1px;
  border-radius: 50%;
  background: #6c5ce7;
  color: #fff;
  font-size: 11.5px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
}

.toast-error-note {
  margin: 12px 0 0;
  font-size: 12px;
  line-height: 1.5;
  color: #636e72;
}

.toast-error-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 14px;
}

.toast-error-action {
  padding: 9px 18px;
  border: 0;
  border-radius: 10px;
  background: #4a3f8f;
  color: #fff;
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.toast-error-action:hover {
  background: #3b3173;
}

.toast-error-action.secondary {
  background: #ffffff;
  color: #4a3f8f;
  border: 1px solid #ddd6fb;
}

.toast-error-action.secondary:hover {
  background: #efebff;
}

.toast-action {
  color: #a8b4ff;
  font-weight: 700;
  cursor: pointer;
}

.toast-close {
  cursor: pointer;
  opacity: 0.6;
  font-size: 12px;
}

.toast-fade-enter-active,
.toast-fade-leave-active {
  transition: opacity 0.2s ease;
}

.toast-fade-enter-from,
.toast-fade-leave-to {
  opacity: 0;
}
</style>
