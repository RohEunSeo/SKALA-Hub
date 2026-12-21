<script setup>
// 게시글 한 건을 카드 형태로 보여주는 컴포넌트 (슬랙 원본 렌더링 + 저장/댓글/딥링크)
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { useBookmarksStore } from '../stores/bookmarks'
import { useToastStore } from '../stores/toast'
import { fetchReplies, updatePostAiTitle } from '../api/posts'
import { addCurriculumPost, updatePostAsAdmin } from '../api/admin'
import { usePostsStore } from '../stores/posts'
import { renderSlackText, highlightInHtml } from '../utils/renderSlackText'
import { formatRelativeTime, formatDateTime } from '../utils/relativeTime'
import { getFileIcon } from '../utils/fileIcon'
import { CATEGORIES, ALL_CATEGORIES, ADVICE_CHANNELS } from '../constants/categories'
import CurriculumPicker from './CurriculumPicker.vue'

const props = defineProps({
  post: { type: Object, required: true },
  // true(기본): 피드 목록 등에서 댓글 영역 클릭 시 게시글 상세 페이지로 이동
  // false: 상세 페이지 자체에서 사용 - 진입하자마자 댓글이 펼쳐진 상태로 보임
  linkToDetail: { type: Boolean, default: true },
  // 검색 중인 키워드가 있으면 본문에서 해당 부분을 하이라이트 표시
  highlightKeyword: { type: String, default: '' },
  // 이 게시글이 이미 SKALA 커리큘럼 탭에 등록되어 있는지 ({ stage, subCategory } | null) - 피드 탭에서
  // 관리자 전용 배치 조회로 내려줌. 다른 화면(상세/마이페이지 등)에서는 안 넘어와도 무방(추가 버튼은 항상 동작)
  curriculumStatus: { type: Object, default: null },
  // 챗봇이 방금 추천한 글인지 - 피드에서 맨 위로 올라오며 보라 테두리로 표시된다
  picked: { type: Boolean, default: false },
})

const router = useRouter()
const authStore = useAuthStore()
const bookmarksStore = useBookmarksStore()
const toastStore = useToastStore()
const postsStore = usePostsStore()

const showComments = ref(!props.linkToDetail)
const repliesLoaded = ref(false)
const repliesLoading = ref(false)
const repliesError = ref('')
const replies = ref([])

const apiBase = import.meta.env.VITE_API_BASE_URL

const channelInfo = computed(() => ADVICE_CHANNELS.find((ch) => ch.id === props.post.sourceChannelId))
// 조언 전용 카테고리는 공지 채널에서 복사한 글에만 선택지로 보여줌
const categoryChoices = computed(() => (props.post.sourceChannelId ? ALL_CATEGORIES : CATEGORIES))
const categoryInfo = computed(() => ALL_CATEGORIES.find((cat) => cat.value === localCategory.value))
const renderedContent = computed(() =>
  highlightInHtml(renderSlackText(props.post.content), props.highlightKeyword),
)
const createdAtLabel = computed(() => formatRelativeTime(props.post.createdAt))
const createdAtAbsolute = computed(() => formatDateTime(props.post.createdAt))
const isBookmarked = computed(() => bookmarksStore.bookmarkedPostIds.includes(props.post.id))

const imageFiles = computed(() => (props.post.files ?? []).filter((file) => file.isImage))
const otherFiles = computed(() => (props.post.files ?? []).filter((file) => !file.isImage))

// AI 제목 수정 - 작성자 본인 또는 관리자만. 이 카드의 다른 관리자 전용 버튼(커리큘럼 추가 등)과 동일하게
// effectiveIsAdmin을 써서, "일반 모드 미리보기" 중엔 관리자도 실제 학생과 똑같이 본인 글만 수정 가능하게
// 보이고, "관리자 모드"로 돌아오면 모든 글을 수정할 수 있음(백엔드 권한 체크는 실제 role 기준이라 이건
// 어디까지나 화면 노출 문제일 뿐, 실제 학생 계정은 애초에 isAdmin이 false라 영향 없음)
const canEditTitle = computed(
  () => authStore.effectiveIsAdmin || (authStore.isAuthenticated && props.post.userSlackId === authStore.user?.sub),
)
const editingTitle = ref(false)
const titleInput = ref('')
const savingTitle = ref(false)
const localAiTitle = ref(props.post.aiTitle)
watch(
  () => props.post.aiTitle,
  (val) => {
    localAiTitle.value = val
  },
)

