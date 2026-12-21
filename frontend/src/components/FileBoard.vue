<script setup>
// 파일 모음 탭 - 정보 공유 글에 붙은 문서를 한곳에 모아 보여준다 (슬랙이 닫혀도 사이트에서 바로 받을 수 있게).
// 이미지·영상과 25MB 넘는 파일은 서버가 목록에서 뺀다 (FileListController). 받기는 /api/files/post/{id}.
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { fetchFileList } from '../api/files'
import SortFilter from './SortFilter.vue'
import { useAuthStore } from '../stores/auth'
import { useToastStore } from '../stores/toast'

const authStore = useAuthStore()
const toastStore = useToastStore()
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
const sort = ref('latest')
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
    const { data } = await fetchFileList({ kind: kind.value, sort: sort.value, page: page.value, size: SIZE })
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

// ── 글별 묶기 ─────────────────────────────
// 서버가 같은 글의 파일을 이어서 내려준다. 머리글 없이, 같은 글의 첫 줄에만 글 제목·올린 사람을 보여주고
// 이어지는 줄은 이름과 크기만 보여준다. 글 하나에 파일이 둘 이상이면 첫 줄 아래에 "모두 받기" 링크가 붙는다.
// (페이지 경계에서 한 글이 나뉘면 다음 페이지 첫 줄에서 다시 글 정보가 나온다)
const rows = computed(() =>
  items.value.map((f, i, all) => {
    const first = i === 0 || all[i - 1].postId !== f.postId
    const nextSame = i < all.length - 1 && all[i + 1].postId === f.postId
    // 첫 줄이면 이 글에서 이어지는 파일들을 모은다 ("모두 받기"에 쓴다)
    let end = i
    if (first) while (end + 1 < all.length && all[end + 1].postId === f.postId) end += 1
    return { f, first, nextSame, groupFiles: first ? all.slice(i, end + 1) : [] }
  }),
)

// ── 받기 (개별 파일, 여러 개는 하나씩 차례로) ─────────────────────────────
// zip으로 묶지 않고 파일을 하나씩 받는다 - 서버 작업 없이 되고, 받은 뒤 압축을 풀 필요도 없다.
// 처음 여러 개를 연달아 받으면 크롬이 "여러 파일 다운로드를 허용할까요?"라고 한 번 물어본다 (브라우저가 하는 것)
const DOWNLOAD_GAP_MS = 450

async function downloadMany(files) {
  if (files.length > 1) toastStore.show(`${files.length}개 파일을 차례로 받습니다. 브라우저가 여러 파일 허용을 물으면 '허용'을 눌러 주세요.`, { duration: 6000 })
  for (const f of files) {
    const a = document.createElement('a')
    a.href = downloadHref(f.downloadUrl)
    a.download = f.name
    a.style.display = 'none'
    document.body.appendChild(a)
    a.click()
    a.remove()
    await new Promise((resolve) => setTimeout(resolve, DOWNLOAD_GAP_MS))
  }
}

// ── 선택해서 받기 ──
// "선택" 버튼을 눌러야 선택할 수 있다 (줄마다 이미 "다운로드" 버튼이 있어서, 평소엔 한 개씩 받고 여러 개일 때만 선택 모드를 쓴다).
// 선택 모드에서는 같은 자리의 버튼이 "취소"로 바뀌고, 도구 줄의 ✕·Esc로도 나갈 수 있다.
// 선택은 페이지를 넘겨도 이어진다 (장바구니처럼). 다른 페이지의 파일도 받을 수 있게 id → 파일 정보를 통째로 들고 있다.
// "전체 선택"은 지금 보이는 페이지가 아니라 현재 종류 필터에 맞는 모든 페이지의 파일을 고른다.
const selecting = ref(false)
const selected = ref(new Map())
const selectingAll = ref(false)

function toggleSelecting() {
  selecting.value = !selecting.value
  selected.value = new Map()
}

function toggleFile(f) {
  const next = new Map(selected.value)
  if (next.has(f.id)) next.delete(f.id)
  else next.set(f.id, f)
  selected.value = next
}

// 선택만 비운다 (모드는 유지)
function clearSelection() {
  selected.value = new Map()
}

