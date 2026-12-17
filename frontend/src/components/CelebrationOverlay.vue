<script setup>
// 수료 축하 화면 - config/celebration.js의 기간 동안 들어올 때마다(새로고침 포함) 뜬다.
// "오늘 하루 보지 않음"을 눌러야 그날은 다시 안 뜬다. 닫기/✕/바깥 클릭은 이번만 닫힘.
// 폭죽(색종이)이 쏟아지고 박수 이모지가 올라온다. "박수 보내기"를 누를 때마다 한 번 더 터진다.
// 라이브러리 없이 CSS 애니메이션만 사용 (조각 수십 개라 가볍다).
// 떠 있는 동안 ui.celebrationOpen을 켜 두면 진입 팝업은 닫힐 때까지 기다리고, 공지·만족도 팝업은 이번엔 비켜준다.
import { onMounted, onUnmounted, ref } from 'vue'
import { CELEBRATION } from '../config/celebration'
import skTextLogo from '../assets/sk_text+logo.png'
import skalaWordmark from '../assets/SKALA 로고_black+red (2).png'
import { useUiStore } from '../stores/ui'

const uiStore = useUiStore()

// 로컬 개발 서버 전용 미리보기 - ?popupPreview=celebration (날짜·본 기록과 무관하게 띄움, 운영 빌드에선 null)
const preview = import.meta.env.DEV
  ? new URLSearchParams(window.location.search).get('popupPreview') === 'celebration'
  : false

// "오늘 하루 보지 않음"은 누른 날짜(로컬 YYYY-MM-DD)를 저장 - 날짜가 바뀌면 다시 뜬다
const today = () => new Date().toLocaleDateString('sv-SE')

function shouldShow() {
  if (preview) return true
  const now = Date.now()
  if (now < new Date(CELEBRATION.startsAt).getTime() || now >= new Date(CELEBRATION.endsAt).getTime()) return false
  try {
    return localStorage.getItem(CELEBRATION.storageKey) !== today()
  } catch {
    return true
  }
}

const visible = ref(shouldShow())
// setup 단계에서 바로 켠다 - 진입 팝업(SitePopup)이 먼저 떠 버리지 않게 (App.vue에서 SitePopup보다 위에 둠)
uiStore.celebrationOpen = visible.value

// ── 색종이 / 박수 조각 ─────────────────────────────
const CONFETTI_COLORS = ['#6c5ce7', '#4a3f8f', '#f6b93b', '#e01e5a', '#00b894', '#0984e3', '#fd79a8']
const CLAP_EMOJIS = ['👏', '👏', '👏', '🎉', '🎓', '💜']
// 박수 사이에 섞여 올라오는 로고 스티커 (흰 배경 카드 - 어두운 배경 위에서도 검정 글씨가 보이게)
const LOGOS = [
  { src: skTextLogo, height: 40 },
  { src: skalaWordmark, height: 26 },
]
const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

const confetti = ref([])
const claps = ref([])
let seq = 0
let logoTurn = 0
// 떠오르는 한마디는 매번 다른 데서 시작해 차례대로 (같은 말이 연달아 안 나오게)
let textTurn = Math.floor(Math.random() * CELEBRATION.floatingTexts.length)
// 한마디 색은 차례대로 섞는다 (랜덤이면 같은 색이 연달아 나올 수 있음)
const TEXT_COLORS = ['#6c5ce7', '#e01e5a', '#f39c12', '#00b894', '#0984e3', '#fd79a8', '#4a3f8f']
let styleTurn = 0
const rand = (min, max) => min + Math.random() * (max - min)

