<script setup>
// 메인 홈 화면 - 요약 통계 + 카테고리별 아카이브 (별도 로그인 페이지 없이 여기서 슬랙 OAuth 콜백도 받음)
import { ref, onMounted, onUnmounted } from 'vue'
import { storeToRefs } from 'pinia'
import { useRoute, useRouter } from 'vue-router'
import AppLayout from '../components/AppLayout.vue'
import SkeletonBlock from '../components/SkeletonBlock.vue'
import NotificationBell from '../components/NotificationBell.vue'
import ViewModeToggle from '../components/ViewModeToggle.vue'
import { useAuthStore } from '../stores/auth'
import { usePostsStore } from '../stores/posts'
import { useHomeStore } from '../stores/home'
import { useToastStore } from '../stores/toast'
import { getSlackLoginUrl } from '../api/auth'
import { consumeAfterLogin } from '../utils/afterLogin'
import { slackLoginChip } from '../config/googleLinkCampaign'
import { useGoogleLogin } from '../composables/useGoogleLogin'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import SlackLogo from '../components/icons/SlackLogo.vue'
import GoogleLogo from '../components/icons/GoogleLogo.vue'
import { updatePostAsAdmin, fetchExcludedFromRanking } from '../api/admin'
import { formatRelativeTime } from '../utils/relativeTime'
import { stripSlackMarkdown } from '../utils/renderSlackText'
import FolderCard from '../components/FolderCard.vue'
import { folderTextColor } from '../utils/folderColors'
import { CATEGORIES } from '../constants/categories'
import { CELEBRATION } from '../config/celebration'
import { useUiStore } from '../stores/ui'

const AUTO_SLIDE_MS = 4000

const BOARDS = [
  { key: 'topReactions', label: '🔥 가장 반응이 많은 글', unit: '👍🏻', emptyText: '아직 반응이 달린 글이 없습니다' },
  {
    key: 'topComments',
    label: '💬 가장 댓글이 많은 글',
    unit: '💬',
    note: '* 슬랙봇이 남긴 댓글은 집계에서 제외됩니다 (댓글 수가 동일한 경우, 먼저 등록된 글이 우선)',
    emptyText: '아직 교육생 댓글이 달린 글이 없습니다',
  },
  { key: 'topSaves', label: '🔖 가장 많이 저장된 글', unit: '🔖', emptyText: '아직 저장된 글이 없습니다' },
]

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const postsStore = usePostsStore()
const homeStore = useHomeStore()
const toastStore = useToastStore()
const uiStore = useUiStore()
const { summary, summaryError, leaderboard, leaderboardLoading, leaderboardError, leaderboardPeriod } =
  storeToRefs(homeStore)

const boardIndex = ref(0)
let autoTimer = null

function selectPeriod(period) {
  boardIndex.value = 0
  homeStore.selectPeriod(period)
}

// leaderboard[board.key]를 템플릿에서 직접 접근하지 않고 항상 배열을 보장해서 반환
function boardEntries(key) {
  return leaderboard.value?.[key] ?? []
}

function startAutoSlide() {
  clearInterval(autoTimer)
  autoTimer = setInterval(() => {
    boardIndex.value = (boardIndex.value + 1) % BOARDS.length
  }, AUTO_SLIDE_MS)
}

function prevBoard() {
  boardIndex.value = (boardIndex.value - 1 + BOARDS.length) % BOARDS.length
  startAutoSlide()
}

function nextBoard() {
  boardIndex.value = (boardIndex.value + 1) % BOARDS.length
  startAutoSlide()
}

function goToBoard(index) {
  boardIndex.value = index
  startAutoSlide()
}

function goToPost(id) {
  router.push({ name: 'post-detail', params: { id } })
}

const excludingPostId = ref(null)
const showExcludedPanel = ref(false)
const excludedPosts = ref([])
const excludedLoading = ref(false)
const restoringPostId = ref(null)

// 관리자 전용 - 게시글은 삭제하지 않고 순위보드 계산에서만 제외 (재조회하면 다음 순위가 자동으로 승격됨)
async function excludeFromRanking(postId) {
  if (!window.confirm('이 글을 순위보드에서 제외할까요? (게시글 자체는 삭제되지 않습니다)')) return
  excludingPostId.value = postId
  try {
    await updatePostAsAdmin(postId, { isExcludedFromRanking: true })
    await homeStore.loadLeaderboard()
    if (showExcludedPanel.value) await loadExcludedPosts()
    toastStore.show('순위보드에서 제외했습니다')
  } catch {
    toastStore.show('제외 처리에 실패했습니다. 잠시 후 다시 시도해주세요.')
  } finally {
    excludingPostId.value = null
  }
}

