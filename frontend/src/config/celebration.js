// 수료 축하 화면 (CelebrationOverlay.vue) - 정해진 기간 동안 들어올 때마다 폭죽·박수와 함께 뜬다 ("오늘 하루 보지 않음"을 누르면 그날은 끝).
// 날짜·문구는 여기만 고치면 된다. 다음 기수 수료일에도 날짜·storageKey만 바꿔서 재사용 가능.
export const CELEBRATION = {
  // 한국 시간 기준 이 기간에만 뜬다 (수료일 하루)
  startsAt: '2026-12-18T00:00:00+09:00',
  endsAt: '2026-12-19T00:00:00+09:00',
  // "오늘 하루 보지 않음" 누른 날짜 저장 키 - 기수가 바뀌면 키도 바꾼다
  storageKey: 'skala_celebration_4th_graduation',

  emoji: '🎓',
  title: 'SKALA 4기 수료를 축하합니다!',
  lines: [
    '5개월 동안 다들 정말 고생 많으셨습니다.',
    '판교 교육생 모두 앞으로 잘되길 응원하겠습니다 👏👊',
  ],
  // 만든 사람도 같은 교육생이라 마지막에 한 줄 (비우면 안 보임)
  signature: '',
  clapLabel: '👏 박수 보내기',
  closeLabel: '감사합니다!',
}