function burst(confettiCount, clapCount, logoCount = 0, textCount = 0, sloganCount = 0) {
  if (reduceMotion) return
  const newConfetti = Array.from({ length: confettiCount }, () => ({
    id: ++seq,
    left: rand(0, 100),
    color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
    delay: rand(0, 1.4),
    duration: rand(2.8, 4.4),
    drift: rand(-80, 80),
    spin: rand(360, 1080) * (Math.random() < 0.5 ? -1 : 1),
    width: rand(6, 11),
    height: rand(10, 16),
    round: Math.random() < 0.3,
  }))
  const newClaps = Array.from({ length: clapCount }, () => ({
    id: ++seq,
    emoji: CLAP_EMOJIS[Math.floor(Math.random() * CLAP_EMOJIS.length)],
    left: rand(5, 95),
    delay: rand(0, 1.6),
    duration: rand(2.6, 3.6),
    size: rand(24, 34),
    drift: rand(-40, 40),
  }))
  // 로고는 박수보다 천천히, 살짝 기울어진 채로 떠오른다
  const newLogos = Array.from({ length: logoCount }, () => {
    // 버스트가 바뀌어도 순번을 이어가며 번갈아 (박수 한 번에 1개씩이어도 두 로고가 교대로 나오게)
    const logo = LOGOS[logoTurn++ % LOGOS.length]
    return {
      id: ++seq,
      logo,
      left: rand(8, 82),
      delay: rand(0.3, 1.8),
      duration: rand(3, 4),
      drift: rand(-30, 30),
      tilt: rand(-12, 12),
    }
  })
  // 한마디는 가장 천천히, 기울어진 채로 (읽을 시간이 있게)
  const texts = CELEBRATION.floatingTexts
  const newTexts = Array.from({ length: texts.length ? textCount : 0 }, () => ({
    id: ++seq,
    text: texts[textTurn++ % texts.length],
    color: TEXT_COLORS[styleTurn++ % TEXT_COLORS.length],
    left: rand(5, 70),
    delay: rand(0.2, 2),
    duration: rand(3.8, 4.6),
    drift: rand(-20, 20),
    tilt: rand(-10, 10),
    size: rand(28, 35),
  }))
  // 수료식 슬로건 현수막 - 박수 이모지처럼 아래에서 떠오른다
  const newSlogans = Array.from({ length: CELEBRATION.clapSlogan ? sloganCount : 0 }, () => ({
    id: ++seq,
    slogan: true,
    left: rand(4, 66),
    delay: rand(0, 0.8),
    duration: rand(3.6, 4.4),
    drift: rand(-30, 30),
    tilt: rand(-8, 8),
  }))
  confetti.value = [...confetti.value, ...newConfetti]
  claps.value = [...claps.value, ...newClaps, ...newLogos, ...newTexts, ...newSlogans]
  // 애니메이션이 끝난 조각은 치운다 (박수를 여러 번 눌러도 DOM이 쌓이지 않게)
  const ids = new Set([...newConfetti, ...newClaps, ...newLogos, ...newTexts, ...newSlogans].map((p) => p.id))
  setTimeout(() => {
    confetti.value = confetti.value.filter((p) => !ids.has(p.id))
    claps.value = claps.value.filter((p) => !ids.has(p.id))
  }, 7000)
}

const clapCount = ref(0)
// 박수 한 번에 전부 쏟지 않는다. 가벼운 것(👏🎉💜)은 짧은 텀으로 자주,
// 큰 것(현수막·한마디·로고)은 긴 텀으로 한 종류씩 차례대로 - 연타해도 같은 게 몰리지 않게
const EMOJI_GAP_MS = 120
const BIG_GAP_MS = 380
const BIG_ORDER = ['slogan', 'text', 'logo', 'text']
const LANES = [6, 58, 30, 68, 16, 46] // 화면 왼쪽부터 % - 연달아 나오는 큰 것끼리 멀리
let bigTurn = 0
let lastEmoji = 0
let lastBig = 0

