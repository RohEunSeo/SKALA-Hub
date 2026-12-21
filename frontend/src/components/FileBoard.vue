<script setup>
// 파일 모음 탭 - 정보 공유 글에 붙은 문서를 한곳에 모아 보여준다 (슬랙이 닫혀도 사이트에서 바로 받을 수 있게).
// 이미지·영상과 25MB 넘는 파일은 서버가 목록에서 뺀다 (FileListController). 받기는 /api/files/post/{id}.
import { computed, onMounted, ref } from 'vue'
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

const kind = ref('')
const page = ref(0)
const SIZE = 20

const items = ref([])
const total = ref(0)
const kindCounts = ref({})
const loading = ref(true)
const error = ref('')

// 같은 글의 파일을 한 묶음으로 - 서버가 글 순서대로 내려주므로 이어진 같은 글만 합치면 된다
// (한 글의 파일이 페이지 경계에서 나뉘면 다음 페이지에서 글 제목이 한 번 더 나온다)
const groups = computed(() => {
  const result = []
  for (const f of items.value) {
    const last = result[result.length - 1]
    if (last && last.postId === f.postId) last.files.push(f)
    else result.push({ postId: f.postId, title: f.postTitle, userName: f.userName, postCreatedAt: f.postCreatedAt, files: [f] })
  }
  return result
})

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
    const { data } = await fetchFileList({ kind: kind.value, page: page.value, size: SIZE })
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
    <!-- 카테고리 칩(CategoryFilter)과 같은 마크업: 이름과 (개수)가 붙어 있는 div -->
    <nav class="fb-chips">
      <div class="chip" :class="{ active: !kind }" @click="selectKind('')">
        <span class="label">전체</span><span class="count">({{ allCount }})</span>
      </div>
      <div
        v-for="k in visibleKinds"
        :key="k.key"
        class="chip"
        :class="{ active: kind === k.key }"
        @click="selectKind(k.key)"
      >
        <span class="label">{{ k.label }}</span><span class="count">({{ kindCounts[k.key] }})</span>
      </div>
    </nav>

    <p class="fb-note">이미지와 영상, 25MB가 넘는 파일은 이 목록에 없습니다. 게시글에서 확인해 주세요.</p>

    <div v-if="error" class="fb-empty">{{ error }}</div>
    <div v-else-if="loading && items.length === 0" class="fb-empty">불러오는 중...</div>
    <div v-else-if="items.length === 0" class="fb-empty">조건에 맞는 파일이 없습니다.</div>

    <!-- 한 장의 판 안에 얇은 선으로 나뉜 목록. 글 하나에 파일이 하나면 한 줄(이름 아래에 글 제목), 둘 이상이면 그 글만 머리글을 달아 묶는다 -->
    <ul v-else class="fb-list" :class="{ loading }">
      <template v-for="g in groups" :key="`${g.postId}-${g.files[0].id}`">
        <li v-if="g.files.length > 1" class="fb-group-head">
          <router-link :to="{ name: 'post-detail', params: { id: g.postId } }" class="fb-group-link">
            <span class="fb-group-title">{{ g.title }}</span>
            <span class="fb-group-meta">{{ g.userName }} · {{ formatDate(g.postCreatedAt) }}</span>
          </router-link>
        </li>
        <li v-for="f in g.files" :key="f.id" class="fb-row">
          <span class="fb-tile" :style="kindStyle(f.kind)">{{ extLabel(f) }}</span>
          <div class="fb-main">
            <div class="fb-name" :title="f.name">{{ f.name }}</div>
            <template v-if="g.files.length === 1">
              <div class="fb-meta">{{ formatSize(f.sizeBytes) }} · {{ f.userName }} · {{ formatDate(f.postCreatedAt) }}</div>
              <router-link :to="{ name: 'post-detail', params: { id: f.postId } }" class="fb-post" :title="f.postTitle">
                {{ f.postTitle }}
              </router-link>
            </template>
            <div v-else class="fb-meta">{{ formatSize(f.sizeBytes) }}</div>
          </div>
          <a class="fb-download" :href="downloadHref(f.downloadUrl)" download :aria-label="`${f.name} 다운로드`">
            <svg class="fb-download-icon" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 2.5v7.5" />
              <path d="M4.8 7.2 8 10.4l3.2-3.2" />
              <path d="M3 13h10" />
            </svg>
            <span class="fb-download-text">다운로드</span>
          </a>
        </li>
      </template>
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