async function toggleExcludedPanel() {
  showExcludedPanel.value = !showExcludedPanel.value
  if (showExcludedPanel.value) await loadExcludedPosts()
}

async function loadExcludedPosts() {
  excludedLoading.value = true
  try {
    const { data } = await fetchExcludedFromRanking()
    excludedPosts.value = data
  } catch {
    toastStore.show('제외된 글 목록을 불러오지 못했습니다.')
  } finally {
    excludedLoading.value = false
  }
}

// 제외 취소 - 원래 순위 계산에 다시 포함시킴 (실제 반응/댓글/저장 수는 계속 쌓여있었으므로 그 값 그대로 복귀)
async function restoreToRanking(postId) {
  restoringPostId.value = postId
  try {
    await updatePostAsAdmin(postId, { isExcludedFromRanking: false })
    excludedPosts.value = excludedPosts.value.filter((post) => post.id !== postId)
    await homeStore.loadLeaderboard()
    toastStore.show('순위보드로 복원했습니다')
  } catch {
    toastStore.show('복원에 실패했습니다. 잠시 후 다시 시도해주세요.')
  } finally {
    restoringPostId.value = null
  }
}

function previewText(content) {
  return stripSlackMarkdown(content).slice(0, 36)
}

function handleLogin() {
  window.location.href = getSlackLoginUrl()
}

// 수료 후 슬랙 로그인이 막힌 교육생용 대체 로그인 (마이페이지에서 미리 연동해둔 계정만 가능).
// 연동 여부를 모르는 기본 상태에선 작은 링크로, 연동 확인된 브라우저·슬랙 비활성화 이후엔 큰 버튼으로 보인다
const google = useGoogleLogin()
const { loading: googleLoginLoading, notLinkedOpen, prominent: googleProminent } = google
// Slack 로그인 버튼 옆 '1/3 비활성화 예정' 칩
const slackChip = slackLoginChip()

function categoryCount(value) {
  return summary.value?.categoryCounts?.find((item) => item.category === value)?.count ?? 0
}

function goToCategory(value) {
  postsStore.setCategory(value, null)
  router.push({ name: 'feed' })
}

// "오늘 새 글" 뱃지 클릭 - 카테고리 필터는 초기화하고 기간만 오늘로 설정한 채 피드로 이동
function goToTodayFeed() {
  postsStore.category = null
  postsStore.tag = null
  postsStore.date = 'today'
  postsStore.fetchPosts(true)
  router.push({ name: 'feed' })
}

// "전체 게시글" 뱃지 클릭 - 카테고리·기간 필터를 모두 초기화(전체)한 채 피드로 이동
function goToAllFeed() {
  postsStore.category = null
  postsStore.tag = null
  postsStore.date = null
  postsStore.fetchPosts(true)
  router.push({ name: 'feed' })
}

onMounted(() => {
  // 슬랙 OAuth 콜백이 홈으로 바로 돌아오므로 여기서 토큰을 받는다 (별도 로그인 페이지 없음)
  const { token, error } = route.query
  if (token) {
    authStore.setAuth(token)
    // 로그인 전에 가려던 곳이 있으면 그리로 (예: 팝업 "로그인하고 연동하기" → 마이페이지 연동 박스)
    const next = consumeAfterLogin()
    if (next) router.replace(next)
    else router.replace({ name: 'home' })
  } else if (error) {
    console.error('슬랙 로그인 실패:', error)
  }

  homeStore.ensureLoaded()
  startAutoSlide()
})

onUnmounted(() => {
  clearInterval(autoTimer)
})
</script>