function clap() {
  clapCount.value += 1
  burst(12, 0) // 색종이는 누를 때마다
  const now = Date.now()
  if (now - lastEmoji >= EMOJI_GAP_MS) {
    lastEmoji = now
    const from = claps.value.length
    burst(0, 2)
    claps.value.slice(from).forEach((item) => {
      item.delay = rand(0, 0.15)
    })
  }
  if (now - lastBig >= BIG_GAP_MS) {
    lastBig = now
    const kind = BIG_ORDER[bigTurn % BIG_ORDER.length]
    const lane = LANES[bigTurn % LANES.length]
    bigTurn += 1
    const from = claps.value.length
    if (kind === 'logo') burst(0, 0, 1)
    else if (kind === 'text') burst(0, 0, 0, 1)
    else burst(0, 0, 0, 0, 1)
    claps.value.slice(from).forEach((item) => {
      item.left = lane
      item.delay = 0
    })
  }
}

// 한마디용 글꼴(Google Fonts 개구체) - 축하 화면이 뜰 때만 불러온다. 못 불러오면 기본 글꼴로 보일 뿐
// 박수 슬로건 배너용 Pretendard(수료식 현수막과 비슷한 굵은 산세리프)
function loadFunFont() {
  const fonts = {
    'cb-fun-font': 'https://fonts.googleapis.com/css2?family=Gaegu:wght@700&display=swap',
    'cb-slogan-font': 'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css',
  }
  for (const [id, href] of Object.entries(fonts)) {
    if (document.getElementById(id)) continue
    const link = document.createElement('link')
    link.id = id
    link.rel = 'stylesheet'
    link.href = href
    document.head.appendChild(link)
  }
}

function close() {
  visible.value = false
  uiStore.celebrationOpen = false
}

function dismissToday() {
  if (!preview) {
    try {
      localStorage.setItem(CELEBRATION.storageKey, today())
    } catch {
      // 저장이 막혀 있으면 새로고침 때 다시 뜰 뿐 - 무시
    }
  }
  close()
}

function handleKeydown(event) {
  if (visible.value && event.key === 'Escape') close()
}

onMounted(() => {
  document.addEventListener('keydown', handleKeydown)
  if (visible.value) {
    loadFunFont()
    burst(80, 8, 2, 3)
  }
})
onUnmounted(() => {
  document.removeEventListener('keydown', handleKeydown)
  uiStore.celebrationOpen = false
})
</script>

