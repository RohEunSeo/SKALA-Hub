// 마이페이지 통계/내가 올린 글·저장한 글·반응한 글 - 탭 전환으로 컴포넌트가 재마운트돼도
// 재조회하지 않도록 스토어에 캐싱
import { defineStore } from 'pinia'
import { ref } from 'vue'
import {
  fetchMyStats,
  fetchMyPosts,
  fetchMyCategoryCounts,
  fetchAccountLinkStatus,
  linkGoogleAccount,
  unlinkGoogleAccount,
} from '../api/mypage'
// 이 브라우저에서 연동이 확인되면 로그인 화면의 Google 로그인을 큰 버튼으로 보여주기 위한 기록
import { rememberGoogleLinkedHere } from '../composables/useGoogleLogin'

const PAGE_SIZE = 4
// 사이드바 개수 배지용 통계 재조회 기준 - 슬랙 증분 동기화 주기(5분)와 맞춤
const STATS_TTL_MS = 5 * 60 * 1000

export const useMyPageStore = defineStore('mypage', () => {
  const stats = ref(null)
  const statsLoading = ref(false)
  const statsError = ref('')
  let statsFetchedAt = 0

  const activeTab = ref('posts')
  const category = ref(null)
  const tag = ref(null)
  const posts = ref([])
  const page = ref(0)
  const totalPages = ref(0)
  const loading = ref(false)
  const postsError = ref('')

  // 카테고리 필터 탭 옆에 표시할 탭별 카테고리/태그 개수
  const categoryCounts = ref([])
  const tagCounts = ref([])

  // 한 번이라도 성공적으로 불러왔는지 - 탭을 벗어났다 돌아왔을 때 재조회를 건너뛰는 기준
  const loaded = ref(false)

  // 계정 설정 - 구글 계정 연동 상태 (교육 종료 후 슬랙 로그인 불가 대비)
  const accountLink = ref({ googleLinked: false, googleEmail: null, linkedCount: 0 })
  // 'idle' | 'loaded' | 'failed' - 상단 배너는 'loaded'일 때만 띄운다 (모르는 상태에서 "연동하세요"를 띄우면
  // 이미 연동한 사람에게 잘못된 경고가 깜빡 보임)
  const accountLinkStatus = ref('idle')
  // 진입 팝업·상단 배너·마이페이지가 로그인 직후 동시에 부르므로 진행 중인 요청 하나를 같이 기다린다
  let accountLinkRequest = null

  function loadAccountLink() {
    if (accountLinkRequest) return accountLinkRequest
    accountLinkRequest = (async () => {
      try {
        const { data } = await fetchAccountLinkStatus()
        accountLink.value = data
        accountLinkStatus.value = 'loaded'
        rememberGoogleLinkedHere(data.googleLinked)
      } catch {
        // 계정 설정은 부가 정보라 실패해도 조용히 무시 (미연동 상태로 표시)
        accountLinkStatus.value = 'failed'
      } finally {
        accountLinkRequest = null
      }
    })()
    return accountLinkRequest
  }

  // 구글 계정 연동 - 호출부(팝업)에서 받은 인가 코드를 그대로 전달, 실패 시 에러를 그대로 던져 화면에서 처리
  async function linkGoogle(code, redirectUri) {
    const { data } = await linkGoogleAccount(code, redirectUri)
    accountLink.value = data
    accountLinkStatus.value = 'loaded'
    rememberGoogleLinkedHere(data.googleLinked)
  }

  async function unlinkGoogle() {
    const { data } = await unlinkGoogleAccount()
    accountLink.value = data
    accountLinkStatus.value = 'loaded'
    rememberGoogleLinkedHere(data.googleLinked)
  }

  async function loadStats() {
    // 사이드바와 마이페이지가 동시에 마운트돼도 통계 요청은 한 번만 보냄
    if (statsLoading.value) return
    statsLoading.value = true
    statsError.value = ''
    try {
      const { data } = await fetchMyStats()
      stats.value = data
      statsFetchedAt = Date.now()
    } catch {
      statsError.value = '통계를 불러오지 못했습니다.'
    } finally {
      statsLoading.value = false
    }
  }

  async function loadPosts() {
    loading.value = true
    postsError.value = ''
    try {
      const { data } = await fetchMyPosts(
        activeTab.value,
        category.value || undefined,
        tag.value || undefined,
        page.value,
        PAGE_SIZE,
      )
      posts.value = data?.content ?? []
      totalPages.value = data?.totalPages ?? 0
    } catch {
      postsError.value = '게시글을 불러오지 못했습니다.'
      posts.value = []
    } finally {
      loading.value = false
    }
  }

  // 사이드바(내가 올린/저장한/반응한 글 개수)용 - 이미 불러온 통계가 충분히 최신이면 재호출하지 않음
  async function ensureStats() {
    if (stats.value && Date.now() - statsFetchedAt < STATS_TTL_MS) return
    await loadStats()
  }

  // 저장/저장취소 직후 사이드바 개수를 서버 재조회 없이 바로 맞추기 위함
  function adjustSavedCount(delta) {
    if (!stats.value) return
    stats.value = { ...stats.value, savedCount: Math.max(0, (stats.value.savedCount ?? 0) + delta) }
  }

  async function loadCategoryCounts() {
    try {
      const { data } = await fetchMyCategoryCounts(activeTab.value)
      categoryCounts.value = data?.categoryCounts ?? []
      tagCounts.value = data?.tagCounts ?? []
    } catch {
      // 카테고리 옆 개수는 부가 정보라 실패해도 조용히 무시(0개로 표시)하고 화면은 그대로 진행
      categoryCounts.value = []
      tagCounts.value = []
    }
  }

  function categoryCount(value) {
    return categoryCounts.value?.find((item) => item.category === value)?.count ?? 0
  }

  function tagCount(value) {
    return tagCounts.value?.find((item) => item.category === value)?.count ?? 0
  }

  // 마이페이지 마운트 시 호출 - 이미 불러온 적 있으면 API 재호출 없이 캐시된 데이터를 그대로 사용
  async function ensureLoaded() {
    if (loaded.value) return
    await Promise.all([loadStats(), loadPosts(), loadCategoryCounts(), loadAccountLink()])
    loaded.value = true
  }

  function setTab(tab) {
    if (activeTab.value === tab) return
    activeTab.value = tab
    // 탭을 바꾸면 카테고리는 항상 "전체"로 초기화 (탭마다 카테고리 분포가 달라 유지하면 혼란스러움)
    category.value = null
    tag.value = null
    page.value = 0
    return Promise.all([loadPosts(), loadCategoryCounts()])
  }

  function setCategory(newCategory, newTag = null) {
    if (category.value === newCategory && tag.value === newTag) return
    category.value = newCategory
    tag.value = newTag
    page.value = 0
    return loadPosts()
  }

  function prevPage() {
    if (page.value > 0) {
      page.value -= 1
      return loadPosts()
    }
  }

  function nextPage() {
    if (page.value + 1 < totalPages.value) {
      page.value += 1
      return loadPosts()
    }
  }

  // 동기화로 게시글/댓글/반응 데이터가 바뀌었을 때 호출 - 다음 마이페이지 방문 시 다시 불러오게 함
  function invalidateCache() {
    loaded.value = false
  }

  return {
    stats,
    statsLoading,
    statsError,
    activeTab,
    category,
    tag,
    posts,
    page,
    totalPages,
    loading,
    postsError,
    categoryCounts,
    tagCounts,
    loaded,
    accountLink,
    accountLinkStatus,
    loadStats,
    ensureStats,
    adjustSavedCount,
    loadPosts,
    loadCategoryCounts,
    loadAccountLink,
    linkGoogle,
    unlinkGoogle,
    categoryCount,
    tagCount,
    ensureLoaded,
    setTab,
    setCategory,
    prevPage,
    nextPage,
    invalidateCache,
  }
})
