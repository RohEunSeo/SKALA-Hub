<script setup>
// 사이트 진입 시 뜨는 일회성 공지 팝업 - 내용은 config/sitePopup.js에서 관리
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { getSlackLoginUrl } from '../api/auth'
import { isGoogleLinkedHere } from '../composables/useGoogleLogin'
import { SITE_POPUP } from '../config/sitePopup'
import { rememberAfterLogin } from '../utils/afterLogin'
import { useAuthStore } from '../stores/auth'
import { useChatStore } from '../stores/chat'
import { useMyPageStore } from '../stores/mypage'
import { useUiStore } from '../stores/ui'

const router = useRouter()
const authStore = useAuthStore()
const chatStore = useChatStore()
const myPageStore = useMyPageStore()
const uiStore = useUiStore()

const visible = ref(false)
const panelRef = ref(null)

// 로컬 개발 서버 전용 미리보기 - ?popupPreview=loggedout | unlinked | linked 로 로그인·연동 상태와 무관하게
// 해당 버전을 띄운다 ("보지 않음"/"닫음" 기록도 무시). import.meta.env.DEV라 운영 빌드에서는 항상 null
// (survey 등 다른 팝업용 값엔 반응하지 않는다)
const PREVIEW_VARIANTS = ['loggedout', 'unlinked', 'linked']
const previewParam = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('popupPreview') : null
const preview = PREVIEW_VARIANTS.includes(previewParam) ? previewParam : null
// ?popupPreview=survey | celebration 은 이어지는 순서까지 보는 미리보기 - 앞 팝업을 닫으면 진입 팝업도 뜬다
const flowPreview = ['survey', 'celebration'].includes(previewParam)

// 어떤 버전을 보여줄지: 로그인 전 → loggedOutVariant, 연동 완료 → linkedVariant, 그 외 → 기본
const variant = computed(() => {
  if (preview) return preview
  if (!authStore.isAuthenticated) return 'loggedout'
  return myPageStore.accountLink.googleLinked ? 'linked' : 'unlinked'
})
const popup = computed(() => {
  if (variant.value === 'linked' && SITE_POPUP.linkedVariant) return { ...SITE_POPUP, ...SITE_POPUP.linkedVariant }
  if (variant.value === 'loggedout' && SITE_POPUP.loggedOutVariant)
    return { ...SITE_POPUP, ...SITE_POPUP.loggedOutVariant }
  return SITE_POPUP
})

// D-n 칩 - 팝업이 열릴 때 한 번 계산하면 충분하다 (자정을 넘겨 띄워둘 일은 거의 없음)
const dDay = computed(() => {
  if (!popup.value.dDayDeadline) return null
  const n = Math.ceil((new Date(popup.value.dDayDeadline).getTime() - Date.now()) / (24 * 60 * 60 * 1000))
  return n > 0 ? `D-${n}` : null
})

const dismissLabel = SITE_POPUP.dismissDays === 1 ? '오늘 하루 보지 않음' : `${SITE_POPUP.dismissDays}일 동안 보지 않음`

// [[ ]]로 감싼 부분은 빨간 글씨, ** **로 감싼 부분은 볼드로 렌더링 - 캡처 그룹이 있는 split이라
// 결과의 홀수 인덱스가 마커로 감싼 조각
function parseRich(text) {
  return text.split(/(\[\[.+?\]\]|\*\*.+?\*\*)/).map((piece) => {
    if (piece.startsWith('[[')) return { text: piece.slice(2, -2), red: true }
    if (piece.startsWith('**')) return { text: piece.slice(2, -2), bold: true }
    return { text: piece }
  })
}

const introParts = computed(() => parseRich(popup.value.intro))
const warningParts = computed(() => parseRich(popup.value.warning))
const surveyNoteParts = computed(() => parseRich(popup.value.surveyNote))
// '/feed' 처럼 내부 경로면 라우터로, 'https://...' 면 새 탭으로
const isInternal = computed(() => popup.value.ctaUrl.startsWith('/'))

