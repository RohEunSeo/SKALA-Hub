// 구글 계정 연동/로그인 팝업 (Google Identity Services 코드플로우) - index.html에 로드된 gsi/client 스크립트 사용
//
// 사용자가 동의 없이 팝업을 그냥 닫아버리면 구글이 callback을 아예 안 불러줄 때가 있다 -
// 그러면 이 Promise가 영원히 안 끝나서 호출부의 finally(버튼 재활성화)도 영영 못 돈다.
// 그래서 일정 시간 안에 응답이 없으면 강제로 reject해 버튼이 다시 눌리게 한다.
const POPUP_TIMEOUT_MS = 60_000

// ── "이동했다가 돌아오기" 방식 ────────────────────────────
// 팝업이 막힌 사람(광고 차단으로 구글 스크립트가 안 뜨거나 팝업이 차단된 경우)용 대체 경로.
// 스크립트 없이 구글 로그인 페이지로 화면 전체가 이동했다가 /auth/google/callback 으로 돌아온다.
// 돌아올 주소는 구글 콘솔(OAuth 클라이언트)의 승인된 리디렉션 URI에도 등록돼 있어야 하고,
// 백엔드는 {FRONTEND_URL}/auth/google/callback 한 값만 받는다.
export const GOOGLE_CALLBACK_PATH = '/auth/google/callback'
const REDIRECT_KEY = 'skala_google_redirect'

export const googleRedirectUri = () => `${window.location.origin}${GOOGLE_CALLBACK_PATH}`

/** mode: 'link'(마이페이지 연동) | 'login'(구글 로그인) - 돌아온 뒤 무엇을 할지 기억해 둔다 */
export function startGoogleRedirect(mode) {
  const state = crypto.randomUUID()
  try {
    sessionStorage.setItem(REDIRECT_KEY, JSON.stringify({ state, mode }))
  } catch {
    // 저장소가 막힌 환경이면 돌아와서 확인을 못 하므로 시작하지 않는다
    return false
  }
  const params = new URLSearchParams({
    client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID,
    redirect_uri: googleRedirectUri(),
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  })
  window.location.href = `https://accounts.google.com/o/oauth2/v2/auth?${params}`
  return true
}

/** 돌아온 주소의 state를 확인하고 기억해 둔 mode를 돌려준다 (한 번 쓰면 지움). 맞지 않으면 null (CSRF 방지) */
export function consumeGoogleRedirect(state) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(REDIRECT_KEY) ?? 'null')
    sessionStorage.removeItem(REDIRECT_KEY)
    return saved && state && saved.state === state ? saved.mode : null
  } catch {
    return null
  }
}

// 팝업이 차단되거나 구글 스크립트가 안 뜨면 아무 반응이 없어 "버튼이 안 눌린다"로 보인다.
// 원인(팝업 차단·확장 프로그램·학교/회사 네트워크 등)은 사용자 쪽에서 알 방법이 없으므로, 원인을 따지게 하지 않고
// 스크립트 없이 되는 "이동했다가 돌아오기" 버튼 하나로 해결하게 한다. null이면 사용자가 직접 닫은 것 등이라 조용히 넘어간다.
// mode: 'link'(마이페이지 연동) | 'login'(구글 로그인)
// 문구 모양: 첫 줄 = 제목, "1. "로 시작하는 줄 = 단계, 나머지 = 보충 (Toast.vue가 이 모양으로 그린다)
export function googleErrorMessage(error, mode) {
  if (error?.message !== 'google_popup_blocked' && error?.message !== 'google_sdk_not_loaded') return undefined
  const what = mode === 'login' ? '로그인' : '연동'
  return (
    '구글 창이 열리지 않았습니다\n' +
    // 광고 차단 프로그램을 끄면 바로 되는 경우가 실제로 있어(직접 재현) 먼저 안내하고, 그래도 안 되면 아래 버튼으로 넘긴다
    '광고 차단 프로그램이 켜져 있다면 이 사이트에서만 끄고 새로고침한 뒤 다시 눌러 주세요. (브라우저 오른쪽 위 확장 프로그램 아이콘에서 설정할 수 있습니다)\n' +
    `그래도 안 되면 아래 버튼을 누르면 구글 화면으로 이동해서 바로 ${what}할 수 있습니다. ${what}이 끝나면 이 사이트로 자동으로 돌아옵니다.\n` +
    '슬랙·카카오톡 앱 안에서 열었다면 크롬이나 엣지에서 주소를 직접 열어 주세요.'
  )
}

/** 위 문구를 띄울 때 쓰는 토스트 옵션 - 스크립트 없이 되는 "이동했다가 돌아오기" 버튼 */
export function googleErrorOptions(error, mode) {
  const label = mode === 'login' ? '구글로 로그인하기' : '구글 계정 연동하기'
  return { type: 'error', duration: 60000, actions: [{ label, primary: true, onClick: () => startGoogleRedirect(mode) }] }
}

// 로컬 개발 서버 전용 미리보기 - ?popupPreview=google-blocked | google-sdk 로 들어오면 구글 창을 열지 않고
// 해당 실패를 흉내내 안내 문구를 확인할 수 있다 (운영 빌드에선 항상 null)
const errorPreview = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('popupPreview') : null

export function requestGoogleAuthCode() {
  return new Promise((resolve, reject) => {
    if (errorPreview === 'google-blocked') return reject(new Error('google_popup_blocked'))
    if (errorPreview === 'google-sdk') return reject(new Error('google_sdk_not_loaded'))
    if (!window.google?.accounts?.oauth2) {
      reject(new Error('google_sdk_not_loaded'))
      return
    }
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      reject(new Error('google_popup_failed'))
    }, POPUP_TIMEOUT_MS)

    const client = window.google.accounts.oauth2.initCodeClient({
      client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID,
      scope: 'openid email profile',
      ux_mode: 'popup',
      callback: (response) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        if (response?.code) resolve(response.code)
        else reject(new Error('google_popup_failed'))
      },
      // 팝업을 아예 못 연 경우(차단 등)에는 callback이 안 불리고 여기로 온다
      error_callback: (err) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        reject(new Error(err?.type === 'popup_failed_to_open' ? 'google_popup_blocked' : 'google_popup_failed'))
      },
    })
    client.requestCode()
  })
}
