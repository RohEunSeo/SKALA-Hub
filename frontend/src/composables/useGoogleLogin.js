// 구글 로그인 (수료 후 슬랙 로그인이 막힌 교육생용) - 홈 로그인 배너·로그인 잠금 화면 공용
//
// 로그인 전에는 이 사람이 구글을 연동했는지 알 수 없다. 그래서 버튼을 숨기지 않고 "눈에 덜 띄게" 둔다:
// - 이 브라우저에서 연동한 적이 있거나 슬랙 비활성화 이후면 → 큰 버튼 (prominent)
// - 그 외 → 작은 텍스트 링크 (연동 안 한 사람이 슬랙 대신 누르는 일을 줄임)
// 숨기지 않는 이유: 다른 기기·시크릿 창에서는 브라우저 기록이 없어서, 연동해 둔 사람이 버튼을 못 찾게 된다.
// 연동 안 한 계정으로 누르면 서버가 거절하고(google_not_linked) 안내창으로 슬랙 로그인 → 연동을 유도한다.
import { ref } from 'vue'
import { getSlackLoginUrl, loginWithGoogleCode } from '../api/auth'
import { SLACK_DEACTIVATION_AT } from '../config/googleLinkCampaign'
import { useAuthStore } from '../stores/auth'
import { useToastStore } from '../stores/toast'
import { rememberAfterLogin } from '../utils/afterLogin'
import { googleErrorMessage, googleErrorOptions, requestGoogleAuthCode } from '../utils/googleAuth'

const LINKED_HERE_KEY = 'skala_google_linked_here'

/** 이 브라우저에서 구글 연동이 확인됐을 때 기록 (마이페이지 연동 상태 조회·연동 성공·구글 로그인 성공 시) */
export function rememberGoogleLinkedHere(linked) {
  try {
    if (linked) localStorage.setItem(LINKED_HERE_KEY, '1')
    else localStorage.removeItem(LINKED_HERE_KEY)
  } catch {
    // 저장소가 막혀 있으면 작은 링크로 보일 뿐 로그인은 그대로 된다
  }
}

/** 이 브라우저에서 구글 연동이 확인된 적 있는지 (로그아웃 상태에서 쓰는 추정값) */
export function isGoogleLinkedHere() {
  try {
    return localStorage.getItem(LINKED_HERE_KEY) === '1'
  } catch {
    return false
  }
}

function googleLoginProminent() {
  return Date.now() >= new Date(SLACK_DEACTIVATION_AT).getTime() || isGoogleLinkedHere()
}

export function useGoogleLogin() {
  const authStore = useAuthStore()
  const toastStore = useToastStore()

  const loading = ref(false)
  const notLinkedOpen = ref(false)
  // 화면을 그릴 때 한 번만 판단 (로그인 전 화면이라 도중에 바뀔 일이 없다)
  const prominent = googleLoginProminent()

  async function login() {
    // 구글 팝업이 떠있는 동안은 버튼을 막지 않는다 - X로 닫아도 콜백이 안 올 수 있어서
    // 거기에 걸어두면 버튼이 영영 안 풀릴 수 있다. 백엔드 호출 구간만 중복 클릭을 막는다.
    try {
      const code = await requestGoogleAuthCode()
      if (loading.value) return
      loading.value = true
      const { data } = await loginWithGoogleCode(code)
      rememberGoogleLinkedHere(true)
      authStore.setAuth(data.token)
    } catch (e) {
      if (e.response?.data?.error === 'google_not_linked') {
        notLinkedOpen.value = true
      } else if (googleErrorMessage(e, 'login')) {
        toastStore.show(googleErrorMessage(e, 'login'), googleErrorOptions(e, 'login'))
      } else if (e.message !== 'google_popup_failed') {
        toastStore.show('구글 로그인에 실패했습니다. 잠시 후 다시 시도해주세요.')
      }
    } finally {
      loading.value = false
    }
  }

  // 안내창의 "Slack으로 로그인하고 연동하기" - 로그인 후 마이페이지 연동 박스로 바로 돌아온다
  function slackLoginThenLink() {
    notLinkedOpen.value = false
    rememberAfterLogin('/mypage?focus=google')
    window.location.href = getSlackLoginUrl()
  }

  return { loading, notLinkedOpen, prominent, login, slackLoginThenLink }
}
