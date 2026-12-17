<script setup>
// 만족도 조사 팝업 - 사이트가 먼저 묻는다 (별점 1~5 필수 + 선택지 칩 + 자유 의견 선택). 결과는 관리자 화면에서 확인.
//
// 응답할 때까지 매 방문마다 다시 묻는다 (최대한 많은 응답을 모으기 위해 - 2026-12-18 사용자 결정)
// - 로그인 사용자. 진입 팝업이 뜨는 방문엔 만족도 먼저 → 닫으면 진입 팝업, 아니면 들어와서 4초 뒤
// - ✕ 닫기는 이번 방문(탭)만 닫힘 → 다음 방문에 다시 뜸. "나중에 하기"·"그만 보기" 버튼은 두지 않음
// - 제출하면 끝 (서버가 제출 여부를 기억하므로 다른 기기에서도 다시 안 뜸)
// - 진입 팝업과는 같은 방문에 이어서 둘 다 뜬다. 공지 팝업이 떠 있으면 이번엔 건너뜀
// 막지는 않는다(닫을 수는 있음): 닫을 수 없게 막으면 별점을 아무렇게나 눌러 데이터가 오염된다.
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { fetchMySatisfaction, submitSatisfaction } from '../api/survey'
import { BAD_REASONS, GOOD_REASONS } from '../config/surveyReasons'
import { useAuthStore } from '../stores/auth'
import { useToastStore } from '../stores/toast'
import { useUiStore } from '../stores/ui'

const SHOW_DELAY_MS = 4000
// 수료 축하 화면을 닫은 뒤엔 거의 바로 (축하 화면이 사라지는 동안만 기다린다)
const AFTER_CELEBRATION_MS = 400
// 축하 화면 없이 진입 팝업 앞에 띄울 때 - 화면이 그려질 만큼만 기다린다
const BEFORE_SITE_POPUP_MS = 1000

const RATING_LABELS = ['매우 불만족', '불만족', '보통', '만족', '매우 만족']

const authStore = useAuthStore()
const toastStore = useToastStore()
const uiStore = useUiStore()

// 로컬 개발 서버 전용 미리보기 - ?popupPreview=survey 로 조건과 무관하게 띄운다 (운영 빌드에선 null)
const preview = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('popupPreview') : null

const visible = ref(false)
const rating = ref(0)
const hoverRating = ref(0)
const comment = ref('')
const submitting = ref(false)

const reasons = ref([])

const shownRating = computed(() => hoverRating.value || rating.value)
// 별점에 따라 묻는 것을 바꾼다 - 좋았던 점과 개선점을 질문 두 개로 나누면 둘 다 안 한다.
// 빈 칸에 쓰라고 하면 대부분 넘어가므로 누르기만 하면 되는 칩을 먼저 두고, 글은 그 아래 선택으로
const isGood = computed(() => rating.value >= 4)
const reasonQuestion = computed(() => (isGood.value ? '어떤 기능이 가장 도움이 되셨나요?' : '어떤 점이 가장 아쉬우셨나요?'))
const reasonOptions = computed(() => (isGood.value ? GOOD_REASONS : BAD_REASONS))
// 글 칸 안내도 별점에 맞춘다 - 1~3점은 아쉬운 점을 구체적으로 듣는 게 가장 쓸모 있다
// (수료 후엔 기능 추가 계획이 거의 없어 "개선하겠다"는 약속처럼 들리는 표현은 피함)
const commentPlaceholder = computed(() =>
  isGood.value
    ? 'SKALA-Hub 사용 후기나 추가로 남기실 의견을 자유롭게 적어 주세요 (선택)'
    : '아쉬웠던 점이나 있었으면 했던 기능을 자유롭게 적어 주세요 (선택)',
)

function toggleReason(key) {
  reasons.value = reasons.value.includes(key) ? reasons.value.filter((k) => k !== key) : [...reasons.value, key]
}
// 4점 ↔ 3점처럼 좋음/아쉬움 쪽이 바뀌면 고른 칩은 의미가 달라지므로 비운다
watch(isGood, () => {
  reasons.value = []
})