<template>
  <AppLayout :max-width="1040">
    <div v-if="!authStore.isAuthenticated" class="login-banner">
      <div class="login-banner-text">
        <span>👋 SKALA 교육생이신가요? 로그인하면 피드·마이페이지를 모두 이용할 수 있어요.</span>
        <span class="login-banner-sub">1. SKALA 워크스페이스에 가입된 계정으로 로그인해주세요.</span>
        <span class="login-banner-sub">2. 워크스페이스 입력 화면이 뜨면 <strong>'theskala'</strong>를 입력해주세요.</span>
        <!-- 연동 여부를 모르는 기본 상태 - 슬랙 대신 누르지 않도록 큰 버튼 대신 작은 링크 (숨기면 다른 기기에서 연동한 사람이 못 찾음) -->
        <span v-if="!googleProminent" class="login-banner-sub">
          * 구글 계정을 연동해 두셨나요?
          <button type="button" class="login-google-link" :disabled="googleLoginLoading" @click="google.login">
            Google로 로그인
          </button>
        </span>
        <span v-else class="login-banner-sub">* Google 로그인은 마이페이지에서 구글 계정을 미리 연동한 분만 이용할 수 있어요.</span>
      </div>
      <div class="login-actions">
        <button class="login-btn" @click="handleLogin">
          <SlackLogo class="login-icon" />
          Slack으로 로그인
          <span class="login-chip">{{ slackChip }}</span>
        </button>
        <button v-if="googleProminent" class="login-btn-google" :disabled="googleLoginLoading" @click="google.login">
          <GoogleLogo class="login-icon" />
          Google로 로그인
        </button>
      </div>
    </div>

    <div v-if="authStore.isAuthenticated" class="top-bar">
      <ViewModeToggle />
      <img
        v-if="authStore.user?.profileImg"
        class="avatar avatar-img"
        :src="authStore.user.profileImg"
        :alt="authStore.user.name"
        title="마이페이지로 이동"
        @click="router.push({ name: 'mypage' })"
      />
      <div v-else class="avatar" title="마이페이지로 이동" @click="router.push({ name: 'mypage' })">
        {{ authStore.user?.name?.charAt(0) }}
      </div>
      <NotificationBell />
    </div>

    <p class="eyebrow">SKALA 판교캠퍼스 교육생을 위한 정보공유 아카이빙 서비스</p>
    <h1 class="greeting">
      <template v-if="authStore.isAuthenticated">안녕하세요, {{ authStore.user?.name }}님 👋</template>
      <template v-else>SKALA Hub에 오신 것을 환영합니다 👋</template>
    </h1>
    <span class="slogan">슬랙 정보공유 채널, 카테고리별로 찾고 저장하세요 🔖</span>

    <div v-if="summary" class="stat-pills">
      <button type="button" class="pill pill-action pill-celebrate" @click="uiStore.celebrationOpen = true">
        {{ CELEBRATION.reopenLabel }} <strong>👏 ›</strong>
      </button>
      <div class="pill pill-action" @click="goToTodayFeed">📬 오늘 새 글 <strong>{{ summary.todayNewPostCount ?? 0 }}개</strong> ›</div>
      <div class="pill pill-action" @click="goToAllFeed">📝 전체 게시글 <strong>{{ summary.totalPostCount ?? 0 }}개</strong> ›</div>
      <div class="pill">👥 함께하는 교육생 <strong>{{ summary.userCount ?? 0 }}명</strong></div>
      <div class="pill muted">🕐 마지막 동기화: {{ formatRelativeTime(summary.lastSyncedAt) }}</div>
    </div>
    <div v-else-if="summaryError" class="status-message">{{ summaryError }}</div>
    <div v-else class="stat-pills" aria-hidden="true">
      <div class="pill" v-for="n in 4" :key="n"><SkeletonBlock width="120px" /></div>
    </div>

    <section class="section">
      <div class="section-header">
        <span class="section-title">🏆 순위보드</span>
      </div>
      <div class="leaderboard-card">
        <div class="period-tabs">
          <span class="period-tab" :class="{ active: leaderboardPeriod === 'all' }" @click="selectPeriod('all')">전체</span>
          <span class="period-tab" :class="{ active: leaderboardPeriod === 'week' }" @click="selectPeriod('week')">이번주</span>
          <span
            v-if="authStore.effectiveIsAdmin"
            class="excluded-toggle"
            :class="{ active: showExcludedPanel }"
            @click="toggleExcludedPanel"
          >
            🚫 제외된 글 관리
          </span>
        </div>
        <div class="leaderboard-viewport">
          <div class="leaderboard-track" :style="{ transform: `translateX(-${boardIndex * 100}%)` }">
            <div v-for="board in BOARDS" :key="board.key" class="leaderboard-board">
              <div class="board-title">{{ board.label }}</div>
              <div v-if="board.note" class="board-note">{{ board.note }}</div>
              <div v-if="leaderboardLoading" class="board-empty">불러오는 중...</div>
              <div v-else-if="leaderboardError" class="board-empty">{{ leaderboardError }}</div>
              <div v-else class="board-list">
                <div
                  v-for="(entry, idx) in boardEntries(board.key)"
                  :key="entry.post.id"
                  class="board-row"
                  @click="goToPost(entry.post.id)"
                >
                  <span class="board-rank">{{ idx + 1 }}</span>
                  <span class="board-post-title">{{ previewText(entry.post.content) }}</span>
                  <span class="board-count">{{ entry.count }} {{ board.unit }}</span>
                  <button
                    v-if="authStore.effectiveIsAdmin"
                    class="board-exclude-btn"
                    type="button"
                    :disabled="excludingPostId === entry.post.id"
                    title="순위보드에서 제외 (게시글은 삭제되지 않음)"
                    @click.stop="excludeFromRanking(entry.post.id)"
                  >
                    🚫
                  </button>
                </div>
                <div v-if="boardEntries(board.key).length === 0" class="board-empty">{{ board.emptyText }}</div>
              </div>
            </div>
          </div>
        </div>
        <div class="leaderboard-nav">
          <span class="nav-btn" @click="prevBoard">‹ 이전</span>
          <div class="nav-dots">
            <span
              v-for="(board, index) in BOARDS"
              :key="board.key"
              class="dot"
              :class="{ active: index === boardIndex }"
              @click="goToBoard(index)"
            ></span>
          </div>
          <span class="nav-btn" @click="nextBoard">다음 ›</span>
        </div>

        <div v-if="showExcludedPanel" class="excluded-panel">
          <div class="excluded-panel-title">🚫 순위보드에서 제외된 글 (나한테만 보임)</div>
          <div v-if="excludedLoading" class="board-empty">불러오는 중...</div>
          <div v-else-if="excludedPosts.length === 0" class="board-empty">제외된 글이 없습니다</div>
          <div v-else class="board-list">
            <div v-for="post in excludedPosts" :key="post.id" class="board-row" @click="goToPost(post.id)">
              <span class="board-post-title">{{ previewText(post.content) }}</span>
              <span class="board-count">👍🏻 {{ post.reactionCount ?? 0 }}</span>
              <button
                class="board-exclude-btn"
                type="button"
                :disabled="restoringPostId === post.id"
                title="순위보드로 복원"
                @click.stop="restoreToRanking(post.id)"
              >
                ↩️
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="section-header">
        <span class="section-title">카테고리별 아카이브</span>
      </div>
      <div class="category-grid">
        <FolderCard
          v-for="cat in CATEGORIES"
          :key="cat.value"
          class="category-card"
          :color="cat.color"
          @click="goToCategory(cat.value)"
        >
          <div class="category-icon">{{ cat.icon }}</div>
          <div>
            <div class="category-label" :style="{ color: folderTextColor(cat.color) }">{{ cat.label }}</div>
            <div class="category-count" :style="{ color: folderTextColor(cat.color) }">글 {{ categoryCount(cat.value) }}개</div>
          </div>
        </FolderCard>
      </div>
    </section>
    <ConfirmDialog
      :open="notLinkedOpen"
      title="🔒 아직 연동되지 않은 구글 계정이에요"
      message="Google 로그인은 마이페이지에서 미리 연동한 계정만 쓸 수 있어요. Slack으로 먼저 로그인한 뒤 구글 계정을 연동해 주세요. (1월 3일 슬랙 비활성화 이후에는 연동할 수 없어요)"
      :danger="false"
      confirm-label="Slack으로 로그인하고 연동하기"
      cancel-label="닫기"
      @confirm="google.slackLoginThenLink"
      @cancel="notLinkedOpen = false"
    />
  </AppLayout>
