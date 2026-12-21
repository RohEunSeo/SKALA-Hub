<script setup>
// 구글 "이동했다가 돌아오기" 방식의 도착 화면 - 구글이 ?code=...&state=... 를 붙여 돌려보낸다.
// 팝업이 막힌 사람용 대체 경로 (utils/googleAuth.js). 하는 일: state 확인 → 코드를 백엔드로 보내 연동/로그인 → 원래 화면으로.
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { loginWithGoogleCode } from '../api/auth'
import { rememberGoogleLinkedHere } from '../composables/useGoogleLogin'
import { useAuthStore } from '../stores/auth'
import { useMyPageStore } from '../stores/mypage'
import { useToastStore } from '../stores/toast'
import { consumeGoogleRedirect, googleRedirectUri } from '../utils/googleAuth'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const myPageStore = useMyPageStore()
const toastStore = useToastStore()

const message = ref('구글 계정을 확인하고 있습니다...')

onMounted(async () => {
  const { code, state, error } = route.query
  const mode = consumeGoogleRedirect(state)
  const fail = (text, to = { name: 'home' }) => {
    toastStore.show(text, { duration: 6000 })
    router.replace(to)
  }

  // 구글 화면에서 취소했거나, 주소를 직접 열었거나, 확인값(state)이 맞지 않는 경우
  if (error || !code || !mode) return fail('구글 인증이 완료되지 않았습니다. 다시 시도해 주세요.')

  try {
    if (mode === 'link') {
      if (!authStore.isAuthenticated) return fail('로그인이 필요합니다. Slack으로 로그인한 뒤 다시 연동해 주세요.')
      await myPageStore.linkGoogle(code, googleRedirectUri())
      toastStore.show('구글 계정이 연동되었습니다.')
      router.replace({ name: 'mypage' })
    } else {
      const { data } = await loginWithGoogleCode(code, googleRedirectUri())
      rememberGoogleLinkedHere(true)
      authStore.setAuth(data.token)
      router.replace({ name: 'home' })
    }
  } catch (e) {
    const err = e.response?.data?.error
    if (err === 'google_already_linked') fail('이미 다른 계정에 연동된 구글 계정입니다.', { name: 'mypage' })
    else if (err === 'google_not_linked')
      fail('아직 연동되지 않은 구글 계정입니다. Slack으로 로그인한 뒤 마이페이지에서 연동해 주세요.')
    else fail('구글 계정 처리에 실패했습니다. 잠시 후 다시 시도해 주세요.')
  }
})
</script>

<template>
  <div class="gcb">
    <div class="gcb-spinner" aria-hidden="true"></div>
    <p class="gcb-text">{{ message }}</p>
  </div>
</template>

<style scoped>
.gcb {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
  background: #fafafa;
}

.gcb-spinner {
  width: 32px;
  height: 32px;
  border: 3px solid #ddd6fb;
  border-top-color: #6c5ce7;
  border-radius: 50%;
  animation: gcb-spin 0.9s linear infinite;
}

.gcb-text {
  margin: 0;
  font-size: 14px;
  color: #636e72;
}

@keyframes gcb-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