// ── 유저별 기록 ─────────────────────────────
// JWT subject가 slackId (한 브라우저를 여러 명이 써도 기록이 섞이지 않게)
const userKey = () => authStore.user?.sub || 'me'
// 제출 완료 - 서버에 매번 묻지 않으려고 이 브라우저에 기억 (진짜 기준은 서버)
const doneKey = () => `skala_satisfaction_done_${userKey()}`
// 이번 방문(탭)에 닫음 - sessionStorage라 탭을 닫았다 다시 오면 또 뜬다
const closedKey = () => `skala_satisfaction_closed_${userKey()}`

function readFlag(storage, key) {
  try {
    return storage.getItem(key) === '1'
  } catch {
    return false
  }
}
function writeFlag(storage, key) {
  try {
    storage.setItem(key, '1')
  } catch {
    // 저장소가 막혀 있으면 이번 방문만 영향 - 무시
  }
}

/** 지금 다른 팝업과 겹치지 않는지 */
const otherPopupActive = () => uiStore.popupShownThisVisit || uiStore.announcementPopupOpen || uiStore.celebrationOpen

let timer = null
let stopWaitingCelebration = null

// 축하 화면이 떠 있는 동안 응답 여부를 미리 물어보고, 닫히는 순간 띄운다 (순서: 축하 → 만족도 → 진입 팝업)
// 축하 화면이 없는 날에도 진입 팝업이 뜨는 방문이면 같은 방식으로 먼저 띄운다 (순서: 만족도 → 진입 팝업)
function showFirst() {
  uiStore.surveyTurn = true
  const eligible = preview === 'celebration' ? Promise.resolve(true) : fetchMySatisfaction()
    .then(({ data }) => {
      if (data.submitted) writeFlag(localStorage, doneKey())
      return !data.submitted
    })
    .catch(() => false)
  stopWaitingCelebration?.()
  const schedule = (delay) => {
      clearTimeout(timer)
      timer = setTimeout(async () => {
        if (!(await eligible) || (!authStore.isAuthenticated && preview !== 'celebration') || uiStore.announcementPopupOpen) {
          uiStore.surveyTurn = false
          return
        }
        uiStore.popupShownThisVisit = true
        visible.value = true
      }, delay)
  }
  if (!uiStore.celebrationOpen) {
    schedule(BEFORE_SITE_POPUP_MS)
    return
  }
  stopWaitingCelebration = watch(
    () => uiStore.celebrationOpen,
    (open) => {
      if (open) return
      stopWaitingCelebration?.()
      schedule(AFTER_CELEBRATION_MS)
    },
  )
}

async function maybeShow() {
  if (preview === 'survey') {
    uiStore.surveyTurn = true // 닫으면 진입 팝업이 이어 뜨는 것까지 미리보기
    visible.value = true
    return
  }
  const skipRecords = preview === 'celebration'
  if (!skipRecords && (readFlag(localStorage, doneKey()) || readFlag(sessionStorage, closedKey()))) return
  // popupShownThisVisit: App.vue에서 먼저 마운트되는 SitePopup이 "이번 방문에 뜬다"고 켜 둔 값
  if (uiStore.celebrationOpen || (uiStore.popupShownThisVisit && !preview)) {
    showFirst()
    return
  }

  // 바로 띄우지 않고 잠깐 둘러본 뒤에. 그 사이 진입 팝업·공지 팝업이 떴으면 이번 방문은 양보
  timer = setTimeout(async () => {
    if (!authStore.isAuthenticated || otherPopupActive()) return
    try {
      const { data } = await fetchMySatisfaction()
      if (data.submitted) {
        writeFlag(localStorage, doneKey())
        return
      }
    } catch {
      return // 서버를 못 물어보면 이번엔 묻지 않는다
    }
    if (!authStore.isAuthenticated || otherPopupActive()) return
    uiStore.popupShownThisVisit = true
    visible.value = true
  }, SHOW_DELAY_MS)
}