/** 내부 경로면 그 화면으로 보내고, openChat 이면 조금 뒤에 챗봇을 연다.
 *  바로 열면 이미 열린 채로 도착해 '뭐가 열렸는지' 안 보인다 -
 *  피드가 그려진 뒤 패널이 미끄러져 나와야 어디를 보면 되는지 알 수 있다. */
const OPEN_CHAT_AFTER = 700

async function goCta() {
  // 로그인 전 버전: 슬랙 로그인으로 보내고, 돌아오면 ctaUrl(마이페이지 연동 박스)로 바로 이동 (HomeView가 처리).
  // 연동 박스 위에 로그인 후 팝업이 또 덮이지 않게 로그인 후 버전도 닫음 처리
  if (popup.value.ctaAction === 'slackLogin') {
    close(['out', 'in'])
    rememberAfterLogin(popup.value.ctaUrl)
    window.location.href = getSlackLoginUrl()
    return
  }
  close()
  if (!isInternal.value) return
  await router.push(popup.value.ctaUrl)
  if (popup.value.openChat) setTimeout(() => chatStore.open(), OPEN_CHAT_AFTER)
}

function isDismissed() {
  const raw = localStorage.getItem(SITE_POPUP.storageKey)
  if (!raw) return false
  const dismissedUntil = Number(raw)
  return !Number.isNaN(dismissedUntil) && Date.now() < dismissedUntil
}

// 한 번 닫으면 이 탭에서는 같은 버전을 다시 안 띄운다 (sessionStorage - 새 탭·다음 방문엔 다시 뜸).
// 로그인 전/후는 따로 기록한다: 로그인 전 버전을 닫았어도, 슬랙 로그인 후엔 내용이 다른(연동 방법/완료) 버전을
// 한 번은 보여줘야 한다. 단 "Slack으로 로그인하고 연동하기"를 눌렀으면 어차피 연동 박스로 가므로 둘 다 닫음 처리.
// 미리보기(?popupPreview) 중에 닫은 건 기록하지 않는다 - 테스트하다 실제 흐름이 막히지 않게
const closedKey = (stage) => `${SITE_POPUP.storageKey}_closed_${stage}`
const currentStage = () => (authStore.isAuthenticated ? 'in' : 'out')
function closedThisSession(stage) {
  try {
    return sessionStorage.getItem(closedKey(stage)) === '1'
  } catch {
    return false
  }
}

function close(stages = [currentStage()]) {
  visible.value = false
  if (preview || flowPreview) return
  try {
    stages.forEach((stage) => sessionStorage.setItem(closedKey(stage), '1'))
  } catch {
    // 저장소가 막혀 있어도 지금 닫히는 데는 문제 없음
  }
}

function dismissForDays() {
  // 1일이면 "오늘 하루" - 24시간 뒤가 아니라 오늘 자정까지만 숨긴다 (다음 날 아침엔 줄어든 D-day가 보이게)
  const until =
    SITE_POPUP.dismissDays === 1
      ? new Date().setHours(24, 0, 0, 0)
      : Date.now() + SITE_POPUP.dismissDays * 24 * 60 * 60 * 1000
  try {
    localStorage.setItem(SITE_POPUP.storageKey, String(until))
  } catch {
    // localStorage 접근 불가(프라이빗 모드 등)해도 이번 방문에서 닫히는 데는 문제 없음
  }
  close()
}

function handleKeydown(event) {
  // 떠 있을 때만 - 아니면 만족도 조사를 Esc로 닫는 순간 이 팝업까지 '닫음'으로 기록돼 안 뜬다
  if (visible.value && !uiStore.surveyTurn && !uiStore.celebrationOpen && event.key === 'Escape') close()
}

