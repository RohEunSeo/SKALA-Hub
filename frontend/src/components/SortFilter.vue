<script setup>
// 정렬 드롭다운 (최신순/인기순/오래된순) - 하위카테고리 선택 후 부가적으로 쓰는 옵션이라 작은 드롭다운 형태로 제공.
// 링크 모음 탭 + 관리자 로그인일 때만 맨 아래에 "숨김"(관리자가 숨긴 링크 보기) 옵션이 추가로 붙음
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { usePostsStore } from '../stores/posts'
import { useAuthStore } from '../stores/auth'

// modelValue를 넘기면 스토어 대신 그 값으로 동작 (조언 화면처럼 피드와 정렬 상태를 따로 두는 곳)
// options: 보여줄 정렬 값만 골라 쓸 때 (예: 파일 모음은 '저장순'이 의미 없어 빼고 씀). 비우면 전부
const props = defineProps({ modelValue: { type: String, default: null }, options: { type: Array, default: null } })
const emit = defineEmits(['update:modelValue'])
const postsStore = usePostsStore()
const independent = computed(() => props.modelValue !== null)
const sortValue = computed(() => props.modelValue ?? postsStore.sort)
const authStore = useAuthStore()
const isOpen = ref(false)

const ALL_SORTS = [
  { value: 'latest', label: '최신순' },
  { value: 'popular', label: '인기순' },
  { value: 'oldest', label: '오래된순' },
  { value: 'saved', label: '저장순' },
]
const SORTS = computed(() => (props.options ? ALL_SORTS.filter((s) => props.options.includes(s.value)) : ALL_SORTS))

// 일반 사용자에게는 이 옵션 자체가 DOM에 없음(v-if) - 관리자 + 링크 모음 탭일 때만 노출
const showHiddenOption = computed(() => !independent.value && postsStore.hasLink && authStore.effectiveIsAdmin)

const currentLabel = computed(() => {
  if (!independent.value && postsStore.showHiddenLinks) return '숨김'
  return ALL_SORTS.find((opt) => opt.value === sortValue.value)?.label ?? '최신순'
})

function toggleOpen() {
  isOpen.value = !isOpen.value
}

function select(value) {
  isOpen.value = false
  if (independent.value) {
    emit('update:modelValue', value)
    return
  }
  if (postsStore.showHiddenLinks) {
    postsStore.setShowHiddenLinks(false)
  }
  postsStore.setSort(value)
}

function selectHidden() {
  isOpen.value = false
  postsStore.setShowHiddenLinks(true)
}

function closeDropdownOnOutsideClick(event) {
  if (!event.target.closest('.sort-dropdown-wrapper')) {
    isOpen.value = false
  }
}

onMounted(() => document.addEventListener('click', closeDropdownOnOutsideClick))
onUnmounted(() => document.removeEventListener('click', closeDropdownOnOutsideClick))
</script>

<template>
  <div class="sort-dropdown-wrapper">
    <div class="sort-trigger" @click.stop="toggleOpen">
      정렬: <strong>{{ currentLabel }}</strong> <span class="chevron">▾</span>
    </div>
    <div v-if="isOpen" class="sort-menu">
      <div
        v-for="opt in SORTS"
        :key="opt.value"
        class="sort-option"
        :class="{ active: (independent || !postsStore.showHiddenLinks) && sortValue === opt.value }"
        @click="select(opt.value)"
      >
        {{ opt.label }}
      </div>
      <div v-if="showHiddenOption" class="sort-menu-divider"></div>
      <div
        v-if="showHiddenOption"
        class="sort-option"
        :class="{ active: postsStore.showHiddenLinks }"
        @click="selectHidden"
      >
        🔒 숨김
      </div>
    </div>
  </div>
</template>

<style scoped>
.sort-dropdown-wrapper {
  position: relative;
  flex-shrink: 0;
}

.sort-trigger {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 9px 14px;
  border-radius: 10px;
  background: #ffffff;
  border: 1px solid rgba(26, 26, 46, 0.08);
  font-size: 13px;
  color: #636e72;
  cursor: pointer;
  white-space: nowrap;
}

.sort-trigger strong {
  color: #1a1a2e;
}

.chevron {
  font-size: 10px;
  color: #636e72;
}

.sort-menu {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  background: #ffffff;
  border: 1px solid rgba(26, 26, 46, 0.08);
  border-radius: 10px;
  box-shadow: 0 8px 20px rgba(26, 26, 46, 0.12);
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  z-index: 10;
  min-width: 110px;
}

.sort-option {
  padding: 8px 12px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  color: #1a1a2e;
  cursor: pointer;
  white-space: nowrap;
}

.sort-option:hover {
  background: #f1eefc;
}

.sort-option.active {
  background: #f1eefc;
  color: #4a3f8f;
}

.sort-menu-divider {
  height: 1px;
  margin: 4px 2px;
  background: rgba(26, 26, 46, 0.08);
}
</style>