// ✕ 닫기 - 이번 방문만 닫고 다음 방문에 다시 묻는다
function close() {
  if (!preview) writeFlag(sessionStorage, closedKey())
  visible.value = false
}

async function submit() {
  if (!rating.value || submitting.value) return
  submitting.value = true
  try {
    await submitSatisfaction(rating.value, reasons.value, comment.value.trim() || null)
    toastStore.show('소중한 의견 감사합니다 🙏')
    if (!preview) writeFlag(localStorage, doneKey())
    visible.value = false
  } catch (e) {
    if (e.response?.data?.error === 'already_submitted') {
      toastStore.show('이미 응답하셨습니다. 감사합니다 🙏')
      writeFlag(localStorage, doneKey())
      visible.value = false
    } else {
      toastStore.show('제출에 실패했습니다. 잠시 후 다시 시도해 주십시오.')
    }
  } finally {
    submitting.value = false
  }
}

watch(
  () => authStore.isAuthenticated,
  (loggedIn) => {
    clearTimeout(timer)
    stopWaitingCelebration?.()
    uiStore.surveyTurn = false
    // 미리보기는 로그인 여부와 무관하게 바로 띄운다 (모양·문구 확인용)
    if (loggedIn || preview === 'survey' || preview === 'celebration') maybeShow()
    else visible.value = false
  },
  { immediate: true },
)

// 만족도 조사가 닫히면 차례를 넘긴다
watch(visible, (shown) => {
  if (!shown) uiStore.surveyTurn = false
})

function handleKeydown(event) {
  if (visible.value && event.key === 'Escape') close()
}
onMounted(() => document.addEventListener('keydown', handleKeydown))
onUnmounted(() => {
  document.removeEventListener('keydown', handleKeydown)
  clearTimeout(timer)
})
</script>