</template>

<style scoped>
.login-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  background: #f1eefc;
  border: 1px solid rgba(74, 63, 143, 0.15);
  border-radius: 14px;
  padding: 14px 20px;
  margin-bottom: 24px;
  font-size: 13.5px;
  color: #4a3f8f;
  font-weight: 600;
}

.login-banner-text {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.login-banner-sub {
  font-size: 11.5px;
  font-weight: 500;
  opacity: 0.75;
}

.login-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  padding: 9px 18px;
  background: #4a3f8f;
  color: #fff;
  border: none;
  border-radius: 9px;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}

.login-icon {
  flex-shrink: 0;
}

.login-google-link {
  padding: 0;
  background: none;
  border: none;
  color: inherit;
  font: inherit;
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}

.login-chip {
  padding: 1px 7px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.18);
  font-size: 10.5px;
  font-weight: 600;
  white-space: nowrap;
}

.login-btn:hover {
  background: #6c5ce7;
}

.login-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.login-btn-google {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  padding: 9px 18px;
  background: #ffffff;
  color: #4a3f8f;
  border: 1px solid rgba(74, 63, 143, 0.3);
  border-radius: 9px;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}

.login-btn-google:hover {
  background: #f1eefc;
}

.top-bar {
  position: absolute;
  top: 0;
  right: 0;
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 14px;
}

