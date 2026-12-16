// 슬랙 로그인은 페이지 전체가 슬랙으로 갔다가 홈(/?token=...)으로 돌아온다.
// 로그인 전에 가려던 곳(예: 마이페이지 구글 연동 박스)을 기억해 뒀다가, 토큰을 받은 직후 그리로 보내준다.
const KEY = 'skala_after_login'

export function rememberAfterLogin(path) {
  try {
    sessionStorage.setItem(KEY, path)
  } catch {
    // 저장소가 막힌 환경이면 그냥 홈에 머문다
  }
}

/** 기억해 둔 경로를 꺼내고 지운다. 내부 경로('/...')만 허용 - 외부 주소로 튕기는 오픈 리다이렉트 방지 */
export function consumeAfterLogin() {
  try {
    const path = sessionStorage.getItem(KEY)
    sessionStorage.removeItem(KEY)
    return path && path.startsWith('/') && !path.startsWith('//') ? path : null
  } catch {
    return null
  }
}
