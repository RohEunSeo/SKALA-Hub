// 토스트 알림 - 기본은 화면 하단(저장하기 등 액션 피드백), type: 'error'면 화면 위쪽에 빨간색으로 (놓치면 안 되는 오류 안내)
import { defineStore } from 'pinia'
import { ref } from 'vue'

export const useToastStore = defineStore('toast', () => {
  const message = ref('')
  const actionLabel = ref('')
  const actionFn = ref(null)
  const visible = ref(false)
  const type = ref('default')
  let hideTimer = null

  function show(newMessage, { actionLabel: label = '', onAction = null, duration = 4000, type: toastType = 'default' } = {}) {
    message.value = newMessage
    type.value = toastType
    actionLabel.value = label
    actionFn.value = onAction
    visible.value = true
    clearTimeout(hideTimer)
    hideTimer = setTimeout(hide, duration)
  }

  function hide() {
    visible.value = false
  }

  function triggerAction() {
    actionFn.value?.()
    hide()
  }

  return { message, actionLabel, visible, type, show, hide, triggerAction }
})