.avatar {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: linear-gradient(135deg, #6c5ce7, #4a3f8f);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-weight: 700;
  font-size: 14px;
  cursor: pointer;
}

.avatar-img {
  object-fit: cover;
}

.eyebrow {
  display: block;
  font-size: 11px;
  font-weight: 400;
  color: #636e72;
  text-transform: uppercase;
  letter-spacing: 0.01em;
}

.greeting {
  margin-top: 0px;
  font-size: 24px;
  font-weight: 800;
  color: #1a1a2e;
}

.slogan {
  display: block;
  margin-top: 5px;
  font-size: 14.5px;
  color: #4a3f8f;
  font-weight: bold;
}

.stat-pills {
  margin-top: 20px;
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}

.status-message {
  margin-top: 20px;
  color: #636e72;
  font-size: 13px;
}

.pill {
  background: #ffffff;
  border-radius: 10px;
  padding: 9px 16px;
  font-size: 13px;
  color: #1a1a2e;
  box-shadow: 0 2px 8px rgba(26, 26, 46, 0.05);
}

/* 수료 축하 다시 열기 - 버튼이라 기본 테두리·글꼴만 지워서 옆 칩(.pill-action)과 똑같이 보이게 */
button.pill-celebrate {
  border: 0;
  font-family: inherit;
  line-height: inherit;
}

.pill strong {
  color: #4a3f8f;
}

.pill.muted {
  color: #636e72;
}

.pill-action {
  background: #f1eefc;
  color: #4a3f8f;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s ease;
}

.pill-action strong {
  color: #4a3f8f;
}

.pill-action:hover {
  background: #e3ddf7;
}

.section {
  margin-top: 40px;
}

.section-header {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 16px;
}

.section-title {
  font-size: 16px;
  font-weight: 800;
  color: #1a1a2e;
}

.leaderboard-card {
  background: #ffffff;
  border-radius: 16px;
  padding: 20px 24px;
  box-shadow: 0 2px 12px rgba(26, 26, 46, 0.05);
}

.period-tabs {
  display: flex;
  gap: 6px;
  margin-bottom: 14px;
}

.period-tab {
  padding: 6px 14px;
  border-radius: 20px;
  font-size: 12.5px;
  font-weight: 700;
  color: #636e72;
  background: #f4f4f4;
  cursor: pointer;
}

.period-tab.active {
  background: #4a3f8f;
  color: #ffffff;
}

.excluded-toggle {
  margin-left: auto;
  padding: 6px 14px;
  border-radius: 20px;
  font-size: 12px;
  font-weight: 700;
  color: #636e72;
  background: #f4f4f4;
  cursor: pointer;
}

.excluded-toggle.active {
  background: #f1eefc;
  color: #4a3f8f;
}

.excluded-panel {
  margin-top: 16px;
  padding-top: 16px;
  border-top: 1px solid rgba(26, 26, 46, 0.08);
}

.excluded-panel-title {
  font-size: 13px;
  font-weight: 700;
  color: #1a1a2e;
  margin-bottom: 10px;
}

.leaderboard-viewport {
  overflow: hidden;
}

.leaderboard-track {
  display: flex;
  transition: transform 0.4s ease;
}

.leaderboard-board {
  flex: 0 0 100%;
  min-width: 0;
}

.board-title {
  font-size: 14px;
  font-weight: 700;
  color: #1a1a2e;
  margin-bottom: 10px;
}

.board-note {
  font-size: 11.5px;
  color: #636e72;
  margin: -6px 0 10px;
}

.board-list {
  min-height: 132px;
}

.board-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 4px;
  border-bottom: 1px solid rgba(26, 26, 46, 0.06);
  cursor: pointer;
}

