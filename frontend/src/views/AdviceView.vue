<script setup>
// 교수님 조언 - 공지 채널에서 복사해 온 글 목록. 화면 구성은 피드와 같다(검색 → 탭 → 필터 → 정렬).
// 글이 수십 개라 한 번에 받아 검색·필터·정렬을 화면에서 처리하고, 상태는 피드(postsStore)와 섞지 않는다
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppLayout from '../components/AppLayout.vue'
import AuthRequired from '../components/AuthRequired.vue'
import PostCard from '../components/PostCard.vue'
import CategoryFilter from '../components/CategoryFilter.vue'
import SearchBar from '../components/SearchBar.vue'
import SortFilter from '../components/SortFilter.vue'
import SkeletonBlock from '../components/SkeletonBlock.vue'
import { fetchPosts } from '../api/posts'
import { useAuthStore } from '../stores/auth'
import { useBookmarksStore } from '../stores/bookmarks'
import { ADVICE_CHANNELS, visibleAdviceChannels } from '../constants/categories'

const PAGE_SIZE = 10

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const bookmarksStore = useBookmarksStore()

const channel = computed(() => ADVICE_CHANNELS.find((ch) => ch.id === route.query.channel)?.id ?? null)
const channels = computed(() => visibleAdviceChannels(authStore.user, authStore.effectiveIsAdmin))
const sort = ref('latest')
const tag = ref(null)
const keyword = ref('')
const authorQuery = ref('')
const posts = ref([])
const visibleCount = ref(PAGE_SIZE)
const loading = ref(false)
const error = ref('')

async function load() {
  loading.value = true
  error.value = ''
  try {
    const all = []
    let page = 0
    let totalPages = 1
    while (page < totalPages) {
      const { data } = await fetchPosts({ advice: true, page, size: 100 })
      all.push(...(data?.content ?? []))
      totalPages = data?.totalPages ?? 0
      page += 1
    }
    posts.value = all
    // PREVIEW-ONLY-START (커밋 전 삭제)
    if (import.meta.env.DEV && posts.value.length === 0) {
      posts.value = await (await fetch('/advice-preview.json')).json()
    }
    // PREVIEW-ONLY-END
  } catch {
    error.value = '게시글을 불러오지 못했습니다. 잠시 후 다시 시도해주세요.'
  } finally {
    loading.value = false
  }
}

function handleSearch(payload) {
  keyword.value = (payload.keyword ?? '').trim().toLowerCase()
  authorQuery.value = (payload.author ?? '').trim().toLowerCase()
}

// 채널 + 검색어까지 적용된 목록 (분류 버튼의 개수 기준)
const base = computed(() =>
  posts.value.filter((p) => {
    if (channel.value && p.sourceChannelId !== channel.value) return false
    const k = keyword.value
    if (k && ![p.content, p.aiTitle, p.userName].some((v) => v?.toLowerCase().includes(k))) return false
    return !authorQuery.value || p.userName?.toLowerCase().includes(authorQuery.value)
  }),
)
const matchesTag = (p) => !tag.value || p.tags?.includes(tag.value)

function countBy(list, keysOf) {
  const counts = new Map()
  for (const p of list) for (const key of keysOf(p)) counts.set(key, (counts.get(key) ?? 0) + 1)
  return counts
}
// 버튼 목록은 전체 글 기준(글 많은 순)이라 필터를 바꿔도 자리가 움직이지 않는다
function options(keysOf, countedList) {
  const counted = countBy(countedList, keysOf)
  return [...countBy(posts.value, keysOf)]
    .sort((a, b) => b[1] - a[1])
    .map(([value]) => ({ value, count: counted.get(value) ?? 0 }))
}
const tagOptions = computed(() => options((p) => p.tags ?? [], base.value))
const tagChips = computed(() => tagOptions.value.map((o) => ({ value: o.value, shortLabel: o.value })))
const tagCounts = computed(() => ({
  all: base.value.length,
  ...Object.fromEntries(tagOptions.value.map((o) => [o.value, o.count])),
}))

const filtered = computed(() => {
  const list = base.value.filter(matchesTag)
  const byDate = (a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '')
  const by = {
    latest: byDate,
    oldest: (a, b) => -byDate(a, b),
    popular: (a, b) => (b.reactionCount ?? 0) - (a.reactionCount ?? 0) || byDate(a, b),
    saved: (a, b) => (b.bookmarkCount ?? 0) - (a.bookmarkCount ?? 0) || byDate(a, b),
  }
  return list.sort(by[sort.value] ?? byDate)
})
const visiblePosts = computed(() => filtered.value.slice(0, visibleCount.value))

watch([channel, sort, tag, keyword, authorQuery], () => {
  visibleCount.value = PAGE_SIZE
})

const scopeLabel = computed(() => {
  const ch = ADVICE_CHANNELS.find((c) => c.id === channel.value)
  return [ch?.label ?? '전체 채널', tag.value ?? '전체 분류'].join(' · ')
})

