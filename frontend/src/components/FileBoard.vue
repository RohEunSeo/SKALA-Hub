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

// 카드 위쪽 색 영역 - 종류마다 파스텔 배경 + 진한 글자 (링크 카드의 썸네일 영역과 같은 자리)
const KIND_COLORS = {
  pdf: { bg: '#fde8e8', fg: '#c0392b' },
  doc: { bg: '#e3efff', fg: '#2b6cb0' },
  sheet: { bg: '#e1f6e9', fg: '#1e8e4e' },
  text: { bg: '#eef0f3', fg: '#4b5563' },
  zip: { bg: '#fff1d6', fg: '#b7791f' },
  app: { bg: '#ece8ff', fg: '#4a3f8f' },
  other: { bg: '#eef0f3', fg: '#636e72' },
}
const kindStyle = (key) => {
  const c = KIND_COLORS[key] ?? KIND_COLORS.other
  return { background: c.bg, color: c.fg }
}
// 파일 이름 끝의 확장자를 크게 보여준다 (없으면 종류 이름)
function extLabel(f) {
  const dot = f.name.lastIndexOf('.')
  if (dot > 0 && dot < f.name.length - 1) return f.name.slice(dot + 1).toUpperCase().slice(0, 5)
  return KINDS.find((k) => k.key === f.kind)?.label ?? 'FILE'
}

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
      <input v-model="keyword" type="search" class="fb-input" placeholder="🔍 파일 이름으로 검색 (예: SQLD, 면접, 가이드)" />
    </div>

    <div class="fb-chips">
      <button type="button" class="fb-chip" :class="{ active: !kind }" @click="selectKind('')">
        전체<span class="fb-count">{{ allCount }}</span>
      </button>
      <button
        v-for="k in visibleKinds"
        :key="k.key"
        type="button"
        class="fb-chip"
        :class="{ active: kind === k.key }"
        @click="selectKind(k.key)"
      >
        {{ k.label }}<span class="fb-count">{{ kindCounts[k.key] }}</span>
      </button>
    </div>

    <p class="fb-note">이미지와 영상, 25MB가 넘는 파일은 이 목록에 없습니다. 게시글에서 확인해 주세요.</p>

    <div v-if="error" class="fb-empty">{{ error }}</div>
    <div v-else-if="loading && items.length === 0" class="fb-empty">불러오는 중...</div>
    <div v-else-if="items.length === 0" class="fb-empty">조건에 맞는 파일이 없습니다.</div>

    <div v-else class="fb-grid" :class="{ loading }">
      <article v-for="f in items" :key="f.id" class="fb-card">
        <div class="fb-thumb" :style="kindStyle(f.kind)">
          <span class="fb-ext">{{ extLabel(f) }}</span>
          <span class="fb-size">{{ formatSize(f.sizeBytes) }}</span>
        </div>
        <div class="fb-body">
          <h3 class="fb-name" :title="f.name">{{ f.name }}</h3>
          <div class="fb-meta">{{ f.userName }} · {{ formatDate(f.postCreatedAt) }}</div>
          <router-link :to="{ name: 'post-detail', params: { id: f.postId } }" class="fb-post" :title="f.postTitle">
            {{ f.postTitle }}
          </router-link>
        </div>
        <div class="fb-foot">
          <a class="fb-download" :href="downloadHref(f.downloadUrl)" download>⬇ 받기</a>
        </div>
      </article>
    </div>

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
  padding: 13px 18px;
  border: 1px solid rgba(26, 26, 46, 0.1);
  border-radius: 12px;
  background: #ffffff;
  font-size: 14px;
  font-family: inherit;
  color: #1a1a2e;
}

.fb-input:focus {
  outline: none;
  border-color: #6c5ce7;
}

/* 카테고리 칩(CategoryFilter)과 같은 모양 */
.fb-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 16px;
}

.fb-chip {
  padding: 8px 16px;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 600;
  font-family: inherit;
  color: #1a1a2e;
  background: #ffffff;
  border: 1px solid rgba(26, 26, 46, 0.1);
  cursor: pointer;
}

.fb-chip:hover {
  background: #f3f1ff;
}

.fb-chip.active {
  background: #4a3f8f;
  color: #ffffff;
  border-color: #4a3f8f;
}

.fb-count {
  margin-left: 6px;
  opacity: 0.7;
}

.fb-note {
  margin: 12px 2px 0;
  font-size: 12px;
  color: #636e72;
}

/* 링크 모음 카드(LinkGalleryCard)와 같은 모양: 위쪽 색 영역 + 아래 본문, 3열(좁으면 2열·1열) */
.fb-grid {
  margin-top: 16px;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}

.fb-grid.loading {
  opacity: 0.55;
}

.fb-card {
  display: flex;
  flex-direction: column;
  background: #ffffff;
  border: 1px solid rgba(26, 26, 46, 0.08);
  border-radius: 12px;
  overflow: hidden;
  transition: box-shadow 0.15s ease, transform 0.15s ease;
}

.fb-card:hover {
  box-shadow: 0 4px 16px rgba(26, 26, 46, 0.1);
  transform: translateY(-2px);
}

.fb-thumb {
  position: relative;
  aspect-ratio: 2.4 / 1;
  display: flex;
  align-items: center;
  justify-content: center;
  border-bottom: 1px solid rgba(26, 26, 46, 0.06);
}

.fb-ext {
  font-size: 30px;
  font-weight: 800;
  letter-spacing: 0.5px;
}

.fb-size {
  position: absolute;
  top: 8px;
  right: 8px;
  padding: 3px 8px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.92);
  color: #1a1a2e;
  font-size: 11px;
  font-weight: 600;
  box-shadow: 0 1px 4px rgba(26, 26, 46, 0.15);
}

.fb-body {
  flex: 1;
  padding: 14px 16px 6px;
  min-width: 0;
}

.fb-name {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  line-height: 1.4;
  color: #1a1a2e;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.fb-meta {
  margin-top: 6px;
  font-size: 12px;
  color: #636e72;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fb-post {
  display: block;
  margin-top: 10px;
  padding: 8px 10px;
  border-radius: 8px;
  background: #f6f5fb;
  font-size: 12px;
  color: #4a3f8f;
  text-decoration: none;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fb-post:hover {
  background: #ece8ff;
}

.fb-foot {
  padding: 10px 16px 16px;
}

.fb-download {
  display: block;
  text-align: center;
  padding: 9px 14px;
  border-radius: 10px;
  background: #4a3f8f;
  color: #ffffff;
  font-size: 12.5px;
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
  margin: 24px 0 6px;
  font-size: 13px;
  color: #636e72;
}

.fb-pager button {
  border: 1px solid rgba(26, 26, 46, 0.1);
  background: #ffffff;
  border-radius: 10px;
  padding: 8px 14px;
  font-family: inherit;
  cursor: pointer;
}

.fb-pager button:disabled {
  opacity: 0.4;
  cursor: default;
}

@media (max-width: 900px) {
  .fb-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 560px) {
  .fb-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
