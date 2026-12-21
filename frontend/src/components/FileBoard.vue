<script setup>
// 파일 모음 탭 - 정보 공유 글에 붙은 문서를 한곳에 모아 보여준다 (슬랙이 닫혀도 사이트에서 바로 받을 수 있게).
// 이미지·영상과 25MB 넘는 파일은 서버가 목록에서 뺀다 (FileListController). 받기는 /api/files/post/{id}.
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { fetchFileList } from '../api/files'
import { useAuthStore } from '../stores/auth'

const authStore = useAuthStore()
const apiBase = import.meta.env.VITE_API_BASE_URL

// 종류 칩 - 서버(FileListController)의 kind 값과 같은 키
const KINDS = [
  { key: 'pdf', icon: '📕', label: 'PDF' },
  { key: 'doc', icon: '📝', label: '문서·PPT' },
  { key: 'sheet', icon: '📊', label: '엑셀·CSV' },
  { key: 'text', icon: '📄', label: '텍스트·코드' },
  { key: 'zip', icon: '🗜️', label: '압축' },
  { key: 'app', icon: '💽', label: '설치 파일' },
  { key: 'other', icon: '📎', label: '기타' },
]
const kindIcon = (key) => KINDS.find((k) => k.key === key)?.icon ?? '📎'

const keyword = ref('')
const kind = ref('')
const page = ref(0)
const SIZE = 20

const items = ref([])
const total = ref(0)
const kindCounts = ref({})
const loading = ref(true)
const error = ref('')

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / SIZE)))
const allCount = computed(() => Object.values(kindCounts.value).reduce((a, b) => a + b, 0))
const visibleKinds = computed(() => KINDS.filter((k) => (kindCounts.value[k.key] ?? 0) > 0))