.board-row:last-child {
  border-bottom: none;
}

.board-row:hover .board-post-title {
  color: #4a3f8f;
  text-decoration: underline;
}

.board-rank {
  font-size: 14px;
  font-weight: 800;
  color: #4a3f8f;
  width: 18px;
  flex-shrink: 0;
}

.board-post-title {
  font-size: 13.5px;
  color: #1a1a2e;
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.board-count {
  font-size: 12px;
  font-weight: 600;
  color: #636e72;
  flex-shrink: 0;
}

.board-exclude-btn {
  flex-shrink: 0;
  border: none;
  background: transparent;
  font-size: 13px;
  line-height: 1;
  padding: 4px;
  cursor: pointer;
  opacity: 0.35;
  transition: opacity 0.15s ease;
}

.board-exclude-btn:hover {
  opacity: 1;
}

.board-exclude-btn:disabled {
  opacity: 0.2;
  cursor: default;
}

.board-empty {
  padding: 24px 0;
  text-align: center;
  font-size: 13px;
  color: #636e72;
}

.leaderboard-nav {
  margin-top: 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.nav-btn {
  font-size: 12.5px;
  font-weight: 600;
  color: #636e72;
  cursor: pointer;
}

.nav-btn:hover {
  color: #4a3f8f;
}

.nav-dots {
  display: flex;
  gap: 6px;
}

.dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: rgba(26, 26, 46, 0.15);
  cursor: pointer;
}

.dot.active {
  background: #4a3f8f;
}

/* flex-wrap + 카드별 고정 폭은 마지막 줄의 카드가 비어있는 만큼 나머지 카드 쪽으로 안 늘어나서
   위 순위보드(전체 폭)랑 오른쪽 끝이 안 맞았다 - grid auto-fit은 한 줄이 아니라 그리드 전체가
   같은 컬럼 트랙을 공유해서 줄마다 들쭉날쭉해지지 않고, 1fr이 남는 폭을 끝까지 채워준다.
   minmax(140px, 1fr)라 140px 밑으로는 안 줄고 컬럼 수가 먼저 준다 */
.category-grid {
  margin-top: 24px;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 18px;
}

@media (max-width: 480px) {
  .category-grid {
    gap: 12px;
  }
}

/* 아바타/알림벨(.top-bar)이 본문 폭이 넓을 땐 문제없이 오른쪽 위에 떠 있지만, 좁아지면 절대
   위치라 그 아래 안내 문구(eyebrow)/인사말이 그대로 깔려서 가려짐 - 좁을 땐 절대 위치를 풀어
   일반 흐름의 한 줄(맨 위, 오른쪽 정렬)로 빼서 겹칠 여지 자체를 없앤다.
   뷰포트가 아니라 본문 실제 가용 폭(@container, AppLayout.vue의 .app-main-inner 기준) 으로 판단 -
   사이드바+챗봇이 동시에 열려 본문만 좁아지는 경우도 잡아야 해서 */
@container (max-width: 768px) {
  .top-bar {
    position: static;
    margin-bottom: 12px;
  }
}

/* 폴더 모양/호버 효과는 FolderCard가 담당 - 여기서는 탭이 위로 삐져나오는 만큼의 여백만.
   폭은 category-grid의 grid-template-columns가 정함(140px~1fr) */
.category-card {
  margin-top: 14px;
  min-width: 0;
}

/* 아이콘/글씨는 FolderCard 폭 기준(cqw)으로 같이 줄어듦 */
.category-icon {
  font-size: clamp(14px, 13.5cqw, 27px);
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.08));
  transition: transform 0.22s ease;
}

.category-card:hover .category-icon {
  transform: scale(1.1);
}

.category-label {
  font-weight: 700;
  font-size: clamp(10.5px, 8.2cqw, 15px);
}

.category-count {
  font-size: clamp(10px, 7.6cqw, 14px);
  margin-top: 1px;
  opacity: 0.75;
}
</style>