const allSelected = computed(() => total.value > 0 && selected.value.size >= total.value)

// 모든 페이지의 파일을 가져와 선택한다 (한 번에 최대 50개씩 - 서버 한도)
async function selectAll() {
  if (selectingAll.value) return
  selectingAll.value = true
  try {
    const next = new Map()
    for (let p = 0; p < 20; p += 1) {
      const { data } = await fetchFileList({ kind: kind.value, sort: sort.value, page: p, size: 50 })
      data.items.forEach((f) => next.set(f.id, f))
      if (next.size >= data.total || data.items.length === 0) break
    }
    selected.value = next
  } catch {
    toastStore.show('전체 선택에 실패했습니다. 잠시 후 다시 시도해 주세요.')
  } finally {
    selectingAll.value = false
  }
}

async function downloadSelected() {
  const files = [...selected.value.values()]
  if (files.length === 0) return
  selecting.value = false
  selected.value = new Map()
  await downloadMany(files)
}

// 종류 필터를 바꾸면 다른 목록이 되므로 선택은 비운다 (페이지·정렬을 바꿀 때는 이어 간다)
watch(kind, clearSelection)

// Esc로 선택 모드를 나간다
function onKeydown(e) {
  if (e.key === 'Escape' && selecting.value) toggleSelecting()
}
onMounted(() => window.addEventListener('keydown', onKeydown))
onUnmounted(() => window.removeEventListener('keydown', onKeydown))

// 정렬을 바꾸면 1페이지부터 다시
watch(sort, () => {
  page.value = 0
  load()
})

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
    <!-- 한 줄: 왼쪽 종류 칩, 오른쪽 끝 선택 · 정렬 (좁으면 도구가 아래줄 오른쪽으로 내려간다) -->
    <div class="fb-filterbar">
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

      <div class="fb-tools">
        <button type="button" class="fb-select-btn" :class="{ on: selecting }" @click="toggleSelecting">
          {{ selecting ? '취소' : '선택' }}
        </button>
        <SortFilter v-model="sort" :options="['latest', 'popular', 'oldest']" />
      </div>
    </div>

    <!-- 선택 모드: 목록 바로 위에 나타나는 도구 줄 - 스크롤해도 위에 붙어 따라온다 -->
    <div v-if="selecting" class="fb-selwrap">
      <div class="fb-selbar" role="toolbar" aria-label="선택한 파일 받기">
        <button type="button" class="fb-sel-x" aria-label="선택 모드 끝내기" title="선택 모드 끝내기 (Esc)" @click="toggleSelecting">
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
        </button>
        <span class="fb-sel-count">{{ selected.size }}개 선택됨</span>
        <span class="fb-sel-actions">
          <button v-if="!allSelected" type="button" class="fb-sel-text" :disabled="selectingAll" @click="selectAll">
            {{ selectingAll ? '불러오는 중…' : `전체 선택 (${total})` }}
          </button>
          <button type="button" class="fb-sel-text" :disabled="selected.size === 0" @click="clearSelection">선택 해제</button>
          <button type="button" class="fb-sel-go" :disabled="selected.size === 0" @click="downloadSelected">
            <svg class="fb-download-icon" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 2.5v7.5" />
              <path d="M4.8 7.2 8 10.4l3.2-3.2" />
              <path d="M3 13h10" />
            </svg>
            받기
          </button>
        </span>
      </div>
    </div>

    <div v-if="error" class="fb-empty">{{ error }}</div>
    <div v-else-if="loading && items.length === 0" class="fb-empty">불러오는 중...</div>
    <div v-else-if="items.length === 0" class="fb-empty">조건에 맞는 파일이 없습니다.</div>

    <!-- 한 장의 판 안에 얇은 선으로 나뉜 목록 - 모든 줄이 같은 모양 (같은 글의 파일은 서버가 이어서 내려준다) -->
    <ul v-else class="fb-list" :class="{ loading, picking: selecting }">
      <li
        v-for="r in rows"
        :key="r.f.id"
        class="fb-row"
        :class="{ joined: r.nextSame, cont: !r.first, picked: selected.has(r.f.id) }"
        @click="selecting && toggleFile(r.f)"
      >
        <!-- 확장자 타일 자리: 선택 모드에서는 동그란 체크로 바뀐다 -->
        <span class="fb-lead">
          <span class="fb-tile" :style="kindStyle(r.f.kind)">{{ extLabel(r.f) }}</span>
          <span
            class="fb-check"
            :class="{ on: selected.has(r.f.id) }"
            role="checkbox"
            :aria-checked="selected.has(r.f.id)"
            :aria-label="`${r.f.name} 선택`"
            @click.stop="toggleFile(r.f)"
          >
            <svg viewBox="0 0 16 16"><path d="M4 8.5 7 11.5 12 5" /></svg>
          </span>
        </span>
        <div class="fb-main">
          <div class="fb-name" :title="r.f.name">{{ r.f.name }}</div>
          <template v-if="r.first">
            <div class="fb-meta">{{ formatSize(r.f.sizeBytes) }} · {{ r.f.userName }} · {{ formatDate(r.f.postCreatedAt) }}</div>
            <router-link
              :to="{ name: 'post-detail', params: { id: r.f.postId } }"
              class="fb-post"
              :title="r.f.postTitle"
              @click="selecting && $event.preventDefault()"
            >
              {{ r.f.postTitle }}
            </router-link>
            <button
              v-if="r.groupFiles.length > 1 && !selecting"
              type="button"
              class="fb-all"
              @click.stop="downloadMany(r.groupFiles)"
            >
              이 글의 파일 {{ r.groupFiles.length }}개 모두 받기
            </button>
          </template>
          <div v-else class="fb-meta">{{ formatSize(r.f.sizeBytes) }}</div>
        </div>
        <a
          v-if="!selecting"
          class="fb-download"
          :href="downloadHref(r.f.downloadUrl)"
          download
          :aria-label="`${r.f.name} 다운로드`"
        >
          <svg class="fb-download-icon" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M8 2.5v7.5" />
            <path d="M4.8 7.2 8 10.4l3.2-3.2" />
            <path d="M3 13h10" />
          </svg>
          <span class="fb-download-text">다운로드</span>
        </a>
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

