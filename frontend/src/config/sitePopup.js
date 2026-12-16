// 사이트 진입 팝업 설정 - 일회성 캠페인용. 다음에 다른 공지를 띄우고 싶으면 이 내용만 바꾸면 됨
// (코드 로직은 SitePopup.vue에 그대로 두고 재사용)
import { SLACK_DEACTIVATION_AT } from './googleLinkCampaign'

export const SITE_POPUP = {
  enabled: true,
  badge: '📣 SKALA-Hub 중요 공지',
  title: '구글 계정을 연동해 주세요',
  // 값이 있으면 제목 위에 D-n 칩을 띄운다 (매일 줄어드는 숫자를 보여 주려고 dismissDays를 1로 둠)
  dDayDeadline: SLACK_DEACTIVATION_AT,
  // intro/warning/surveyNote에서는 [[ ]]로 감싼 부분은 빨간 글씨, ** **로 감싼 부분은 볼드로 표시됨
  intro:
    '**1월 3일**, 교육 수료와 함께 슬랙 계정이 [[비활성화]]됩니다.\n' +
    '그 이후에는 [[슬랙으로 SKALA-Hub에 로그인할 수 없습니다.]]',
  warning:
    '**연동 방법 (30초면 끝나요)**\n' +
    '① 마이페이지 → ② **구글 계정 연동하기** 클릭 → ③ 사용할 구글 계정 선택\n' +
    '✅ 수료 후에는 첫 화면의 **Google로 로그인** 버튼으로 지금 계정에 그대로 접속됩니다.',
  lead: '저장한 글 등 지금까지의 기록은 그대로 유지됩니다.',
  featureIcon: '‼️',
  featureTitle: '1월 2일까지 꼭 연동해 주세요',
  featureDescription:
    '= 슬랙 계정이 비활성화된 뒤에는 로그인 자체가 막혀서 연동할 수 없습니다.\n' +
    '(* 연동을 해제하면 수료 후 다시 접속할 방법이 없으니 주의해 주세요)',
  surveyNote: '* 연동이 잘 안 되면 왼쪽 아래 💬 문의하기에 남겨 주세요. 감사합니다 🙇🏻‍♀',
  ctaLabel: '🔗 지금 바로 연동하기',
  // 마이페이지로 이동해 연동 배너까지 스크롤 + 강조 (focus=google) - 도착해서 버튼을 또 찾으면 거기서 끊긴다
  ctaUrl: '/mypage?focus=google',
  openChat: false,
  // 이미 구글 계정을 연동한 사람에게는 이 값들로 덮어서 보여준다 (재촉 대신 수료 후 접속 방법 안내)
  linkedVariant: {
    badge: '✅ 구글 계정 연동 완료',
    title: '수료 후 접속 방법',
    dDayDeadline: null,
    intro: '구글 계정 연동이 **완료**되어 있습니다. 감사합니다!\n**1월 3일** 슬랙 계정이 비활성화된 이후에는 아래처럼 접속해 주세요.',
    warning:
      '• 첫 화면에서 **Google로 로그인** 클릭 → 연동한 구글 계정 선택\n' +
      '• 저장한 글 등 지금까지의 기록은 그대로 유지됩니다',
    lead: '',
    featureIcon: '⚠️',
    featureTitle: '연동 해제는 하지 말아 주세요',
    featureDescription: '= 연동을 해제하면 수료 후 다시 접속할 방법이 없습니다.',
    surveyNote: '* 주변에 아직 연동하지 않은 분이 있다면 알려 주세요 🙏',
    // CTA 없이 닫기 버튼만
    ctaLabel: '',
  },
  // 로그인 전 방문자에게는 이 값들로 덮어서 보여준다 - 연동은 슬랙 로그인 후에만 되므로 로그인부터 안내.
  // ctaAction: 'slackLogin' → 슬랙 로그인 후 ctaUrl(마이페이지 연동 박스)로 바로 돌아온다
  loggedOutVariant: {
    warning:
      '**연동 방법 (1분이면 끝나요)**\n' +
      '① 아래 버튼으로 **Slack 로그인** → ② 마이페이지에서 **구글 계정 연동하기** 클릭 → ③ 구글 계정 선택\n' +
      '✅ 수료 후에는 첫 화면의 **Google로 로그인** 버튼으로 지금 계정에 그대로 접속됩니다.',
    ctaLabel: '🔗 Slack으로 로그인하고 연동하기',
    ctaAction: 'slackLogin',
  },
  // 이 시각 이후로는 "보지 않음"을 안 눌러도 자동으로 노출되지 않음 (슬랙 비활성화 시점)
  campaignEndsAt: SLACK_DEACTIVATION_AT,
  // 1이면 "오늘 하루 보지 않음" (자정까지), 그 이상이면 "n일 동안 보지 않음"
  dismissDays: 1,
  // 캠페인이 바뀌면 이 키도 같이 바꿔야 이전 캠페인의 dismiss 기록과 안 겹침
  storageKey: 'sitePopup_googleLinkOpen_2026_12',
}