// 기본은 로그인한 사람에게만. loggedOutVariant가 있으면 로그인 전 방문자에게도 띄운다 (구글 연동 캠페인 -
// 한 번도 로그인 안 한 교육생이 가장 급하다). "보지 않음"을 눌렀거나 이 탭에서 이미 닫았으면 안 뜸.
// 연동한 사람에겐 안 띄운다 (linkedVariant 문구는 미리보기에서만 보임). 그래서 연동 상태를 받아온 뒤에 띄운다 - 먼저 띄우면 "연동하세요"가 깜빡 보임
// (조회가 실패해도 기본 문구로는 띄운다)
watch(
  () => authStore.isAuthenticated,
  async (loggedIn) => {
    // 순서와 상관없는 다른 미리보기 중이면 비켜준다 - 공지 팝업도 같이 건너뛰게 자리만 차지
    if (previewParam && !preview && !flowPreview) {
      uiStore.popupShownThisVisit = true
      return
    }
    const active = SITE_POPUP.enabled && Date.now() < new Date(SITE_POPUP.campaignEndsAt).getTime()
    const allowed = preview || flowPreview || (active && !isDismissed() && !closedThisSession(loggedIn ? 'in' : 'out'))
    // 로그아웃 상태여도 이 브라우저에서 연동한 적이 있으면 안 띄운다
    const linkedHere = !loggedIn && !preview && !flowPreview && isGoogleLinkedHere()
    if (!allowed || linkedHere || (!loggedIn && !SITE_POPUP.loggedOutVariant)) {
      visible.value = false
      return
    }
    // 조회를 기다리기 전에 먼저 표시 - 그 사이 공지 팝업이 먼저 떠버리지 않게
    uiStore.popupShownThisVisit = true
    if (loggedIn && SITE_POPUP.linkedVariant) {
      await myPageStore.loadAccountLink()
      if (!authStore.isAuthenticated) return // 조회하는 사이 로그아웃한 경우
      // 이미 연동한 사람에겐 띄우지 않는다 (미리보기 제외). 자리를 비워 만족도·공지 팝업이 평소대로 뜨게 한다
      if (myPageStore.accountLink.googleLinked && !preview && !flowPreview) {
        uiStore.popupShownThisVisit = false
        visible.value = false
        return
      }
    }
    await nextTick() // 뒤에 마운트되는 만족도 조사가 차례(surveyTurn)를 잡을 틈
    // 수료 축하 화면, 그 뒤에 이어지는 만족도 조사가 끝날 때까지 기다렸다가 띄운다 (겹쳐 뜨지 않게)
    if (uiStore.celebrationOpen || uiStore.surveyTurn) {
      await new Promise((resolve) => {
        const stop = watch(
          () => uiStore.celebrationOpen || uiStore.surveyTurn,
          (open) => {
            if (!open) {
              stop()
              resolve()
            }
          },
        )
      })
    }
    visible.value = true
  },
  { immediate: true },
)

