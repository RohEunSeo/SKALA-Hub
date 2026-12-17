<script setup>
// 앱 최상위 레이아웃
import { RouterView } from 'vue-router'
import Toast from './components/Toast.vue'
import CelebrationOverlay from './components/CelebrationOverlay.vue'
import SitePopup from './components/SitePopup.vue'
import SatisfactionPopup from './components/SatisfactionPopup.vue'
</script>

<template>
  <RouterView />
  <Toast />
  <!-- 수료 축하 화면은 SitePopup보다 먼저 - setup에서 ui.celebrationOpen을 켜야 진입 팝업이 그 뒤로 기다린다 -->
  <CelebrationOverlay />
  <SitePopup />
  <!-- 페이지를 옮겨도 다시 마운트되지 않도록 AppLayout이 아니라 여기에 둔다 (방문일 집계·4초 타이머가 끊기지 않게) -->
  <SatisfactionPopup />
</template>