<template>
  <Teleport to="body">
    <Transition name="sv">
      <div v-if="visible" class="sv-overlay">
        <div class="sv-panel" role="dialog" aria-modal="true" aria-label="SKALA-Hub 만족도 조사">
          <button class="sv-close" aria-label="닫기" @click="close">✕</button>

          <div class="sv-body">
            <h2 class="sv-title">그동안 SKALA-Hub 이용은 어떠셨나요? 🙂</h2>
            <p class="sv-sub">
              그동안 SKALA-Hub를 이용해 주셔서 감사합니다.<br />
              잠시 시간을 내어 SKALA-Hub에 대한 소감을 남겨 주시면 감사하겠습니다.
            </p>

            <div class="sv-stars" role="radiogroup" aria-label="별점" @mouseleave="hoverRating = 0">
              <button
                v-for="n in 5"
                :key="n"
                type="button"
                class="sv-star"
                :class="{ on: n <= shownRating }"
                role="radio"
                :aria-checked="rating === n"
                :aria-label="`${n}점 - ${RATING_LABELS[n - 1]}`"
                @mouseenter="hoverRating = n"
                @click="rating = n"
              >
                ★
              </button>
            </div>
            <div class="sv-rating-label">
              {{ shownRating ? RATING_LABELS[shownRating - 1] : '' }}
            </div>

            <!-- 별점을 고른 뒤에만 - 처음부터 질문이 잔뜩 보이면 부담된다 -->
            <div v-if="rating" class="sv-more">
              <p class="sv-question">
                {{ reasonQuestion }} <span class="sv-question-hint">(복수 선택 가능)</span>
              </p>
              <div class="sv-chips">
                <button
                  v-for="r in reasonOptions"
                  :key="r.key"
                  type="button"
                  class="sv-chip"
                  :class="{ on: reasons.includes(r.key) }"
                  :aria-pressed="reasons.includes(r.key)"
                  @click="toggleReason(r.key)"
                >
                  {{ r.label }}
                </button>
              </div>
              <textarea
                v-model="comment"
                class="sv-comment"
                rows="3"
                maxlength="1000"
                :placeholder="commentPlaceholder"
              ></textarea>
            </div>

            <button type="button" class="sv-submit" :disabled="!rating || submitting" @click="submit">
              {{ submitting ? '보내는 중…' : '제출하기' }}
            </button>
            <p class="sv-note">* 응답은 익명으로 처리되며, 반 정보만 수집됩니다</p>
          </div>

        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.sv-overlay {
  position: fixed;
  inset: 0;
  background: rgba(26, 26, 46, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  z-index: 1100;
}

.sv-panel {
  position: relative;
  width: 100%;
  max-width: 460px;
  max-height: 90vh;
  background: #ffffff;
  border-radius: 16px;
  box-shadow: 0 24px 60px rgba(26, 26, 46, 0.25);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.sv-close {
  position: absolute;
  top: 14px;
  right: 14px;
  width: 32px;
  height: 32px;
  border: none;
  border-radius: 50%;
  background: #f1f2f6;
  color: #1a1a2e;
  font-size: 14px;
  cursor: pointer;
}

.sv-body {
  padding: 32px 28px 24px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  overflow-y: auto;
}

.sv-title {
  margin: 0;
  font-size: 17px;
  font-weight: 700;
  color: #1a1a2e;
}

.sv-sub {
  margin: 10px 0 0;
  font-size: 13px;
  line-height: 1.6;
  color: #636e72;
}

.sv-note {
  margin: 10px 0 0;
  font-size: 11.5px;
  color: #a0a3ad;
}

.sv-stars {
  display: flex;
  gap: 6px;
  margin-top: 22px;
}

.sv-star {
  padding: 0 2px;
  border: none;
  background: none;
  font-size: 34px;
  line-height: 1;
  color: #dfe1e8;
  cursor: pointer;
  transition: color 0.12s ease, transform 0.12s ease;
}

.sv-star.on {
  color: #f6b93b;
}

.sv-star:hover {
  transform: scale(1.12);
}

.sv-rating-label {
  margin-top: 8px;
  min-height: 18px;
  font-size: 12.5px;
  font-weight: 600;
  color: #4a3f8f;
}

.sv-more {
  width: 100%;
  margin-top: 18px;
}

.sv-question {
  margin: 0;
  font-size: 13.5px;
  font-weight: 700;
  color: #1a1a2e;
}

.sv-question-hint {
  margin-left: 4px;
  font-size: 11.5px;
  font-weight: 400;
  color: #a0a3ad;
}

.sv-chips {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 7px;
  margin-top: 12px;
}

.sv-chip {
  padding: 7px 12px;
  border: 1px solid rgba(26, 26, 46, 0.14);
  border-radius: 999px;
  background: #ffffff;
  color: #636e72;
  font-size: 12.5px;
  cursor: pointer;
  transition: background 0.12s ease, border-color 0.12s ease, color 0.12s ease;
}

.sv-chip:hover {
  border-color: #6c5ce7;
}

.sv-chip.on {
  border-color: #6c5ce7;
  background: rgba(108, 92, 231, 0.1);
  color: #4a3f8f;
  font-weight: 600;
}

.sv-comment {
  width: 100%;
  margin-top: 14px;
  padding: 12px 14px;
  border: 1px solid rgba(26, 26, 46, 0.14);
  border-radius: 10px;
  font: inherit;
  font-size: 13px;
  line-height: 1.6;
  color: #1a1a2e;
  resize: vertical;
}

.sv-comment:focus {
  outline: none;
  border-color: #6c5ce7;
  box-shadow: 0 0 0 3px rgba(108, 92, 231, 0.15);
}

.sv-submit {
  width: 100%;
  margin-top: 18px;
  padding: 12px 16px;
  border: none;
  border-radius: 10px;
  background: #4a3f8f;
  color: #ffffff;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
}

.sv-submit:hover:not(:disabled) {
  background: #6c5ce7;
}

.sv-submit:disabled {
  opacity: 0.45;
  cursor: default;
}

.sv-enter-active,
.sv-leave-active {
  transition: opacity 0.2s ease;
}

.sv-enter-from,
.sv-leave-to {
  opacity: 0;
}

.sv-fade-enter-active {
  transition: opacity 0.2s ease;
}

.sv-fade-enter-from {
  opacity: 0;
}
</style>