function startEditTitle() {
  titleInput.value = localAiTitle.value ?? ''
  editingTitle.value = true
}

function cancelEditTitle() {
  editingTitle.value = false
}

async function saveTitle() {
  if (savingTitle.value) return
  const trimmed = titleInput.value.trim()
  if (trimmed.length < 2 || trimmed.length > 60) {
    toastStore.show('제목은 2~60자로 입력해주세요')
    return
  }
  savingTitle.value = true
  try {
    const { data } = await updatePostAiTitle(props.post.id, trimmed)
    localAiTitle.value = data.aiTitle
    editingTitle.value = false
    toastStore.show('제목을 수정했습니다')
  } catch {
    toastStore.show('제목 수정에 실패했습니다. 잠시 후 다시 시도해주세요.')
  } finally {
    savingTitle.value = false
  }
}

// 카테고리/태그 인라인 수정 - 관리자 전용 (카테고리 분류는 CLAUDE.md상 관리자 기능이라 작성자 본인 예외 없음)
const canEditCategory = computed(() => authStore.effectiveIsAdmin)
const localCategory = ref(props.post.category)
const localTags = ref([...(props.post.tags ?? [])])
watch(
  () => props.post.category,
  (val) => {
    localCategory.value = val
  },
)
watch(
  () => props.post.tags,
  (val) => {
    localTags.value = [...(val ?? [])]
  },
)

const editingCategory = ref(false)
const categoryDraft = ref('')
const tagsDraft = ref([])
const tagInputText = ref('')
const savingCategory = ref(false)

// AdminView.vue의 카테고리별 태그 옵션 로직과 동일 (categories.js가 원본)
function categoryTagOptions(categoryValue) {
  const cat = CATEGORIES.find((c) => c.value === categoryValue)
  return [...(cat?.tags ?? []), ...(cat?.adminOnlyTags ?? [])]
}

function startEditCategory() {
  categoryDraft.value = localCategory.value || ''
  tagsDraft.value = [...localTags.value]
  tagInputText.value = ''
  editingCategory.value = true
}

function cancelEditCategory() {
  editingCategory.value = false
}

function onCategoryDraftChange() {
  // 카테고리를 바꾸면 태그는 새 카테고리 기준으로 초기화
  tagsDraft.value = []
}

function addCustomTag() {
  const value = tagInputText.value.trim()
  if (!value) return
  if (!tagsDraft.value.includes(value)) {
    tagsDraft.value.push(value)
  }
  tagInputText.value = ''
}

function removeTag(tagValue) {
  tagsDraft.value = tagsDraft.value.filter((tag) => tag !== tagValue)
}

async function saveCategory() {
  if (savingCategory.value) return
  savingCategory.value = true
  try {
    const { data } = await updatePostAsAdmin(props.post.id, {
      category: categoryDraft.value || null,
      tags: tagsDraft.value,
    })
    localCategory.value = data.category
    localTags.value = data.tags ?? []
    editingCategory.value = false
    toastStore.show('카테고리를 수정했습니다')
    postsStore.refreshCategoryCounts()
  } catch {
    toastStore.show('카테고리 수정에 실패했습니다. 잠시 후 다시 시도해주세요.')
  } finally {
    savingCategory.value = false
  }
}

// /api/files/proxy는 인증이 필요한데 <img src>는 브라우저가 직접 요청해서 Authorization 헤더를
// 못 붙이므로, 쿼리 파라미터로 토큰을 실어 보낸다 (JwtAuthFilter가 헤더 없으면 이 파라미터를 봐줌)
function proxySrc(path) {
  const separator = path.includes('?') ? '&' : '?'
  return authStore.token ? `${apiBase}${path}${separator}token=${authStore.token}` : `${apiBase}${path}`
}

const lightboxIndex = ref(null)
const lightboxSrc = computed(() =>
  lightboxIndex.value === null ? null : proxySrc(imageFiles.value[lightboxIndex.value].proxyUrl),
)

function openImage(index) {
  lightboxIndex.value = index
}

function closeLightbox() {
  lightboxIndex.value = null
}

