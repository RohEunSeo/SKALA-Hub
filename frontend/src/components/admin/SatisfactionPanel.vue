<script setup>
// 관리자용 만족도 조사 결과 - 응답 수/평균/별점 분포 + 선택지(칩)별 집계 + 최신순 의견 목록.
// AdminView가 1800줄이 넘어 섹션을 여기로 뺐다 (ChatLogPanel과 같은 방식).
// 응답자 이름은 서버가 아예 내려주지 않는다 (팝업에서 "반 정보만 보여요"라고 안내했기 때문)
import { computed, onMounted, ref } from 'vue'
import { fetchSatisfactionSummary } from '../../api/survey'
import { BAD_REASONS, GOOD_REASONS, reasonLabel } from '../../config/surveyReasons'

const PAGE_SIZE = 20

const summary = ref(null)
const items = ref([])
const page = ref(0)
const loading = ref(false)
const error = ref('')

const maxCount = computed(() => Math.max(1, ...(summary.value?.ratingCounts ?? [0])))
// 선택지 집계를 "도움 된 것(4~5점)" / "아쉬운 점(1~3점)" 두 묶음으로 나눠 많은 순으로
const GOOD_KEYS = new Set(GOOD_REASONS.map((r) => r.key))
const BAD_KEYS = new Set(BAD_REASONS.map((r) => r.key))
const reasonGroups = computed(() => {
  const counts = summary.value?.reasonCounts ?? []
  const max = Math.max(1, ...counts.map((c) => c.count))
  const pick = (keys) => counts.filter((c) => keys.has(c.key)).map((c) => ({ ...c, pct: (c.count / max) * 100 }))
  return [
    { title: '👍 도움이 된 것 (4~5점)', rows: pick(GOOD_KEYS), color: '#6c5ce7' },
    { title: '🛠 아쉬운 점 (1~3점)', rows: pick(BAD_KEYS), color: '#e01e5a' },
  ]
})

const hasMore = computed(() => summary.value && page.value + 1 < summary.value.totalPages)

async function load(nextPage = 0) {
  loading.value = true
  error.value = ''
  try {
    const { data } = await fetchSatisfactionSummary(nextPage, PAGE_SIZE)
    summary.value = data
    items.value = nextPage === 0 ? data.items : [...items.value, ...data.items]
    page.value = data.page
  } catch {
    error.value = '만족도 조사 결과를 불러오지 못했습니다.'
  } finally {
    loading.value = false
  }
}

function stars(n) {
  return '★'.repeat(n) + '☆'.repeat(5 - n)
}

function formatDate(value) {
  if (!value) return ''
  const d = new Date(value)
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

onMounted(() => load(0))
</script>

<template>
  <div class="sp-card">
    <div class="sp-head">
      <div class="sp-head-title">⭐ 사이트 만족도 조사 (팝업)</div>
      <button class="sp-refresh" :disabled="loading" @click="load(0)">새로고침</button>
    </div>

    <p v-if="error" class="sp-error">{{ error }}</p>

    <template v-if="summary">
      <div class="sp-stats">
        <div class="sp-stat">
          <div class="sp-stat-value">{{ summary.totalCount }}<span>명</span></div>
          <div class="sp-stat-label">응답 수</div>
        </div>
        <div class="sp-stat">
          <div class="sp-stat-value">{{ summary.totalCount ? summary.averageRating.toFixed(2) : '-' }}<span>/ 5</span></div>
          <div class="sp-stat-label">평균 별점</div>
        </div>

        <!-- 별점 분포 - 5점부터 위에서 아래로 -->
        <div class="sp-dist">
          <div v-for="n in [5, 4, 3, 2, 1]" :key="n" class="sp-dist-row">
            <span class="sp-dist-label">{{ n }}점</span>
            <div class="sp-dist-track">
              <div class="sp-dist-bar" :style="{ width: `${(summary.ratingCounts[n - 1] / maxCount) * 100}%` }"></div>
            </div>
            <span class="sp-dist-count">{{ summary.ratingCounts[n - 1] }}</span>
          </div>
        </div>
      </div>

      <!-- 선택지별 고른 사람 수 -->
      <div v-if="summary.totalCount" class="sp-reasons">
        <div v-for="group in reasonGroups" :key="group.title" class="sp-reason-group">
          <div class="sp-reason-title">{{ group.title }}</div>
          <p v-if="!group.rows.length" class="sp-reason-empty">아직 고른 사람이 없어요</p>
          <div v-for="row in group.rows" :key="row.key" class="sp-dist-row">
            <span class="sp-reason-label">{{ reasonLabel(row.key) }}</span>
            <div class="sp-dist-track">
              <div class="sp-dist-bar" :style="{ width: `${row.pct}%`, background: group.color }"></div>
            </div>
            <span class="sp-dist-count">{{ row.count }}</span>
          </div>
        </div>
      </div>

      <p v-if="!items.length" class="sp-empty">아직 응답이 없어요.</p>
      <ul v-else class="sp-list">
        <li v-for="item in items" :key="item.id" class="sp-item">
          <div class="sp-item-meta">
            <span class="sp-item-stars" :class="{ low: item.rating <= 3 }">{{ stars(item.rating) }}</span>
            <span class="sp-item-class">{{ item.classLabel }}</span>
            <span class="sp-item-date">{{ formatDate(item.createdAt) }}</span>
          </div>
          <div v-if="item.reasons?.length" class="sp-item-reasons">
            <span v-for="key in item.reasons" :key="key" class="sp-item-reason" :class="{ low: item.rating <= 3 }">
              {{ reasonLabel(key) }}
            </span>
          </div>
          <p v-if="item.comment" class="sp-item-comment">{{ item.comment }}</p>
          <p v-else-if="!item.reasons?.length" class="sp-item-comment muted">(의견 없음)</p>
        </li>
      </ul>

      <button v-if="hasMore" class="sp-more" :disabled="loading" @click="load(page + 1)">더 보기</button>
    </template>
  </div>
</template>

<style scoped>
.sp-card {
  background: #ffffff;
  border-radius: 14px;
  padding: 20px;
  box-shadow: 0 2px 12px rgba(26, 26, 46, 0.05);
  margin-bottom: 16px;
}

.sp-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
}