<template>
  <Teleport to="body">
    <Transition name="cb">
      <div v-if="visible" class="cb-overlay" @click.self="close">
        <!-- 색종이 -->
        <div class="cb-layer" aria-hidden="true">
          <span
            v-for="p in confetti"
            :key="p.id"
            class="cb-confetti"
            :style="{
              left: `${p.left}%`,
              width: `${p.width}px`,
              height: `${p.round ? p.width : p.height}px`,
              background: p.color,
              borderRadius: p.round ? '50%' : '2px',
              animationDelay: `${p.delay}s`,
              animationDuration: `${p.duration}s`,
              '--drift': `${p.drift}px`,
              '--spin': `${p.spin}deg`,
            }"
          ></span>
          <!-- 박수 이모지 (아래에서 위로) -->
          <template v-for="c in claps" :key="c.id">
            <span
              v-if="c.logo"
              class="cb-clap cb-logo"
              :style="{
                left: `${c.left}%`,
                animationDelay: `${c.delay}s`,
                animationDuration: `${c.duration}s`,
                '--drift': `${c.drift}px`,
                '--tilt': `${c.tilt}deg`,
              }"
              ><img :src="c.logo.src" :style="{ height: `${c.logo.height}px` }" alt=""
            /></span>
            <span
              v-else-if="c.slogan"
              class="cb-clap cb-banner"
              :style="{
                left: `${c.left}%`,
                animationDelay: `${c.delay}s`,
                animationDuration: `${c.duration}s`,
                '--drift': `${c.drift}px`,
                '--tilt': `${c.tilt}deg`,
              }"
            >
              <span class="cb-banner-line1">
                <img :src="skalaWordmark" alt="" class="cb-banner-logo" />
                <span>{{ CELEBRATION.clapSlogan.word }}</span>
              </span>
              <span class="cb-banner-line2">{{ CELEBRATION.clapSlogan.tagline }}</span>
            </span>
            <span
              v-else-if="c.text"
              class="cb-clap cb-text"
              :style="{
                left: `${c.left}%`,
                color: c.color,
                fontSize: `${c.size}px`,
                animationDelay: `${c.delay}s`,
                animationDuration: `${c.duration}s`,
                '--drift': `${c.drift}px`,
                '--tilt': `${c.tilt}deg`,
              }"
              >{{ c.text }}</span
            >
            <span
              v-else
              class="cb-clap"
              :style="{
                left: `${c.left}%`,
                fontSize: `${c.size}px`,
                animationDelay: `${c.delay}s`,
                animationDuration: `${c.duration}s`,
                '--drift': `${c.drift}px`,
              }"
              >{{ c.emoji }}</span
            >
          </template>
        </div>

        <div class="cb-card" role="dialog" aria-modal="true" :aria-label="CELEBRATION.title">
          <div v-if="CELEBRATION.emoji" class="cb-emoji">{{ CELEBRATION.emoji }}</div>
          <h2 class="cb-title">{{ CELEBRATION.title }}</h2>
          <p v-for="(line, i) in CELEBRATION.lines" :key="i" class="cb-line">{{ line }}</p>
          <p v-if="CELEBRATION.signature" class="cb-signature">{{ CELEBRATION.signature }}</p>

          <div class="cb-actions">
            <button type="button" class="cb-close-btn" @click="close">{{ CELEBRATION.closeLabel }}</button>
            <button type="button" class="cb-clap-btn" @click="clap">
              {{ CELEBRATION.clapLabel }}<span v-if="clapCount" class="cb-clap-count">× {{ clapCount }}</span>
            </button>
          </div>
          <button type="button" class="cb-dismiss" @click="dismissToday">오늘 하루 보지 않음</button>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.cb-overlay {
  position: fixed;
  inset: 0;
  z-index: 1300;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgba(26, 26, 46, 0.55);
  overflow: hidden;
}

.cb-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.cb-confetti {
  position: absolute;
  top: -20px;
  opacity: 0;
  animation-name: cb-fall;
  animation-timing-function: cubic-bezier(0.25, 0.6, 0.5, 1);
  animation-fill-mode: forwards;
}

@keyframes cb-fall {
  0% {
    opacity: 1;
    transform: translate3d(0, 0, 0) rotate(0deg);
  }
  85% {
    opacity: 1;
  }
  100% {
    opacity: 0;
    transform: translate3d(var(--drift), 105vh, 0) rotate(var(--spin));
  }
}

.cb-clap {
  position: absolute;
  bottom: -60px;
  opacity: 0;
  animation-name: cb-rise;
  animation-timing-function: ease-out;
  animation-fill-mode: forwards;
}

@keyframes cb-rise {
  0% {
    opacity: 0;
    transform: translate3d(0, 0, 0) scale(0.6);
  }
  15% {
    opacity: 1;
    transform: translate3d(0, -12vh, 0) scale(1.1);
  }
  100% {
    opacity: 0;
    transform: translate3d(var(--drift), -75vh, 0) scale(1);
  }
}

.cb-logo {
  padding: 8px 12px;
  border-radius: 12px;
  background: #ffffff;
  box-shadow: 0 6px 18px rgba(26, 26, 46, 0.25);
  line-height: 0;
  rotate: var(--tilt);
}

.cb-logo img {
  display: block;
  width: auto;
}