function showPrevImage() {
  lightboxIndex.value = (lightboxIndex.value - 1 + imageFiles.value.length) % imageFiles.value.length
}

function showNextImage() {
  lightboxIndex.value = (lightboxIndex.value + 1) % imageFiles.value.length
}

function handleLightboxKeydown(e) {
  if (lightboxIndex.value === null) return
  if (e.key === 'Escape') closeLightbox()
  else if (e.key === 'ArrowLeft') showPrevImage()
  else if (e.key === 'ArrowRight') showNextImage()
}

onMounted(() => {
  window.addEventListener('keydown', handleLightboxKeydown)
})
onUnmounted(() => {
  window.removeEventListener('keydown', handleLightboxKeydown)
})

async function loadReplies() {
  if (repliesLoaded.value || repliesLoading.value) return
  repliesLoading.value = true
  repliesError.value = ''
  try {
    const { data } = await fetchReplies(props.post.id)
    replies.value = data ?? []
    repliesLoaded.value = true
  } catch {
    repliesError.value = '댓글을 불러오지 못했습니다.'
  } finally {
    repliesLoading.value = false
  }
}

function handleCommentsClick() {
  if (props.linkToDetail) {
    router.push({ name: 'post-detail', params: { id: props.post.id } })
    return
  }
  showComments.value = !showComments.value
  if (showComments.value) {
    loadReplies()
  }
}

// 카드 아무 곳이나 눌러도 상세로 이동 - 상세 페이지 자신을 렌더링할 때(linkToDetail=false)는 무시
function goToDetail() {
  if (!props.linkToDetail) return
  router.push({ name: 'post-detail', params: { id: props.post.id } })
}

onMounted(() => {
  if (!props.linkToDetail) {
    loadReplies()
  }
})

async function toggleBookmark() {
  if (!authStore.isAuthenticated) return
  const wasBookmarked = isBookmarked.value
  try {
    await bookmarksStore.toggle(props.post.id)
    if (!wasBookmarked) {
      toastStore.show('저장되었습니다', {
        actionLabel: '저장한 글 보기',
        onAction: () =>
          router.push({ name: 'mypage', query: { tab: 'saved', highlight: props.post.id } }),
      })
    }
  } catch {
    toastStore.show('저장에 실패했습니다. 잠시 후 다시 시도해주세요.')
  }
}

function openInSlack() {
  if (props.post.slackPermalink) {
    window.open(props.post.slackPermalink, '_blank', 'noopener,noreferrer')
  }
}

// SKALA 커리큘럼 탭 퀵애드 - 관리자가 피드를 보다가 바로 카테고리를 골라 등록할 수 있게 함
const curriculumPopoverOpen = ref(false)
const localCurriculumStatus = ref(props.curriculumStatus)
watch(
  () => props.curriculumStatus,
  (val) => {
    localCurriculumStatus.value = val
  },
)

async function saveCurriculum({ stage, subCategory }) {
  try {
    await addCurriculumPost({ postId: props.post.id, stage, subCategory })
    localCurriculumStatus.value = { stage, subCategory }
    curriculumPopoverOpen.value = false
    toastStore.show('커리큘럼에 추가했습니다')
  } catch {
    toastStore.show('추가에 실패했습니다. 잠시 후 다시 시도해주세요.')
  }
}
</script>