.sp-head-title {
  font-size: 14px;
  font-weight: 700;
  color: #1a1a2e;
}

.sp-refresh,
.sp-more {
  padding: 6px 12px;
  border: 1px solid rgba(74, 63, 143, 0.3);
  border-radius: 8px;
  background: #ffffff;
  color: #4a3f8f;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.sp-refresh:disabled,
.sp-more:disabled {
  opacity: 0.5;
  cursor: default;
}

.sp-error {
  font-size: 13px;
  color: #e01e5a;
}

.sp-stats {
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
  align-items: stretch;
  margin-bottom: 18px;
}

.sp-stat {
  min-width: 110px;
  padding: 14px 16px;
  border-radius: 12px;
  background: #f1eefc;
}

.sp-stat-value {
  font-size: 22px;
  font-weight: 800;
  color: #4a3f8f;
}

.sp-stat-value span {
  margin-left: 3px;
  font-size: 12px;
  font-weight: 600;
  color: #636e72;
}

.sp-stat-label {
  margin-top: 2px;
  font-size: 12px;
  color: #636e72;
}

.sp-dist {
  flex: 1;
  min-width: 220px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 4px;
}

.sp-dist-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: #636e72;
}

.sp-dist-label {
  width: 26px;
}

.sp-dist-track {
  flex: 1;
  height: 8px;
  border-radius: 999px;
  background: #f1f2f6;
  overflow: hidden;
}

.sp-dist-bar {
  height: 100%;
  border-radius: 999px;
  background: #f6b93b;
}

.sp-dist-count {
  width: 28px;
  text-align: right;
}

.sp-reasons {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 16px;
  margin-bottom: 18px;
  padding: 14px 16px;
  border-radius: 12px;
  background: #fafafa;
}

.sp-reason-group {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.sp-reason-title {
  margin-bottom: 4px;
  font-size: 12.5px;
  font-weight: 700;
  color: #1a1a2e;
}

.sp-reason-label {
  width: 150px;
  flex-shrink: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sp-reason-empty {
  margin: 0;
  font-size: 12px;
  color: #b2b2bf;
}

.sp-item-reasons {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 7px;
}

.sp-item-reason {
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(108, 92, 231, 0.1);
  color: #4a3f8f;
  font-size: 11.5px;
}

.sp-item-reason.low {
  background: rgba(224, 30, 90, 0.08);
  color: #c0174c;
}

.sp-empty {
  font-size: 13px;
  color: #636e72;
}

.sp-list {
  list-style: none;
  margin: 0 0 12px;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.sp-item {
  padding: 12px 14px;
  border: 1px solid rgba(26, 26, 46, 0.08);
  border-radius: 10px;
}

.sp-item-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  color: #636e72;
}

.sp-item-stars {
  color: #f6b93b;
  letter-spacing: 1px;
}

/* 1~3점은 개선점이 담긴 응답이라 눈에 띄게 */
.sp-item-stars.low {
  color: #e01e5a;
}

.sp-item-date {
  margin-left: auto;
}

.sp-item-comment {
  margin: 6px 0 0;
  font-size: 13px;
  line-height: 1.6;
  color: #1a1a2e;
  white-space: pre-wrap;
}

.sp-item-comment.muted {
  color: #b2b2bf;
}
</style>