/* 카테고리 칩(CategoryFilter)과 같은 값 그대로 */
.fb-filterbar {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-top: 14px;
}

.fb-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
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

/* 같은 글의 파일이 이어질 때: 사이는 연한 점선, 이어지는 줄은 위아래 여백을 줄인다 */
.fb-row.joined {
  border-bottom: 1px dashed rgba(26, 26, 46, 0.12);
}

.fb-row.cont {
  padding-top: 10px;
  padding-bottom: 10px;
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
/* inline-block + max-width: 줄 전체 폭이 아니라 글자 위만 눌리게 한다 (오른쪽 빈 곳을 눌러도 글로 넘어가던 문제) */
.fb-post {
  display: inline-block;
  max-width: 100%;
  vertical-align: top;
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

.fb-tools {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
  margin-left: auto; /* 칩 줄이 꽉 차서 아래로 내려가도 오른쪽 끝에 맞춘다 */
}

/* 정렬 상자(.sort-trigger)와 선택 버튼의 높이·글자 크기·테두리를 똑같이 맞춘다 */
.fb-select-btn {
  height: 38px;
  box-sizing: border-box;
  padding: 0 16px;
  border-radius: 10px;
  border: 1px solid rgba(26, 26, 46, 0.08);
  background: #ffffff;
  color: #1a1a2e;
  font-size: 13px;
  font-weight: 600;
  font-family: inherit;
  cursor: pointer;
}

.fb-select-btn:hover {
  background: #f3f1ff;
}

/* 선택 모드일 땐 "취소"로 바뀌고 연한 보라로 켜진 표시 */
.fb-select-btn.on {
  background: #f1eefc;
  border-color: #f1eefc;
  color: #4a3f8f;
}

.fb-tools :deep(.sort-trigger) {
  height: 38px;
  box-sizing: border-box;
  padding-top: 0;
  padding-bottom: 0;
}

/* "이 글의 파일 N개 모두 받기" - 글 제목 아래의 작은 글자 버튼 */
.fb-all {
  display: block; /* 글 제목이 inline-block이라 같은 줄에 붙지 않게 다음 줄로 (버튼은 글자 너비만큼만 차지) */
  margin-top: 6px;
  padding: 0;
  border: 0;
  background: none;
  color: #636e72;
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
}

.fb-all:hover {
  color: #4a3f8f;
  text-decoration: underline;
}

/* 확장자 타일 자리 - 선택 모드에서는 타일 대신 동그란 체크가 나온다 */
.fb-lead {
  position: relative;
  flex: none;
  width: 46px;
  height: 46px;
}

.fb-tile {
  position: absolute;
  inset: 0;
  width: auto;
  height: auto;
}

.fb-check {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 24px;
  height: 24px;
  margin: -12px 0 0 -12px;
  border-radius: 50%;
  border: 1.5px solid rgba(26, 26, 46, 0.28);
  background: #ffffff;
  display: none;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.fb-list.picking .fb-tile {
  display: none;
}

.fb-list.picking .fb-check {
  display: flex;
}

.fb-list.picking .fb-row {
  cursor: pointer;
}

.fb-row.picked {
  background: #f6f4ff;
}

.fb-check svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: #ffffff;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
  opacity: 0;
}

.fb-check.on {
  background: #4a3f8f;
  border-color: #4a3f8f;
}

.fb-check.on svg {
  opacity: 1;
}

/* 선택 모드의 도구 줄 - 목록 바로 위에 있고 스크롤해도 위에 붙어 따라온다. 왼쪽 완료 · 가운데 개수 · 오른쪽 전체 선택/받기 */
/* 붙는 쪽은 바깥 래퍼: 페이지 배경색으로 채워서 줄 위로 목록이 지나가는 게 보이지 않게 한다 (바 자체만 붙이면 위 띠에 내용이 비쳐 보임) */
.fb-selwrap {
  position: sticky;
  top: 0;
  z-index: 30;
  margin-top: 4px;
  padding: 10px 0 8px;
  background: #fafafa;
}

/* 폭 900px 이하에서는 왼쪽 위에 메뉴 버튼이 떠 있으므로 그 아래에 붙인다 */
@media (max-width: 900px) {
  .fb-selwrap {
    top: 56px;
  }
}

.fb-selbar {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 8px 10px 8px 12px;
  background: #ffffff;
  border: 1px solid rgba(26, 26, 46, 0.08);
  border-radius: 12px;
  box-shadow: 0 4px 14px rgba(26, 26, 46, 0.08);
}

.fb-sel-x {
  flex: none;
  width: 34px;
  height: 34px;
  border: 0;
  border-radius: 50%;
  background: #f1eefc;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.fb-sel-x:hover {
  background: #e3ddf7;
}

.fb-sel-x svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: #4a3f8f;
  stroke-width: 1.8;
  stroke-linecap: round;
}

.fb-sel-count {
  flex: 1;
  font-size: 13.5px;
  font-weight: 700;
  color: #1a1a2e;
  white-space: nowrap;
}

.fb-sel-actions {
  display: flex;
  align-items: center;
  gap: 14px;
}

.fb-sel-text {
  border: 0;
  background: none;
  padding: 0;
  color: #4a3f8f;
  font-size: 13px;
  font-weight: 600;
  font-family: inherit;
  cursor: pointer;
  white-space: nowrap;
}

.fb-sel-text:hover {
  text-decoration: underline;
}

.fb-sel-text:disabled {
  color: #b9b4d6;
  cursor: default;
  text-decoration: none;
}

.fb-sel-go {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 18px 8px 14px;
  border: 0;
  border-radius: 999px;
  background: #4a3f8f;
  color: #ffffff;
  font-size: 13px;
  font-weight: 600;
  font-family: inherit;
  cursor: pointer;
}

.fb-sel-go:hover {
  background: #3b3173;
}

.fb-sel-go:disabled {
  background: #d9d5ee;
  cursor: default;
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
  .fb-selbar {
    gap: 8px;
    padding: 8px;
  }

  .fb-sel-actions {
    gap: 10px;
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