<template>
  <article
    class="post-card"
    :class="{ pinned: post.isPinned, clickable: linkToDetail, picked }"
    @click="goToDetail"
  >
    <div v-if="post.isPinned" class="pinned-badge">📌 고정</div>

    <div class="post-header">
      <div class="author">
        <img v-if="post.userAvatarUrl" class="avatar avatar-img" :src="post.userAvatarUrl" :alt="post.userName" />
        <div v-else class="avatar">{{ post.userName?.charAt(0) }}</div>
        <span class="author-name">{{ post.userName }}</span>
        <span v-if="post.isInstructor" class="instructor-badge">· 전임교수</span>
      </div>
      <div class="header-right">
        <span class="post-time">
          {{ createdAtAbsolute }} · {{ createdAtLabel }}
          <span v-if="post.isEdited" class="edited-badge">(편집됨)</span>
        </span>
        <span class="header-stats">
          <span v-if="post.postNumber">📝 {{ post.postNumber }}번째</span>
          <span>👍 {{ post.reactionCount ?? 0 }}</span>
          <span class="comment-link" @click="handleCommentsClick">💬 {{ post.replyCount ?? 0 }}</span>
          <span>🔖 {{ post.bookmarkCount ?? 0 }}</span>
        </span>
      </div>
    </div>

    <div class="badges" @click.stop>
      <template v-if="!editingCategory">
        <span v-if="categoryInfo" class="badge category-badge">{{ categoryInfo.icon }} {{ categoryInfo.shortLabel }}</span>
        <span v-if="channelInfo" class="badge tag-badge">{{ channelInfo.icon }} {{ channelInfo.label }}</span>
        <span v-for="postTag in localTags" :key="postTag" class="badge tag-badge">🏷️ {{ postTag }}</span>
        <span v-if="canEditCategory" class="ai-title-edit-icon" title="카테고리 수정" @click="startEditCategory">✏️</span>
      </template>
      <div v-else class="category-edit">
        <div class="control-row">
          <select v-model="categoryDraft" class="category-select" @change="onCategoryDraftChange">
            <option value="">미분류</option>
            <option v-for="cat in categoryChoices" :key="cat.value" :value="cat.value">{{ cat.label }}</option>
          </select>
          <span class="ai-title-btn" :class="{ disabled: savingCategory }" @click="saveCategory">저장</span>
          <span class="ai-title-btn" @click="cancelEditCategory">취소</span>
        </div>
        <div class="control-row tag-row">
          <div v-if="categoryTagOptions(categoryDraft).length" class="tag-checkboxes">
            <label v-for="tagOption in categoryTagOptions(categoryDraft)" :key="tagOption.value">
              <input type="checkbox" :value="tagOption.value" v-model="tagsDraft" />
              {{ tagOption.label }}
            </label>
          </div>
          <span v-for="tagValue in tagsDraft" :key="tagValue" class="tag-chip">
            {{ tagValue }}
            <span class="tag-chip-remove" @click="removeTag(tagValue)">×</span>
          </span>
          <input
            v-model="tagInputText"
            class="tag-input"
            type="text"
            placeholder="태그 추가 후 Enter"
            @keyup.enter="addCustomTag"
          />
          <button class="tag-add-btn" type="button" @click="addCustomTag">+ 추가</button>
        </div>
      </div>
    </div>

    <!-- aiTitle이 null이면 아직 생성 전(대기 중 표시), 빈 문자열이면 "만들 재료가 없어 스킵됨"이라
         아무것도 안 보여줌(영원히 "생성 중"으로 남는 걸 방지) -->
    <div v-if="editingTitle" class="ai-title ai-title-edit" @click.stop>
      <input
        v-model="titleInput"
        class="ai-title-input"
        type="text"
        maxlength="60"
        placeholder="한 줄 제목"
        @keyup.enter="saveTitle"
        @keyup.esc="cancelEditTitle"
      />
      <span class="ai-title-btn" :class="{ disabled: savingTitle }" @click="saveTitle">저장</span>
      <span class="ai-title-btn" @click="cancelEditTitle">취소</span>
    </div>
    <div v-else-if="localAiTitle" class="ai-title">
      <span class="ai-title-mark">✨ {{ localAiTitle }}</span>
      <span v-if="canEditTitle" class="ai-title-edit-icon" title="제목 수정" @click.stop="startEditTitle">✏️</span>
    </div>
    <div v-else-if="localAiTitle === null" class="ai-title ai-title-pending">
      ✨ 제목 생성 중...
      <span v-if="canEditTitle" class="ai-title-edit-icon" title="제목 수정" @click.stop="startEditTitle">✏️</span>
    </div>

    <!-- eslint-disable-next-line vue/no-v-html -->
    <div class="post-content" v-html="renderedContent"></div>

    <div v-if="imageFiles.length" class="image-files" :class="{ 'single-image': imageFiles.length === 1 }">
      <img
        v-for="(file, index) in imageFiles"
        :key="file.proxyUrl"
        :src="proxySrc(file.proxyUrl)"
        :alt="file.name"
        title="클릭하면 크게 볼 수 있습니다"
        @click.stop="openImage(index)"
      />
    </div>

    <div v-if="otherFiles.length" class="attached-files">
      <div v-for="file in otherFiles" :key="file.name" class="file-row">
        {{ getFileIcon(file.filetype) }}
        <a v-if="file.proxyUrl" class="file-download" :href="proxySrc(file.proxyUrl)" download @click.stop>{{ file.name }}</a>
        <template v-else>{{ file.name }}</template>
      </div>
      <div v-if="otherFiles.some((file) => !file.proxyUrl)" class="file-notice">* 이 파일은 용량 등의 이유로 사이트에서 내려받을 수 없습니다.</div>
    </div>

    <Teleport to="body">
      <div v-if="lightboxSrc" class="lightbox-overlay" @click="closeLightbox">
        <button
          v-if="imageFiles.length > 1"
          class="lightbox-nav lightbox-prev"
          title="이전 이미지"
          @click.stop="showPrevImage"
        >
          ‹
        </button>
        <img :src="lightboxSrc" class="lightbox-image" alt="" @click.stop />
        <button
          v-if="imageFiles.length > 1"
          class="lightbox-nav lightbox-next"
          title="다음 이미지"
          @click.stop="showNextImage"
        >
          ›
        </button>
        <div v-if="imageFiles.length > 1" class="lightbox-counter">
          {{ lightboxIndex + 1 }} / {{ imageFiles.length }}
        </div>
        <button class="lightbox-close" title="닫기" @click.stop="closeLightbox">✕</button>
      </div>
    </Teleport>

    <div v-if="post.attachments?.length" class="link-previews">
      <a
        v-for="(attachment, index) in post.attachments"
        :key="index"
        class="link-preview"
        :href="attachment.titleLink || attachment.fromUrl"
        target="_blank"
        rel="noopener noreferrer"
        @click.stop
      >
        <img v-if="attachment.imageUrl" :src="attachment.imageUrl" class="link-thumb" alt="" />
        <div class="link-body">
          <div class="link-title">🔗 {{ attachment.title || attachment.fromUrl }}</div>
          <div v-if="attachment.text" class="link-text">{{ attachment.text }}</div>
        </div>
      </a>
    </div>

    <div class="stats">
      <span>👍 {{ post.reactionCount ?? 0 }}</span>
      <span class="comment-link" @click="handleCommentsClick"> 💬 댓글 {{ post.replyCount ?? 0 }}개 </span>
      <span>🔖 저장 {{ post.bookmarkCount ?? 0 }}개</span>
    </div>

    <div v-if="showComments" class="comments">
      <div v-if="repliesLoading" class="comment-loading">불러오는 중...</div>
      <div v-else-if="repliesError" class="comment-empty">{{ repliesError }}</div>
      <div v-for="reply in replies" :key="reply.id" class="comment-row">
        <img v-if="reply.userAvatarUrl" class="comment-avatar avatar-img" :src="reply.userAvatarUrl" :alt="reply.userName" />
        <div v-else class="comment-avatar">{{ reply.userName?.charAt(0) }}</div>
        <div class="comment-body">
          <div class="comment-header">
            <span class="comment-author">{{ reply.userName }}</span>
            <span class="comment-time">{{ formatRelativeTime(reply.createdAt) }}</span>
          </div>
          <!-- eslint-disable-next-line vue/no-v-html -->
          <div class="comment-content" v-html="renderSlackText(reply.content)"></div>
        </div>
      </div>
      <div v-if="!repliesLoading && repliesLoaded && replies.length === 0" class="comment-empty">
        아직 댓글이 없습니다.
      </div>
    </div>

    <div class="actions">
      <span
        class="action save-action"
        :class="{ disabled: !authStore.isAuthenticated, active: isBookmarked }"
        :title="!authStore.isAuthenticated ? '로그인 후 이용할 수 있어요' : ''"
        @click.stop="toggleBookmark"
      >
        {{ isBookmarked ? '✅ 저장됨' : '🔖 저장하기' }}
      </span>
      <span class="action" @click.stop="openInSlack">💬 슬랙에서 보기</span>
      <span
        v-if="authStore.effectiveIsAdmin"
        class="action curriculum-action"
        :class="{ active: !!localCurriculumStatus }"
        @click.stop="curriculumPopoverOpen = !curriculumPopoverOpen"
      >
        {{ localCurriculumStatus ? '📚 커리큘럼 등록됨' : '📚 커리큘럼에 추가' }}
      </span>
    </div>

    <div v-if="curriculumPopoverOpen" class="curriculum-popover" @click.stop>
      <CurriculumPicker
        :initial-stage="localCurriculumStatus?.stage"
        :initial-sub-category="localCurriculumStatus?.subCategory"
        confirm-label="추가"
        @confirm="saveCurriculum"
        @cancel="curriculumPopoverOpen = false"
      />
    </div>
  </article>