/* 카테고리 칩(CategoryFilter)과 같은 값 그대로 */
.fb-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 14px;
}

.chip {
  padding: 8px 16px;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 600;
  color: #1a1a2e;
  background: #ffffff;
  border: 1px solid rgba(26, 26, 46, 0.1);
  cursor: pointer;
}

.chip.active {
  background: #4a3f8f;
  color: #ffffff;
  border-color: #4a3f8f;
}

@media (max-width: 768px) {
  .chip .label {
    font-size: 12px;
  }

  .chip .count {
    font-size: 10px;
    opacity: 0.8;
  }
}

.fb-note {
  margin: 14px 2px 0;
  font-size: 12px;
  color: #636e72;
}

/* 한 장의 둥근 흰 판 안에 얇은 선으로 나뉜 목록 (설정 화면 같은 모양) */
.fb-list {
  list-style: none;
  margin: 16px 0 0;
  padding: 0;
  background: #ffffff;
  border: 1px solid rgba(26, 26, 46, 0.08);
  border-radius: 14px;
  overflow: hidden;
}

.fb-list.loading {
  opacity: 0.55;
}

/* 파일이 둘 이상인 글만 붙는 머리글 행 - 연한 배경으로 아래 파일들이 한 묶음임을 보여준다 */
.fb-group-head {
  background: #f6f5fb;
  border-bottom: 1px solid rgba(26, 26, 46, 0.06);
}

.fb-group-link {
  display: block;
  padding: 10px 20px;
  text-decoration: none;
}

.fb-group-title {
  display: block;
  font-size: 13px;
  font-weight: 700;
  color: #4a3f8f;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fb-group-link:hover .fb-group-title {
  text-decoration: underline;
}

.fb-group-meta {
  display: block;
  margin-top: 2px;
  font-size: 11.5px;
  color: #636e72;
}

.fb-row {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 20px;
  border-bottom: 1px solid rgba(26, 26, 46, 0.06);
  transition: background 0.15s ease;
}

.fb-row:last-child {
  border-bottom: none;
}

.fb-row:hover {
  background: #faf9ff;
}

/* 파일 종류 타일 - 작은 둥근 사각형에 확장자만 (이모지 대신) */
.fb-tile {
  flex: none;
  width: 46px;
  height: 46px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.3px;
}

.fb-main {
  flex: 1;
  min-width: 0;
}

.fb-name {
  font-size: 14.5px;
  font-weight: 700;
  color: #1a1a2e;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fb-meta {
  margin-top: 3px;
  font-size: 12px;
  color: #636e72;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 홈 칩(.pill-action)과 같은 연한 보라 알약 - 진한 채움 버튼은 이 사이트 분위기와 안 맞음 */
.fb-post {
  display: block;
  margin-top: 4px;
  font-size: 12.5px;
  color: #4a3f8f;
  text-decoration: none;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fb-post:hover {
  text-decoration: underline;
}

.fb-download {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 16px 8px 13px;
  border-radius: 999px;
  background: #f1eefc;
  color: #4a3f8f;
  font-size: 13px;
  font-weight: 600;
  text-decoration: none;
  transition: background 0.15s ease;
}

.fb-download:hover {
  background: #e3ddf7;
}

/* 다운로드 아이콘 - 선이 가는 화살표 + 받침대 */
.fb-download-icon {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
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

/* 모바일: 이름을 두 줄까지 보여주고, 다운로드는 아이콘만 둔 동그란 버튼으로 줄인다 */
@media (max-width: 560px) {
  .fb-group-link {
    padding: 10px 14px;
  }

  .fb-group-title {
    white-space: normal;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
  }

  .fb-post {
    white-space: normal;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
  }

  .fb-row {
    padding: 12px 14px;
    gap: 10px;
  }

  .fb-tile {
    width: 40px;
    height: 40px;
  }

  .fb-name {
    white-space: normal;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow-wrap: anywhere;
  }

  .fb-download {
    padding: 0;
    width: 38px;
    height: 38px;
    justify-content: center;
    gap: 0;
  }

  .fb-download-icon {
    width: 17px;
    height: 17px;
  }

  .fb-download-text {
    display: none;
  }
}
</style>
