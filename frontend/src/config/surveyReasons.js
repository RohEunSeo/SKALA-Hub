// 만족도 조사 선택지(칩) - 팝업과 관리자 화면이 함께 쓰는 원본. 문구를 바꾸려면 여기만 고치면 된다.
// DB에는 key만 저장되므로(satisfaction_surveys.reasons) key는 바꾸지 말고, 라벨만 바꾼다.
// 선택지를 새로 추가할 땐 백엔드 SatisfactionSurveyService.ALLOWED_REASONS에도 key를 추가해야 저장된다.

/** 4~5점: 어떤 기능이 가장 도움이 되셨나요? - 라벨은 실제 화면의 메뉴·섹션 이름 그대로 (알아보기 쉽게) */
export const GOOD_REASONS = [
  { key: 'search', label: '🔍 검색' },
  { key: 'categories', label: '🗂️ 카테고리별 아카이브' },
  { key: 'ranking', label: '🏆 순위보드' },
  { key: 'bookmarks', label: '🔖 저장한 글' },
  { key: 'links', label: '🔗 링크 모음' },
  { key: 'curriculum', label: '📚 SKALA 커리큘럼' },
  { key: 'chatbot', label: '🤖 Hub 챗봇' },
]

/** 1~3점: 어떤 점이 아쉬웠나요? */
export const BAD_REASONS = [
  { key: 'hard_to_find', label: '원하는 글 찾기 어려움' },
  { key: 'wrong_category', label: '분류가 잘 안 맞음' },
  { key: 'slow_or_error', label: '느리거나 오류가 있음' },
  { key: 'chatbot_quality', label: '챗봇 답변이 아쉬움' },
  { key: 'rarely_used', label: '쓸 일이 별로 없음' },
]

/** key → 라벨 (관리자 화면용). 목록에서 빠진 옛 key는 key 그대로 보여준다 */
const LABELS = Object.fromEntries([...GOOD_REASONS, ...BAD_REASONS].map((r) => [r.key, r.label]))
export const reasonLabel = (key) => LABELS[key] || key