</template>

<style scoped>
.post-card {
  background: #ffffff;
  border-radius: 16px;
  padding: 24px 28px;
  box-shadow: 0 2px 12px rgba(26, 26, 46, 0.06);
  position: relative;
  max-width: 100%;
  overflow-wrap: break-word;
}

@media (max-width: 480px) {
  .post-card {
    padding: 18px 16px;
  }
}

.post-card.pinned {
  border: 1px solid rgba(108, 92, 231, 0.25);
}

/* 챗봇이 추천한 글 - 처음 떠오를 때의 부드러운 보라 번짐을 계속 유지한다.
   얇은 테두리로 바뀌지 않고, 같은 번짐이 천천히 숨만 쉰다. */
.post-card.picked {
  animation:
    picked-in 0.9s ease-out both,
    picked-glow 2.8s ease-in-out 0.9s infinite;
}

/* 등장: 번짐이 없는 상태에서 기본 번짐까지 올라온다 */
@keyframes picked-in {
  from {
    box-shadow: 0 2px 12px rgba(26, 26, 46, 0.06), 0 0 0 0 rgba(108, 92, 231, 0);
  }
  to {
    box-shadow: 0 2px 12px rgba(26, 26, 46, 0.06), 0 0 16px 1px rgba(108, 92, 231, 0.3);
  }
}