// 요청이 겹칠 때 늦게 도착한 옛 응답이 새 결과를 덮지 않게 번호를 매긴다
let requestSeq = 0
async function load() {
  const seq = ++requestSeq
  loading.value = true
  error.value = ''
  try {
    const { data } = await fetchFileList({ keyword: keyword.value.trim(), kind: kind.value, page: page.value, size: SIZE })
    if (seq !== requestSeq) return
    items.value = data.items
    total.value = data.total
    kindCounts.value = data.kindCounts ?? {}
  } catch {
    if (seq !== requestSeq) return
    error.value = '파일 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.'
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

function selectKind(key) {
  kind.value = kind.value === key ? '' : key
  page.value = 0
  load()
}

// 검색어는 입력이 멈춘 뒤에 조회한다 (글자마다 DB를 읽지 않게)
let debounceTimer = null
watch(keyword, () => {
  clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => {
    page.value = 0
    load()
  }, 300)
})
onUnmounted(() => clearTimeout(debounceTimer))

function goPage(next) {
  if (next < 0 || next >= totalPages.value) return
  page.value = next
  load()
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

onMounted(load)

// <a href>는 Authorization 헤더를 못 붙이므로 쿼리 파라미터로 토큰을 싣는다 (PostCard의 proxySrc와 같은 방식)
function downloadHref(path) {
  return authStore.token ? `${apiBase}${path}?token=${authStore.token}` : `${apiBase}${path}`
}

function formatSize(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)}MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)}KB`
  return `${bytes}B`
}

function formatDate(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleDateString('sv-SE').replaceAll('-', '.')
}

// "4기_판교_3반_오다연" 같은 슬랙 표시 이름은 피드 카드와 똑같이 그대로 보여준다
</script>

<template>
  <section class="fb">
    <div class="fb-search">
      <input v-model="keyword" type="search" class="fb-input" placeholder="파일 이름으로 검색 (예: SQLD, 면접, 가이드)" />
    </div>

    <div class="fb-chips">
      <button type="button" class="fb-chip" :class="{ active: !kind }" @click="selectKind('')">
        전체 <span class="fb-count">{{ allCount }}</span>
      </button>
      <button
        v-for="k in visibleKinds"
        :key="k.key"
        type="button"
        class="fb-chip"
        :class="{ active: kind === k.key }"
        @click="selectKind(k.key)"
      >
        {{ k.icon }} {{ k.label }} <span class="fb-count">{{ kindCounts[k.key] }}</span>
      </button>
    </div>

    <p class="fb-note">이미지와 영상, 25MB가 넘는 파일은 이 목록에 없습니다. 게시글에서 확인해 주세요.</p>

    <div v-if="error" class="fb-empty">{{ error }}</div>
    <div v-else-if="loading && items.length === 0" class="fb-empty">불러오는 중...</div>
    <div v-else-if="items.length === 0" class="fb-empty">조건에 맞는 파일이 없습니다.</div>

    <ul v-else class="fb-list" :class="{ loading }">
      <li v-for="f in items" :key="f.id" class="fb-row">
        <span class="fb-icon" aria-hidden="true">{{ kindIcon(f.kind) }}</span>
        <div class="fb-main">
          <div class="fb-name">{{ f.name }}</div>
          <div class="fb-meta">
            {{ formatSize(f.sizeBytes) }} · {{ f.userName }} · {{ formatDate(f.postCreatedAt) }}
          </div>
          <router-link :to="{ name: 'post-detail', params: { id: f.postId } }" class="fb-post">
            📌 {{ f.postTitle }}
          </router-link>
        </div>
        <a class="fb-download" :href="downloadHref(f.downloadUrl)" download>받기</a>
      </li>
    </ul>

    <div v-if="totalPages > 1" class="fb-pager">
      <button type="button" :disabled="page === 0" @click="goPage(page - 1)">‹ 이전</button>
      <span>{{ page + 1 }} / {{ totalPages }}</span>
      <button type="button" :disabled="page >= totalPages - 1" @click="goPage(page + 1)">다음 ›</button>
    </div>
  </section>
</template>

<style scoped>
.fb {
  margin-top: 8px;
}

.fb-input {
  width: 100%;
  box-sizing: border-box;
  padding: 12px 16px;
  border: 1px solid #e6e3f3;
  border-radius: 12px;
  background: #fff;
  font-size: 14px;
  font-family: inherit;
  color: #1a1a2e;
}

.fb-input:focus {
  outline: none;
  border-color: #6c5ce7;
}

.fb-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 14px;
}

.fb-chip {
  border: 1px solid #e6e3f3;
  background: #fff;
  color: #1a1a2e;
  padding: 8px 14px;
  border-radius: 999px;
  font-size: 13px;
  font-family: inherit;
  cursor: pointer;
}

.fb-chip:hover {
  background: #f3f1ff;
}

.fb-chip.active {
  background: #4a3f8f;
  border-color: #4a3f8f;
  color: #fff;
}

.fb-count {
  margin-left: 4px;
  font-weight: 700;
  opacity: 0.75;
}

.fb-note {
  margin: 12px 2px 0;
  font-size: 12px;
  color: #636e72;
}

.fb-list {
  list-style: none;
  margin: 14px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.fb-list.loading {
  opacity: 0.55;
}

.fb-row {
  display: flex;
  align-items: center;
  gap: 14px;
  background: #fff;
  border-radius: 14px;
  padding: 14px 18px;
  box-shadow: 0 2px 8px rgba(26, 26, 46, 0.05);
}

.fb-icon {
  font-size: 26px;
  flex: none;
}

.fb-main {
  flex: 1;
  min-width: 0;
}

.fb-name {
  font-size: 14.5px;
  font-weight: 700;
  color: #1a1a2e;
  overflow-wrap: anywhere;
}

.fb-meta {
  margin-top: 3px;
  font-size: 12px;
  color: #636e72;
}

.fb-post {
  display: inline-block;
  margin-top: 6px;
  font-size: 12.5px;
  color: #4a3f8f;
  text-decoration: none;
}

.fb-post:hover {
  text-decoration: underline;
}

.fb-download {
  flex: none;
  padding: 9px 18px;
  border-radius: 10px;
  background: #4a3f8f;
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  text-decoration: none;
}

.fb-download:hover {
  background: #3b3173;
}

.fb-empty {
  margin-top: 40px;
  text-align: center;
  color: #636e72;
  font-size: 14px;
}

.fb-pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 16px;
  margin: 22px 0 6px;
  font-size: 13px;
  color: #636e72;
}

.fb-pager button {
  border: 1px solid #e6e3f3;
  background: #fff;
  border-radius: 10px;
  padding: 8px 14px;
  font-family: inherit;
  cursor: pointer;
}

.fb-pager button:disabled {
  opacity: 0.4;
  cursor: default;
}
</style>
