// 만족도 조사 API 호출 (사이트가 먼저 띄우는 팝업 + 관리자 결과 조회)
import http from './http'

/** 내가 이미 응답했는지 → { submitted: boolean } */
export function fetchMySatisfaction() {
  return http.get('/api/surveys/satisfaction/me')
}

/** 별점(1~5, 필수) + 선택지 key 목록 + 자유 의견(선택) 제출. 이미 응답했으면 409 already_submitted */
export function submitSatisfaction(rating, reasons, comment) {
  return http.post('/api/surveys/satisfaction', { rating, reasons, comment })
}

/** 관리자: 응답 수/평균/별점 분포 + 최신순 목록 */
export function fetchSatisfactionSummary(page = 0, size = 20) {
  return http.get('/api/admin/surveys/satisfaction', { params: { page, size } })
}