/* 유지: 번짐의 크기와 진하기만 오간다. 주기를 길게(2.8s) 잡아서
   추천 글이 여러 장 동시에 떠도 깜빡임이 겹쳐 거슬리지 않는다. */
@keyframes picked-glow {
  0%, 100% {
    box-shadow: 0 2px 12px rgba(26, 26, 46, 0.06), 0 0 16px 1px rgba(108, 92, 231, 0.3);
  }
  50% {
    box-shadow: 0 2px 12px rgba(26, 26, 46, 0.06), 0 0 26px 4px rgba(108, 92, 231, 0.48);
  }
}

@media (prefers-reduced-motion: reduce) {
  .post-card.picked {
    animation: none;
    box-shadow: 0 2px 12px rgba(26, 26, 46, 0.06), 0 0 20px 2px rgba(108, 92, 231, 0.38);
  }
}

.post-card.clickable {
  cursor: pointer;
}

.post-card.clickable:hover {
  background: rgba(108, 92, 231, 0.05);
}

.pinned-badge {
  position: absolute;
  top: -10px;
  left: 24px;
  background: #4a3f8f;
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  padding: 4px 10px;
  border-radius: 6px;
}

.post-header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.author {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex-wrap: wrap;
}

.header-right {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-shrink: 0;
}

.header-stats {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12.5px;
  color: #636e72;
  flex-shrink: 0;
}

.avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: #efecfb;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  color: #4a3f8f;
  font-size: 13px;
}

.avatar-img {
  object-fit: cover;
  background: #f4f4f4;
}

.author-name {
  font-weight: 700;
  font-size: 14px;
  color: #1a1a2e;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.instructor-badge {
  font-size: 12px;
  color: #636e72;
}

.post-time {
  font-size: 12px;
  color: #636e72;
  white-space: nowrap;
  flex-shrink: 0;
}

.edited-badge {
  color: #a0a4b8;
}

