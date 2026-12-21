<script setup>
// 화면 하단 토스트 알림 - App.vue에 한 번만 마운트
import { computed } from 'vue'
import { useToastStore } from '../stores/toast'

const toastStore = useToastStore()

// 오류 알림은 첫 줄 = 제목, "1. "로 시작하는 줄 = 단계, 나머지 = 보충 문구로 나눠 보여준다
const errorParts = computed(() => {
  const [title, ...rest] = toastStore.message.split('\n')
  // 단계 문장을 {퍼즐} 기준으로 쪼갠다 - 홀수 번째 조각이 아이콘 자리
  const steps = rest
    .filter((l) => /^\d\.\s/.test(l))
    .map((l) => l.replace(/^\d\.\s/, '').split(/(\{퍼즐\})/))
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
          <span>
            <template v-for="(part, j) in step" :key="j">
              <!-- 크롬 주소창 오른쪽의 확장 프로그램(퍼즐) 아이콘 모양 그대로 -->
              <svg
                v-if="part === '{퍼즐}'"
                class="toast-error-puzzle"
                viewBox="0 0 24 24"
                aria-label="확장 프로그램 아이콘"
                role="img"
              >
                <path
                  d="M20.5 11H19V7a2 2 0 0 0-2-2h-4V3.5a2.5 2.5 0 0 0-5 0V5H4a2 2 0 0 0-2 2v3.8h1.5a2.7 2.7 0 0 1 0 5.4H2V20a2 2 0 0 0 2 2h3.8v-1.5a2.7 2.7 0 0 1 5.4 0V22H17a2 2 0 0 0 2-2v-4h1.5a2.5 2.5 0 0 0 0-5z"
                />
              </svg>
              <template v-else>{{ part }}</template>
            </template>
          </span>
        </li>
      </ol>
      <p v-for="(note, i) in errorParts.notes" :key="`n${i}`" class="toast-error-note">{{ note }}</p>
      <button v-if="toastStore.actionLabel" type="button" class="toast-error-action" @click="toastStore.triggerAction">
        {{ toastStore.actionLabel }}
      </button>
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

.toast-error-puzzle {
  display: inline-block;
  width: 18px;
  height: 18px;
  margin: -3px 2px;
  vertical-align: middle;
  fill: none;
  stroke: #5a4a42;
  stroke-width: 2;
  stroke-linejoin: round;
}

.toast-error-note {
  margin: 12px 0 0;
  font-size: 12px;
  line-height: 1.5;
  color: #636e72;
}

.toast-error-action {
  margin-top: 14px;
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