.cb-text {
  font-family: 'Gaegu', 'Apple SD Gothic Neo', sans-serif;
  font-weight: 700;
  white-space: nowrap;
  rotate: var(--tilt);
  /* 흰 테두리를 그림자로 둘러 어두운 배경에서도 읽히게 */
  text-shadow:
    -2.5px 0 #fff, 2.5px 0 #fff, 0 -2.5px #fff, 0 2.5px #fff,
    -1.8px -1.8px #fff, 1.8px -1.8px #fff, -1.8px 1.8px #fff, 1.8px 1.8px #fff,
    0 4px 12px rgba(26, 26, 46, 0.35);
}

.cb-card {
  position: relative;
  width: 100%;
  max-width: 420px;
  padding: 36px 28px 26px;
  border-radius: 20px;
  background: #ffffff;
  box-shadow: 0 24px 60px rgba(26, 26, 46, 0.3);
  text-align: center;
  animation: cb-pop 0.55s cubic-bezier(0.34, 1.56, 0.64, 1);
}

@keyframes cb-pop {
  0% {
    opacity: 0;
    transform: scale(0.7) translateY(20px);
  }
  100% {
    opacity: 1;
    transform: scale(1) translateY(0);
  }
}

.cb-banner {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 10px 16px 11px;
  border-radius: 12px;
  background: linear-gradient(110deg, #23308f 0%, #5b2a96 40%, #a2236f 72%, #e2412f 100%);
  box-shadow: 0 6px 18px rgba(26, 26, 46, 0.3);
  color: #ffffff;
  white-space: nowrap;
  font-family: 'Pretendard', -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', sans-serif;
  font-size: 17px;
  font-weight: 800;
  line-height: 1.15;
  letter-spacing: -0.02em;
  rotate: var(--tilt);
}

.cb-banner-line1 {
  display: flex;
  align-items: center;
  gap: 5px;
}

/* 현수막처럼 검정 글자만 흰색으로 - invert로 뒤집은 뒤 hue-rotate로 K의 빨강은 되돌린다 */
.cb-banner-logo {
  height: 13px;
  width: auto;
  filter: invert(1) hue-rotate(180deg);
}

.cb-emoji {
  font-size: 40px;
  line-height: 1;
  animation: cb-bounce 1.4s ease-in-out infinite;
}

@keyframes cb-bounce {
  0%,
  100% {
    transform: translateY(0) rotate(-6deg);
  }
  50% {
    transform: translateY(-8px) rotate(6deg);
  }
}

.cb-title {
  margin: 16px 0 14px;
  font-size: 21px;
  font-weight: 800;
  color: #4a3f8f;
}

.cb-line {
  margin: 4px 0 0;
  font-size: 14px;
  line-height: 1.7;
  color: #1a1a2e;
}

.cb-signature {
  margin: 14px 0 0;
  font-size: 12.5px;
  color: #636e72;
}

.cb-actions {
  display: flex;
  gap: 8px;
  margin-top: 24px;
}

.cb-clap-btn,
.cb-close-btn {
  flex: 1;
  padding: 12px 10px;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
}

.cb-clap-btn {
  border: 1px solid rgba(108, 92, 231, 0.4);
  background: #f1eefc;
  color: #4a3f8f;
  transition: transform 0.1s ease;
}

.cb-clap-btn:active {
  transform: scale(0.95);
}

.cb-clap-count {
  margin-left: 6px;
  font-size: 12px;
  font-weight: 600;
  color: #6c5ce7;
}

.cb-close-btn {
  border: none;
  background: #4a3f8f;
  color: #ffffff;
}

.cb-close-btn:hover {
  background: #6c5ce7;
}

.cb-dismiss {
  margin-top: 14px;
  padding: 4px 8px;
  border: none;
  background: none;
  color: #a0a3ad;
  font-size: 12px;
  text-decoration: underline;
  cursor: pointer;
}

.cb-dismiss:hover {
  color: #636e72;
}

.cb-enter-active,
.cb-leave-active {
  transition: opacity 0.25s ease;
}

.cb-enter-from,
.cb-leave-to {
  opacity: 0;
}
</style>
