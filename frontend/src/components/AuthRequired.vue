<script setup>
// 로그인이 필요한 화면에서 실제 콘텐츠 대신 보여주는 안내 - 별도 로그인 페이지 없이 슬랙 OAuth로 바로 연결
import { useRoute } from 'vue-router'
import { getSlackLoginUrl } from '../api/auth'
import { rememberAfterLogin } from '../utils/afterLogin'
import { slackLoginChip } from '../config/googleLinkCampaign'
import { useGoogleLogin } from '../composables/useGoogleLogin'
import SlackLogo from './icons/SlackLogo.vue'
import GoogleLogo from './icons/GoogleLogo.vue'
import ConfirmDialog from './ConfirmDialog.vue'

defineProps({
  message: { type: String, default: 'SKALA 판교 캠퍼스 교육생 인증이 필요합니다' },
})

const route = useRoute()
const slackChip = slackLoginChip()
// 수료 후 슬랙 로그인이 막힌 교육생용 대체 로그인 - 연동 전엔 작은 링크, 연동 확인된 브라우저·비활성화 후엔 큰 버튼
const google = useGoogleLogin()
const { loading: googleLoading, notLinkedOpen, prominent: googleProminent } = google

function handleLogin() {
  // 슬랙 로그인은 홈으로 돌아오므로, 지금 보던 화면을 기억해 뒀다가 로그인 직후 다시 보내준다
  rememberAfterLogin(route.fullPath)
  window.location.href = getSlackLoginUrl()
}
</script>

<template>
  <div class="auth-required">
    <div class="auth-icon">🔒</div>
    <div class="auth-message">{{ message }}</div>
    <div class="auth-sub">SKALA 교육생 계정으로 로그인해 주세요.</div>

    <div class="auth-options">
      <!-- 지금 기본 로그인. 비활성화 일정을 버튼에 바로 붙여서, 구글 연동이 왜 필요한지 버튼만 봐도 알게 -->
      <button class="auth-btn auth-btn-slack" @click="handleLogin">
        <SlackLogo :size="18" />
        <span>Slack으로 로그인</span>
        <span class="auth-chip">{{ slackChip }}</span>
      </button>
      <p class="auth-hint">워크스페이스 입력 화면이 뜨면 <strong>theskala</strong>를 입력해 주세요</p>

      <template v-if="googleProminent">
        <div class="auth-divider"><span>또는</span></div>
        <button class="auth-btn auth-btn-google" :disabled="googleLoading" @click="google.login">
          <GoogleLogo :size="18" />
          <span>Google로 로그인</span>
        </button>
        <p class="auth-hint">마이페이지에서 구글 계정을 <strong>연동한 분만</strong> 이용할 수 있어요</p>
      </template>
      <!-- 연동 여부를 모르는 기본 상태 - 슬랙 대신 누르지 않도록 작게 (숨기면 다른 기기에서 연동한 사람이 못 찾음) -->
      <p v-else class="auth-google-link">
        구글 계정을 연동해 두셨나요?
        <button type="button" :disabled="googleLoading" @click="google.login">
          <GoogleLogo :size="13" />
          Google로 로그인
        </button>
      </p>
    </div>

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
  </div>
</template>

<style scoped>
.auth-required {
  background: #ffffff;
  border-radius: 16px;
  padding: 56px 32px;
  box-shadow: 0 2px 12px rgba(26, 26, 46, 0.05);
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}

.auth-icon {
  font-size: 32px;
  margin-bottom: 14px;
}

.auth-message {
  font-size: 16px;
  font-weight: 700;
  color: #1a1a2e;
}

.auth-sub {
  margin-top: 8px;
  font-size: 13.5px;
  color: #636e72;
  line-height: 1.5;
}

.auth-options {
  width: 100%;
  max-width: 340px;
  margin-top: 26px;
  display: flex;
  flex-direction: column;
}

.auth-btn {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 13px 16px;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
}

.auth-btn-slack {
  background: #4a3f8f;
  color: #ffffff;
  border: none;
  box-shadow: 0 8px 20px rgba(74, 63, 143, 0.24);
}

.auth-btn-slack:hover {
  background: #6c5ce7;
}

.auth-chip {
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.18);
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
}

.auth-btn-google {
  background: #ffffff;
  color: #1a1a2e;
  border: 1px solid rgba(26, 26, 46, 0.16);
}

.auth-btn-google:hover {
  background: #f4f4f4;
}

.auth-btn-google:disabled {
  opacity: 0.6;
  cursor: default;
}

.auth-hint {
  margin: 8px 0 0;
  font-size: 12px;
  color: #636e72;
}

.auth-hint strong {
  color: #4a3f8f;
}

.auth-google-link {
  margin: 22px 0 0;
  font-size: 12.5px;
  color: #636e72;
}

.auth-google-link button {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: 4px;
  padding: 0;
  background: none;
  border: none;
  color: #4a3f8f;
  font-size: 12.5px;
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}

/* "또는" 가운데 정렬 구분선 */
.auth-divider {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 20px 0 16px;
  font-size: 12px;
  color: #b2b2bf;
}

.auth-divider::before,
.auth-divider::after {
  content: '';
  flex: 1;
  height: 1px;
  background: rgba(26, 26, 46, 0.1);
}
</style>