.badges {
  margin-top: 12px;
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.badge {
  font-size: 12px;
  font-weight: 600;
  padding: 4px 10px;
  border-radius: 8px;
}

.category-badge {
  background: #f1eefc;
  color: #4a3f8f;
}

.tag-badge {
  background: #f4f4f4;
  color: #636e72;
}

.category-edit {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.control-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.category-select {
  padding: 7px 10px;
  border-radius: 8px;
  border: 1px solid rgba(26, 26, 46, 0.1);
  font-size: 12.5px;
  font-family: inherit;
  background: #ffffff;
  color: #1a1a2e;
}

.tag-checkboxes {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  font-size: 12.5px;
  color: #636e72;
}

.tag-checkboxes label {
  display: flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  font-size: 12.5px;
  color: #636e72;
}

.tag-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 8px;
  border-radius: 999px;
  background: #f1eefc;
  color: #4a3f8f;
  font-size: 12px;
  font-weight: 600;
}

.tag-chip-remove {
  cursor: pointer;
  color: #8890a3;
  font-weight: 700;
}

.tag-chip-remove:hover {
  color: #e0607d;
}

.tag-input {
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid rgba(26, 26, 46, 0.1);
  font-size: 12.5px;
  font-family: inherit;
  width: 140px;
}

.tag-add-btn {
  padding: 6px 12px;
  border-radius: 8px;
  border: none;
  background: #f1eefc;
  color: #4a3f8f;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.tag-add-btn:hover {
  background: #e3ddf7;
}

.ai-title {
  margin-top: 12px;
  line-height: 1.5;
}

.ai-title-mark {
  font-size: 15px;
  font-weight: 700;
  color: #4a3f8f;
  background: #ece6fb;
  padding: 2px 8px;
  border-radius: 4px;
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
}

.ai-title-pending {
  font-weight: 600;
  color: #a0a4b8;
}

.ai-title-edit-icon {
  margin-left: 6px;
  font-size: 13px;
  cursor: pointer;
  opacity: 0.6;
}

.ai-title-edit-icon:hover {
  opacity: 1;
}

.ai-title-edit {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.ai-title-input {
  flex: 1;
  min-width: 160px;
  font-size: 14px;
  font-weight: 600;
  color: #1a1a2e;
  padding: 6px 10px;
  border: 1px solid rgba(74, 63, 143, 0.3);
  border-radius: 6px;
  font-family: inherit;
}

.ai-title-btn {
  font-size: 12.5px;
  font-weight: 700;
  color: #4a3f8f;
  cursor: pointer;
  white-space: nowrap;
}

.ai-title-btn.disabled {
  color: #b2b2b2;
  cursor: not-allowed;
}

.post-content {
  margin-top: 14px;
  font-size: 15px;
  color: #1a1a2e;
  line-height: 1.6;
  word-break: break-word;
  white-space: pre-wrap;
  tab-size: 2;
}

.post-content :deep(.slack-inline-code) {
  background: #f7e0d9;
  color: #e01e5a;
  font-family: ui-monospace, monospace;
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 0.9em;
}

.post-content :deep(.slack-codeblock) {
  background: #f8f8f8;
  border: 1px solid rgba(26, 26, 46, 0.08);
  border-radius: 8px;
  padding: 12px 14px;
  overflow-x: auto;
  font-family: ui-monospace, monospace;
  font-size: 13px;
  margin: 8px 0;
  white-space: pre-wrap;
}

.post-content :deep(.slack-quote) {
  border-left: 3px solid rgba(26, 26, 46, 0.15);
  padding-left: 12px;
  margin: 8px 0;
}

.post-content :deep(.slack-link) {
  color: #1264a3;
  text-decoration: none;
}

.post-content :deep(.slack-link:hover) {
  text-decoration: underline;
}

.post-content :deep(.slack-link-line) {
  display: inline-flex;
  background: rgba(18, 100, 163, 0.06);
  border-radius: 6px;
  padding: 4px 10px;
  margin: 4px 0;
}

.post-content :deep(.slack-mention) {
  color: #1264a3;
  background: #e8f5fa;
  padding: 1px 5px;
  border-radius: 4px;
  font-weight: 600;
}

.post-content :deep(.slack-highlight) {
  background: #fff3a3;
  color: #1a1a2e;
  border-radius: 3px;
  padding: 0 2px;
}

/* 사진 1장이면 크게, 여러 장이면 원본 비율 유지한 채 작은 썸네일로 줄맞춰 나열 (잘라내지 않음) */
.image-files {
  margin-top: 14px;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.image-files img {
  max-width: 220px;
  max-height: 180px;
  border-radius: 10px;
  display: block;
  object-fit: contain;
  cursor: zoom-in;
}

.image-files.single-image img {
  max-width: 100%;
  max-height: 420px;
}

@media (max-width: 480px) {
  .image-files img {
    max-width: 150px;
    max-height: 130px;
  }

  .image-files.single-image img {
    max-width: 100%;
    max-height: 320px;
  }
}

.lightbox-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.85);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  z-index: 1000;
  cursor: zoom-out;
}

.lightbox-image {
  max-width: 100%;
  max-height: 100%;
  border-radius: 8px;
  cursor: default;
}

.lightbox-nav {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
  border: none;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  font-size: 28px;
  line-height: 1;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}

.lightbox-nav:hover {
  background: rgba(255, 255, 255, 0.25);
}

.lightbox-prev {
  left: 16px;
}

.lightbox-next {
  right: 16px;
}

.lightbox-counter {
  position: absolute;
  bottom: 20px;
  left: 50%;
  transform: translateX(-50%);
  color: #fff;
  font-size: 14px;
  background: rgba(0, 0, 0, 0.4);
  padding: 4px 12px;
  border-radius: 12px;
}

.lightbox-close {
  position: absolute;
  top: 16px;
  right: 16px;
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
  border: none;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  font-size: 16px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}

.lightbox-close:hover {
  background: rgba(255, 255, 255, 0.25);
}

.file-download {
  color: #1264a3;
}

.attached-files {
  margin-top: 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.file-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  background: #fafafa;
  border-radius: 10px;
  font-size: 13px;
  color: #1a1a2e;
}

.file-notice {
  font-size: 12px;
  color: #636e72;
}

.link-previews {
  margin-top: 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.link-preview {
  display: flex;
  gap: 10px;
  padding: 10px 14px;
  background: #fafafa;
  border-radius: 10px;
  text-decoration: none;
}

.link-thumb {
  width: 48px;
  height: 48px;
  object-fit: cover;
  border-radius: 6px;
  flex-shrink: 0;
}

.link-title {
  font-size: 13px;
  color: #4a3f8f;
  font-weight: 600;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.link-text {
  margin-top: 2px;
  font-size: 12px;
  color: #636e72;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.stats {
  margin-top: 16px;
  display: flex;
  align-items: center;
  gap: 18px;
  font-size: 14px;
  color: #636e72;
}

.comment-link {
  cursor: pointer;
  color: #1264a3;
  font-weight: 600;
}

.comment-link:hover {
  text-decoration: underline;
}

.comments {
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px solid rgba(26, 26, 46, 0.06);
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.comment-loading,
.comment-empty {
  font-size: 13px;
  color: #636e72;
}

.comment-row {
  display: flex;
  gap: 10px;
}

.comment-avatar {
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: #efecfb;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  color: #4a3f8f;
  font-size: 12px;
}

.comment-body {
  flex: 1;
  min-width: 0;
}

.comment-header {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.comment-author {
  color: #1a1a2e;
  font-weight: 700;
  font-size: 13px;
}

.comment-time {
  color: #636e72;
  font-size: 11.5px;
}

.comment-content {
  margin-top: 3px;
  font-size: 13.5px;
  color: #1a1a2e;
  line-height: 1.5;
  word-break: break-word;
  white-space: pre-wrap;
  tab-size: 2;
}

.comment-content :deep(.slack-inline-code) {
  background: #f7e0d9;
  color: #e01e5a;
  font-family: ui-monospace, monospace;
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 0.9em;
}

.comment-content :deep(.slack-link) {
  color: #1264a3;
  text-decoration: none;
}

.comment-content :deep(.slack-link-line) {
  display: inline-flex;
  background: rgba(18, 100, 163, 0.06);
  border-radius: 6px;
  padding: 3px 8px;
  margin: 3px 0;
}

.comment-content :deep(.slack-mention) {
  color: #1264a3;
  background: #e8f5fa;
  padding: 1px 5px;
  border-radius: 4px;
  font-weight: 600;
}

.actions {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid rgba(26, 26, 46, 0.06);
  display: flex;
  gap: 20px;
}

.action {
  font-size: 13px;
  font-weight: 600;
  color: #636e72;
  cursor: pointer;
}

.save-action {
  color: #4a3f8f;
}

.save-action.active {
  color: #6c5ce7;
}

.save-action.disabled {
  color: #b2b2b2;
  cursor: not-allowed;
}

.curriculum-action.active {
  color: #4a3f8f;
}

.curriculum-popover {
  position: absolute;
  bottom: 54px;
  right: 20px;
  z-index: 5;
}

@media (max-width: 480px) {
  .curriculum-popover {
    right: 16px;
  }
}
</style>
