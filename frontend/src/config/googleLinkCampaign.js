// 구글 계정 연동 캠페인 - 슬랙 계정 비활성화 날짜
// 진입 팝업의 D-day 칩·캠페인 종료 시각·로그인 버튼의 "비활성화 예정" 칩이 이 값 하나를 본다.
// 비활성화 일정이 바뀌면 이 값만 고치면 된다.
// (이 시각이 지나면 슬랙으로는 처음 로그인부터 막혀서 연동할 수 없다)
export const SLACK_DEACTIVATION_AT = '2027-01-03T00:00:00+09:00'

/** Slack 로그인 버튼 옆 칩 문구 - 비활성화 전엔 '1/3 비활성화 예정', 지난 뒤엔 '비활성화됨' */
export function slackLoginChip(now = Date.now()) {
  const at = new Date(SLACK_DEACTIVATION_AT)
  if (now >= at.getTime()) return '비활성화됨'
  // KST 기준 월/일 (브라우저 시간대와 무관하게)
  const [, month, day] = SLACK_DEACTIVATION_AT.match(/^\d{4}-(\d{2})-(\d{2})/)
  return `${Number(month)}/${Number(day)} 비활성화 예정`
}
