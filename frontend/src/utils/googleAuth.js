// 구글 계정 연동/로그인 팝업 (Google Identity Services 코드플로우) - index.html에 로드된 gsi/client 스크립트 사용
//
// 사용자가 동의 없이 팝업을 그냥 닫아버리면 구글이 callback을 아예 안 불러줄 때가 있다 -
// 그러면 이 Promise가 영원히 안 끝나서 호출부의 finally(버튼 재활성화)도 영영 못 돈다.
// 그래서 일정 시간 안에 응답이 없으면 강제로 reject해 버튼이 다시 눌리게 한다.
const POPUP_TIMEOUT_MS = 60_000

// 팝업이 차단되거나 SDK가 안 뜬 경우엔 아무 반응이 없어 "버튼이 안 눌린다"로 보인다 - 이유를 알려 줄 문구.
// null이면 사용자가 직접 닫은 것 등이라 조용히 넘어간다. (호출부 공용: 마이페이지 연동 / 구글 로그인)
export function googleErrorMessage(error) {
  // 첫 줄 = 제목, "1. 2. 3." 으로 시작하는 줄 = 단계, 나머지 = 보충 (Toast.vue가 이 모양으로 그린다)
  // 단계 안의 {퍼즐}은 Toast.vue가 크롬 확장 프로그램 아이콘 그림으로 바꿔 그린다
  if (error?.message === 'google_popup_blocked')
    return (
      '구글 창이 차단되었습니다\n' +
      '1. 주소창 오른쪽의 팝업 차단 아이콘(네모 안에 ✕)을 누릅니다\n' +
      "2. '항상 허용'을 선택합니다\n" +
      '3. 구글 버튼을 다시 누릅니다'
    )
  if (error?.message === 'google_sdk_not_loaded')
    return (
      '구글 연결이 막혀 있습니다\n' +
      '1. 브라우저 오른쪽 위 {퍼즐}를 눌러, 목록에서 광고 차단 프로그램의 이름(예: AdBlock, uBlock)을 누릅니다\n' +
      "2. 열린 작은 창에서 '이 사이트에서 일시중지' 또는 전원 버튼을 눌러 끕니다 (다른 사이트는 그대로 차단됩니다)\n" +
      '3. 아래 [새로고침]을 누른 뒤 구글 버튼을 다시 누릅니다\n' +
      '목록에 광고 차단 프로그램이 없거나 슬랙·카카오톡 앱 안이라면, 크롬이나 엣지에서 주소를 직접 열어 보시고 그래도 안 되면 왼쪽 아래 💬 문의하기로 알려 주세요.'
    )
  return undefined
}

/** 위 문구를 띄울 때 쓰는 토스트 옵션 - 스크립트가 막힌 경우엔 바로 누를 수 있는 새로고침 버튼을 붙인다 */
export function googleErrorOptions(error) {
  const options = { type: 'error', duration: 20000 }
  if (error?.message === 'google_sdk_not_loaded') {
    options.actionLabel = '새로고침'
    options.onAction = () => window.location.reload()
  }
  return options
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