function selectChannel(id) {
  router.replace({ name: 'advice', query: id ? { channel: id } : {} })
}

onMounted(() => {
  if (!authStore.isAuthenticated) return
  load()
  bookmarksStore.loadBookmarks()
})
</script>

<template>
  <AppLayout :padding-top="65">
    <AuthRequired v-if="!authStore.isAuthenticated" message="조언 글을 보려면 SKALA 교육생 인증이 필요합니다" />
    <template v-else>
      <header class="advice-header">
        <h1 class="advice-title">💡 교수님 조언</h1>
        <p class="advice-desc">공지 채널에 남겨주신 교수님들의 조언과 응원을 모았습니다 🌱</p>
      </header>

      <SearchBar @search="handleSearch" />

      <div class="advice-tabs">
        <button class="advice-tab" :class="{ active: !channel }" @click="selectChannel(null)">전체</button>
        <button
          v-for="ch in channels"
          :key="ch.id"
          class="advice-tab"
          :class="{ active: channel === ch.id }"
          @click="selectChannel(ch.id)"
        >
          {{ ch.icon }} {{ ch.label }}
        </button>
      </div>

      <CategoryFilter :options="tagChips" :counts="tagCounts" :selected="tag" @select="tag = $event" />

      <div class="advice-sort-row">
        <div class="advice-scope">
          <span>💡 {{ scopeLabel }} {{ filtered.length }}개 보는 중 👀</span>
        </div>
        <SortFilter v-model="sort" />
      </div>

      <div v-if="loading && posts.length === 0" class="advice-list" aria-hidden="true">
        <div v-for="n in 3" :key="n" class="post-card-skeleton">
          <SkeletonBlock width="70%" height="16px" />
          <SkeletonBlock width="100%" height="13px" />
          <SkeletonBlock width="90%" height="13px" />
        </div>
      </div>
      <div v-else class="advice-list">
        <PostCard v-for="post in visiblePosts" :key="post.id" :post="post" :highlight-keyword="keyword" />
      </div>

      <div v-if="error" class="status-message error">{{ error }}</div>
      <div v-else-if="!loading && filtered.length === 0" class="status-message">게시글이 없습니다.</div>
      <div v-else-if="visibleCount < filtered.length" class="load-more" @click="visibleCount += PAGE_SIZE">더보기</div>
    </template>
  </AppLayout>
</template>

<style scoped>
.advice-tabs {
  display: flex;
  gap: 24px;
  border-bottom: 1px solid rgba(26, 26, 46, 0.08);
  margin-bottom: 16px;
  overflow-x: auto;
}

.advice-tab {
  flex: none;
  padding: 10px 2px 12px;
  border: none;
  border-bottom: 2px solid transparent;
  background: none;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  color: #636e72;
  white-space: nowrap;
  cursor: pointer;
}

.advice-tab.active {
  color: #4a3f8f;
  border-bottom-color: #4a3f8f;
}

.advice-header {
  margin-bottom: 18px;
}

.advice-title {
  margin: 0 0 6px;
  font-size: 26px;
  color: #1a1a2e;
}

.advice-desc {
  margin: 0;
  font-size: 13px;
  color: #636e72;
  word-break: keep-all;
}

.advice-sort-row {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 20px;
}

.advice-scope {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  height: 38px;
  padding: 0 14px;
  border: 1px solid rgba(108, 92, 231, 0.28);
  border-radius: 10px;
  background: #f1eefc;
  font-size: 12.5px;
  font-weight: 600;
  color: #4a3f8f;
}

.advice-scope span {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.advice-list {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.post-card-skeleton {
  background: #ffffff;
  border-radius: 16px;
  padding: 24px 28px;
  box-shadow: 0 2px 12px rgba(26, 26, 46, 0.06);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.status-message {
  margin-top: 24px;
  text-align: center;
  color: #636e72;
  font-size: 14px;
}

.status-message.error {
  color: #e01e5a;
}

.loading-indicator {
  margin-top: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: #636e72;
  font-size: 14px;
}

.spinner {
  width: 16px;
  height: 16px;
  border: 2px solid rgba(74, 63, 143, 0.2);
  border-top-color: #4a3f8f;
  border-radius: 50%;
  animation: spinner-rotate 0.7s linear infinite;
}

@keyframes spinner-rotate {
  to {
    transform: rotate(360deg);
  }
}

.load-more {
  margin-top: 24px;
  text-align: center;
  padding: 12px;
  border-radius: 12px;
  background: #ffffff;
  border: 1px solid rgba(26, 26, 46, 0.1);
  color: #4a3f8f;
  font-weight: 600;
  font-size: 13px;
  cursor: pointer;
}

@media (max-width: 768px) {
  .advice-tabs {
    gap: 16px;
  }

  .advice-tab {
    font-size: 13px;
  }
}
</style>