onMounted(() => {
  document.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  document.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
  <Teleport to="body">
    <div v-if="visible && !uiStore.surveyTurn && !uiStore.celebrationOpen" class="popup-overlay">
      <div ref="panelRef" class="popup-panel" role="dialog" aria-modal="true" :aria-label="popup.title">
        <button class="popup-close" aria-label="닫기" @click="close()">✕</button>

        <div class="popup-body">
          <div class="popup-head">
            <!-- 마감이 있는 캠페인만 - 매일 줄어드는 숫자가 "지금 해야 한다"를 가장 잘 전한다 -->
            <span v-if="dDay" class="popup-dday">{{ dDay }}</span>
            <h2 class="popup-heading">
              {{ popup.badge }} : {{ popup.title }}
            </h2>
            <p class="popup-intro">
              <span
                v-for="(part, index) in introParts"
                :key="index"
                :class="{ 'popup-red': part.red, 'popup-bold': part.bold }"
                >{{ part.text }}</span
              >
            </p>
          </div>

          <p class="popup-warning">
            <span
              v-for="(part, index) in warningParts"
              :key="index"
              :class="{ 'popup-red': part.red, 'popup-bold': part.bold }"
              >{{ part.text }}</span
            >
          </p>

          <p v-if="popup.lead" class="popup-lead">{{ popup.lead }}</p>

          <div class="popup-feature">
            <div class="popup-feature-title">
              <!-- 아이콘은 캠페인마다 다르다. 구글 로고를 박아두면 다음 공지에서 어색해진다 -->
              <span v-if="popup.featureIcon" class="popup-feature-icon" aria-hidden="true">{{ popup.featureIcon }}</span>
              {{ popup.featureTitle }}
            </div>
            <p class="popup-text">{{ popup.featureDescription }}</p>
          </div>

          <p class="popup-text popup-survey-note">
            <span v-for="(part, index) in surveyNoteParts" :key="index" :class="{ 'popup-bold': part.bold }">{{
              part.text
            }}</span>
          </p>

          <!-- 같은 사이트 안이면 라우터로 이동한다. 새 탭으로 열면 "나가는 것"처럼 느껴진다 -->
          <!-- ctaLabel이 비어 있으면 버튼 없이 닫기만 (예: 이미 연동한 사람용 안내) -->
          <template v-if="popup.ctaLabel">
            <button v-if="isInternal" type="button" class="popup-cta" @click="goCta">{{
              popup.ctaLabel
            }}</button>
            <a v-else class="popup-cta" :href="popup.ctaUrl" target="_blank" rel="noopener noreferrer">{{
              popup.ctaLabel
            }}</a>
          </template>
        </div>

        <div class="popup-actions">
          <button class="popup-action-btn" @click="dismissForDays">{{ dismissLabel }}</button>
          <button class="popup-action-btn" @click="close()">닫기</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.popup-overlay {
  position: fixed;
  inset: 0;
  background: rgba(26, 26, 46, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  z-index: 1100;
}

.popup-panel {
  position: relative;
  width: 100%;
  max-width: 480px;
  min-height: 520px;
  max-height: 90vh;
  background: #ffffff;
  border-radius: 16px;
  box-shadow: 0 24px 60px rgba(26, 26, 46, 0.25);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.popup-close {
  position: absolute;
  top: 10px;
  right: 10px;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: none;
  background: rgba(26, 26, 46, 0.06);
  color: #1a1a2e;
  font-size: 14px;
  cursor: pointer;
}

.popup-close:hover {
  background: rgba(26, 26, 46, 0.12);
}

.popup-body {
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 22px;
  padding: 44px 22px 28px;
}

.popup-head {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.popup-dday {
  align-self: flex-start;
  padding: 3px 10px;
  border-radius: 999px;
  background: #e01e5a;
  color: #ffffff;
  font-size: 12.5px;
  font-weight: 800;
  letter-spacing: 0.02em;
}

.popup-intro {
  margin: 0;
  font-size: 12.5px;
  color: #8890a3;
}

.popup-heading {
  margin: 0;
  font-size: 17px;
  font-weight: 700;
  line-height: 1.8;
  color: #1a1a2e;
  white-space: nowrap;
}

/* 좁은 화면에서는 제목이 잘리지 않도록 줄바꿈 허용 */
@media (max-width: 540px) {
  .popup-heading {
    white-space: normal;
  }
}

.popup-warning,
.popup-text {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.7;
  color: #1a1a2e;
  white-space: pre-line;
  word-break: keep-all;
}

.popup-red {
  color: #d63031;
  font-weight: 700;
}

.popup-bold {
  font-weight: 700;
}

.popup-lead {
  margin: 0;
  font-size: 13.5px;
  font-weight: 700;
  line-height: 1.7;
  color: #4a3f8f;
  white-space: pre-line;
  word-break: keep-all;
}

.popup-feature {
  padding: 16px;
  border-radius: 12px;
  background: #f1eefc;
}

.popup-feature-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13.5px;
  font-weight: 700;
  color: #4a3f8f;
  margin-bottom: 6px;
}

.popup-feature-icon {
  font-size: 15px;
}


.popup-survey-note {
  color: #636e72;
}

.popup-cta {
  display: block;
  margin-top: 4px;
  padding: 14px;
  border-radius: 10px;
  background: #4a3f8f;
  color: #ffffff;
  font-size: 15px;
  font-weight: 600;
  text-align: center;
  text-decoration: none;
}

.popup-cta:hover {
  background: #3d3475;
}

.popup-actions {
  display: flex;
  border-top: 1px solid #f0f0f4;
}

.popup-action-btn {
  flex: 1;
  padding: 14px;
  border: none;
  background: transparent;
  color: #636e72;
  font-size: 13px;
  cursor: pointer;
}

.popup-action-btn:first-child {
  border-right: 1px solid #f0f0f4;
}

.popup-action-btn:hover {
  background: #fafafa;
  color: #1a1a2e;
}
</style>
