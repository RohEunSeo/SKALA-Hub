// AI 챗봇 패널 상태 - 열림 여부, 대화 메시지, 진행 중 상태, 오늘 남은 횟수
import { defineStore } from 'pinia'
import { ref, computed, watch } from 'vue'
import { fetchAccess, fetchGreeting, sendFeedback, streamChat } from '../api/chat'
import { usePostsStore } from './posts'
import { useFoldersStore, FOLDER_COLORS } from './folders'
import { useBookmarksStore } from './bookmarks'
import { useCommunityStore } from './community'
import { useUiStore } from './ui'

const HISTORY_KEY = 'skala-chat-history'
const HISTORY_MAX = 20 // 이전 대화 보관 개수 (목업: 브라우저 localStorage, 서버 연동 시 서버 저장으로 교체)

const DEFAULT_W = 440 // 처음 열릴 때 폭
const MIN_W = 440 // 패널 최소 폭 (창이 아무리 작아져도 이보다 좁아지지 않음)
const MAX_W = 640 // 패널 최대 폭
const SIDEBAR_W = 260 // Sidebar.vue 고정 폭과 맞춰둔 값 - 접혀 있으면 0으로 침
// 이 밑으로 본문이 좁아지면 챗봇 자체를 숨긴다 (narrow). 400도 여전히 일찍 숨었음(패널을 최대
// 폭까지 드래그만 해도 1300px 노트북에서 숨어버림) - 폴더/카테고리 그리드가 이제 알아서 줄어드니
// 진짜 못 읽을 정도로 좁을 때만 숨도록 300으로 더 낮춤
const CONTENT_MIN = 300

const FIRST_STEP = '질문 의도 분석 중'
const DAILY_LIMIT = 10 // 첫 화면용 초기값. 실제 값은 서버가 알려준다 (/api/chat/access, usage 이벤트)

// 공유 드라이브(커뮤니티 레포)는 아직 MVP 범위가 아니다.
// 저장 플로우 자체는 그대로 두고 "push 할까요?" 제안만 끈다 - 만들 때 true로 바꾸면 된다.
const SHOW_PUSH_OFFER = false

// 답변이 끝나면 입력창 위 카드로 묻는 평가. 종류(feedbackKind)는 서버가 done 이벤트로 알려준다.
// value는 FEEDBACK_SCORE의 키 - 서버엔 좋아요 1 / 보통 0 / 별로 -1 로 저장된다.
// reasons: 고장 난 곳이 서로 달라서 나눈다 - '관련 없는 글' = 검색 정확도,
// '찾던 글이 없다' = 검색 누락, '내용이 틀리다' = 생성. 섞이면 무엇부터 고칠지 못 정한다.
const FEEDBACK_ASKS = {
  recommend: {
    question: '찾던 글이 있었나요?',
    options: [{ label: '있었어요', value: 'up' }, { label: '조금 아쉬워요', value: 'mid' }, { label: '없었어요', value: 'down' }],
    reasons: ['관련 없는 글이 섞여 있어요', '찾던 글이 없어요', '답변 내용이 틀려요'],
  },
  summary: {
    question: '요약이 도움 됐나요?',
    options: [{ label: '도움 됐어요', value: 'up' }, { label: '조금 아쉬워요', value: 'mid' }, { label: '별로예요', value: 'down' }],
    reasons: ['중요한 내용이 빠졌어요', '내용이 틀려요', '읽기 불편해요'],
  },
}
const WRITE = '__write__' // 이유 '직접 쓰기'

// 받은 글자 덩어리를 한 글자씩 흘려보내는 타자기.
// 너무 느리면 답답하고 너무 빠르면 뭉텅이로 보인다. 밀린 양이 많을수록 빨라지게 해서
// 긴 답변도 끝까지 기다리지 않게 한다.
const TYPE_MS = 14

function createTyper(message) {
  const queue = []
  let timer = null

  const tick = () => {
    if (!queue.length) {
      clearInterval(timer)
      timer = null
      return
    }
    // 밀린 글자가 많으면 한 번에 여러 글자 - 긴 답변이 하염없이 길어지지 않게
    const take = Math.max(1, Math.ceil(queue.length / 60))
    message.text += queue.splice(0, take).join('')
  }

  return {
    push(chunk) {
      queue.push(...chunk)
      if (!timer) timer = setInterval(tick, TYPE_MS)
    },
    // 스트림이 끝나도 큐가 남아 있으면 마저 흘려보낸다
    finish() {
      return new Promise((resolve) => {
        const wait = setInterval(() => {
          if (queue.length) return
          clearInterval(wait)
          if (timer) { clearInterval(timer); timer = null }
          resolve()
        }, TYPE_MS)
      })
    },
  }
}

// 추천 카드 등장 타이밍. 템플릿(--delay)과 저장 제안이 같은 값을 봐야 어긋나지 않는다.
// 지속시간은 CSS(.source-card.enter)에 있으니 그 값을 바꾸면 여기도 같이 바꿀 것.
export const CARD_DELAY = 250   // 첫 카드까지
export const CARD_STEP = 260    // 카드 사이 - 한 장씩 올라오는 게 보이는 간격
export const CARD_DURATION = 620  // CSS .source-card.enter 의 0.62s 와 같아야 한다
export const CARD_SETTLE = 650  // 다 뜬 뒤 쉬는 시간 - 바로 물으면 카드를 읽을 틈이 없다
export const cardsDoneMs = (n) =>
  CARD_DELAY + Math.max(0, n - 1) * CARD_STEP + CARD_DURATION + CARD_SETTLE

export const useChatStore = defineStore('chat', () => {
  const uiStore = useUiStore()
  const isOpen = ref(false)
  // 런처의 인사/안내 말풍선 닫힘 상태 - ChatLauncher는 AppLayout이 각 View 안에 있어서
  // 페이지(라우트) 이동마다 통째로 재마운트된다. 컴포넌트 로컬 ref로 두면 그때마다 초기화돼서
  // 닫아도 다른 페이지로 넘어가면 다시 뜨는 것처럼 보인다 - 스토어(싱글턴)에 둬서 세션 동안
  // (새로고침 전까지) 유지되게 한다
  const greetingDismissed = ref(false)
  const narrowHintDismissed = ref(false)
  const messages = ref([]) // { id, role: 'user'|'ai', text, sources?, proposal?, feedback?, error? }
  const status = ref(null) // 진행 중 도구 상태 { tool, text } - null이면 대기 중 아님
  const remaining = ref(DAILY_LIMIT)
  const limit = ref(DAILY_LIMIT)
  // 챗봇을 열어줄지는 **서버가 판단한다**(CHAT_ALLOWED_* 가 비면 전체 공개). null = 아직 안 물어봄.
  // 화면이 같은 규칙을 들고 있으면 서버 .env만 바꿨을 때 어긋나므로 여기선 결과만 보관한다.
  // 단, AppLayout이 로그인 직후 true로 먼저 켠다 - 콜드스타트 11초를 기다리면 아이콘이 늦게 뜬다.
  const canUse = ref(null)

  /** 앱이 뜰 때 한 번. 실패하면 allowed:false라 챗봇 버튼이 안 보인다. */
  async function loadAccess() {
    const a = await fetchAccess()
    canUse.value = a.allowed
    limit.value = a.limit || DAILY_LIMIT
    remaining.value = a.remaining ?? DAILY_LIMIT
    return a.allowed
  }
  const elapsed = ref(0)
  const greeting = ref(null)
  // AI 추천 탭 - 챗봇이 추천한 게시글(피드의 PostCard로 그대로 렌더링), pickSeq가 늘면 피드가 그 탭으로 전환
  const aiPicks = ref([])
  const pickSeq = ref(0)
  const pending = ref(null) // 사용자에게 던진 질문 { question, options: [{label,value}], onPick } - 입력창 위 카드로 표시
  const savedCount = ref(0) // 챗봇으로 저장한 글 수 (런처 폴더 배지용, 목업)
  const history = ref(load()) // 종료된 이전 대화 { id, title, messages }[] 최신순
  // 패널 폭 - 드래그로 420~640px 사이에서 조절. 드래그 한계만 clamp하면 된다 -
  // 자리가 부족해지는 건(사이드바+챗봇 동시 오픈 등) narrow로 따로 감지해서 챗봇 자체를 숨긴다
  //
  // 폭을 브라우저에 저장하지 않는다. 저장하면 한 번 넓혀 본 사람은 그 뒤로 계속 넓게 열려서
  // 매번 다시 줄여야 한다. 넓히는 건 '지금 이 글을 넓게 보고 싶다'는 일시적인 요구에 가까우므로
  // 항상 최소 폭으로 열고, 드래그한 폭은 새로고침 전까지만 유지한다.
  // 예전 버전이 저장해 둔 폭이 남아 있으면 치운다 (이제 안 쓴다)
  try { localStorage.removeItem('skala-chat-width-v3') } catch { /* 무시 */ }
  const stored = ref(DEFAULT_W)
  const dragging = ref(false)
  const width = computed(() => Math.max(MIN_W, Math.min(stored.value, MAX_W)))

  function setWidth(px) {
    stored.value = Math.max(MIN_W, Math.min(Math.round(px), MAX_W))
  }

  // 사이드바+패널이 동시에 본문을 밀어낼 때, 본문이 너무 좁아지면(CONTENT_MIN 미만) 챗봇 자체를
  // 숨긴다 (작은 위젯으로 욱여넣는 대신) - AppLayout이 이 값을 보고 런처·패널을 통째로 안 보여준다
  const winW = ref(window.innerWidth)
  window.addEventListener('resize', () => { winW.value = window.innerWidth })
  const sidebarW = computed(() => (uiStore.sidebarCollapsed ? 0 : SIDEBAR_W))
  const contentW = computed(() => winW.value - sidebarW.value - width.value)
  // 실제 가장 큰 스마트폰(Pixel Pro XL급)도 CSS 폭 448px 정도 - 480이면 전부 커버된다.
  // 768은 사실 태블릿(iPad mini) 기준이라 데스크톱 리사이즈 테스트에서도 "폰"처럼 처리돼버려서 낮춤.
  // AppLayout.vue의 사이드바 드로어 900px 기준과는 별개 값
  const isMobile = computed(() => winW.value <= 480)
  const narrow = computed(() => !isMobile.value && contentW.value < CONTENT_MIN)
  // narrow가 풀리면 안내 닫힘 상태를 리셋해둔다 - 다음에 다시 좁아졌을 때도 당연히 다시 뜨도록.
  // 여기(스토어)에 둬야 ChatLauncher가 페이지 이동으로 재마운트되는 것과 무관하게 한 번만 동작한다
  watch(narrow, (yes) => { if (!yes) narrowHintDismissed.value = false })

  let seq = Date.now() // 복원한 옛 메시지 id와 겹치지 않게 시간값에서 시작

  function load() {
    try { return JSON.parse(localStorage.getItem(HISTORY_KEY)) || [] } catch { return [] }
  }

  function saveHistory() {
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(history.value)) } catch { /* 저장 불가 환경은 무시 */ }
  }

  // 지금 대화를 이전 대화 목록으로 옮기고 화면을 비움 ("대화 종료하기")
  function endConversation() {
    if (status.value) return // 답변 생성 중에는 종료 불가
    if (messages.value.length) {
      const title = messages.value.find((m) => m.role === 'user')?.text ?? '대화'
      history.value = [{ id: ++seq, title, messages: messages.value }, ...history.value].slice(0, HISTORY_MAX)
      saveHistory()
    }
    messages.value = []
    pending.value = null
  }

  // 이전 대화 열기 - 지금 대화는 목록으로 보내고, 고른 대화를 이어서 사용
  function openConversation(id) {
    const target = history.value.find((h) => h.id === id)
    if (!target || status.value) return
    history.value = history.value.filter((h) => h.id !== id)
    endConversation()
    messages.value = target.messages
    saveHistory()
  }

  function open() {
    isOpen.value = true
    if (!greeting.value) fetchGreeting().then((g) => (greeting.value = g))
  }

  function close() {
    isOpen.value = false
  }

  // category: 지금 보고 있는 피드의 카테고리(null이면 전체) - 검색 범위를 그 안으로 제한한다
  // limit: "더 찾아볼까요?"를 수락했을 때만 채워진다 (서버가 offer로 알려준 값)
  // postId: 상세 페이지에서 물을 때만. 있으면 서버가 검색을 건너뛰고 그 글만 다룬다
  async function ask(question, context, category = null, limit = null, postId = null) {
    const q = question.trim()
    if (!q || status.value) return
    if (remaining.value <= 0) return askLimit()
    pending.value = null // 새 질문을 직접 입력하면 기존 되묻기는 닫음
    messages.value.push({ id: ++seq, role: 'user', text: q })
    const reply = { id: ++seq, role: 'ai', text: '', sources: null, proposal: null, feedback: null, feedbackKind: null, error: false, logId: null }
    messages.value.push(reply)
    const current = messages.value[messages.value.length - 1] // 반응형 프록시를 잡아서 갱신
    status.value = { tool: 'intent', text: FIRST_STEP }
    // 생각한 시간(초) - 진행 문구 옆에 표시
    const t0 = Date.now()
    elapsed.value = 0
    const timer = setInterval(() => (elapsed.value = Math.floor((Date.now() - t0) / 1000)), 1000)

    // 서버는 글자를 덩어리로 보낸다(Gemini가 그렇게 준다). 그대로 붙이면 뭉텅이로 나타난다.
    // 큐에 쌓아두고 일정 간격으로 한 글자씩 꺼내 붙여 타이핑처럼 보이게 한다.
    const typer = createTyper(current)

    try {
      for await (const ev of streamChat({ question: q, context, category, limit, postId })) {
        if (ev.type === 'status') status.value = { tool: ev.tool, text: ev.text } // 한 줄의 문구가 단계마다 바뀜
        else if (ev.type === 'token') {
          status.value = null // 글자가 나오기 시작하면 로더는 사라짐
          typer.push(ev.text)
        } else if (ev.type === 'sources') {
          // 서버는 토큰을 다 보낸 뒤 sources 를 주지만, 화면은 타자기라 아직 쓰는 중이다.
          // 기다리지 않으면 답변이 끝나기도 전에 카드가 올라와 둘이 겹쳐 보인다.
          await typer.finish()
          await applySources(current, ev.posts, category, q)
        }
        else if (ev.type === 'keywords') current.keywords = ev.items
        else if (ev.type === 'offer') {
          // "추천해 드릴까요?" → 네를 눌러야 그때 검색 모드로 넘어감.
          // scope === 'all' 이면 탭 안에 답이 없어서 전체로 넓히는 경우다.
          const toAll = ev.scope === 'all'
          const more = ev.scope === 'more'
          const yes = toAll ? '네, 전체에서 찾아주세요' : more ? '네, 더 보여주세요' : '네, 추천해 주세요'
          askUser(ev.question, [{ label: yes, value: 'yes' }, { label: '아니요', value: 'no' }], (o) => {
            if (o.value !== 'yes') return askFeedback(current)
            // 검색만 넓히면 피드는 그대로 학습자료 탭이라, 추천받은 글이 화면에 안 보인다.
            // 탭도 같이 전체로 돌린다 (사이드바 선택 표시도 이 값을 본다).
            if (toAll) usePostsStore().setCategory(null)
            ask(ev.query, toAll ? '전체 피드' : context, toAll ? null : category, ev.limit ?? null)
          }, { onSkip: () => askFeedback(current) })
        }
        else if (ev.type === 'save_proposal') {
          current.proposal = { folders: ev.folders, postIds: ev.postIds, state: 'pending' }
        } else if (ev.type === 'clarify') askUser(ev.question, ev.options, (o) => ask(o.value, context, category), { allowOther: true })
        // 서버가 남은 횟수를 알려준다. 없으면(옛 형식) 화면이 직접 1 뺀다
        else if (ev.type === 'usage') remaining.value = ev.remaining ?? remaining.value - 1
        // 👍👎를 어느 답변에 달지 알려면 서버가 남긴 로그 번호가 필요하다
        else if (ev.type === 'done') {
          current.logId = ev.logId ?? null
          current.feedbackKind = ev.feedbackKind ?? null
        }
        else if (ev.type === 'error') {
          current.text = ev.message
          current.error = true
        }
      }
    } finally {
      await typer.finish()
      clearInterval(timer)
      status.value = null
      // 카드가 한 장씩 다 뜬 뒤에 묻는다. 같이 나오면 뭘 보라는 건지 알 수 없다.
      const wait = current.sources?.length ? cardsDoneMs(current.sources.length) : 0
      setTimeout(() => {
        // 기다리는 사이 새 질문을 했거나, 대화를 끝냈거나, 다른 되묻기가 떠 있으면 끼어들지 않는다
        const isLast = messages.value[messages.value.length - 1]?.id === current.id
        if (isLast && !status.value && !pending.value) askFeedback(current)
      }, wait)
    }
  }

  // 답변 뒤에 묻는 순서: 평가 → 저장 제안 → 횟수 소진 안내. 한 번에 하나만 띄운다.
  // 평가는 강제가 아니다 - 건너뛰거나 바로 다음 질문을 해도 된다.
  function askFeedback(message) {
    const next = () => askNext(message)
    // logId가 없으면(로그 저장 실패) 평가를 달 곳이 없다
    if (!message.logId || message.feedback) return next()

    // 못 찾은 답변은 좋고 나쁨이 아니라 '무엇을 찾았는지'를 받는다. 검색이 놓친 질문이 된다.
    if (message.feedbackKind === 'not_found') return askWrite(message, 'down', '어떤 글을 찾고 있었나요?', '예: 판교역 근처 스터디룸')

    const spec = FEEDBACK_ASKS[message.feedbackKind]
    if (!spec) return next()
    askUser(spec.question, spec.options, (o) => {
      setFeedback(message, o.value) // 이유를 안 고르고 나가도 점수는 남게 먼저 보낸다
      if (o.value === 'up') return next()
      askReason(message, o.value, spec.reasons)
    }, { onSkip: next, feedback: true, inline: true })
  }

  function askReason(message, value, reasons) {
    const next = () => askNext(message)
    const options = [...reasons.map((r) => ({ label: r, value: r })), { label: '직접 쓰기', value: WRITE, write: true }]
    askUser('어떤 점이 아쉬웠나요?', options, (o) => {
      if (o.value === WRITE) return askWrite(message, value, '어떤 점이 아쉬웠나요?', '아쉬웠던 점을 적어주세요')
      setFeedback(message, value, o.value)
      next()
    }, { onSkip: next, feedback: true })
  }

  // 한 줄 직접 쓰기 카드
  function askWrite(message, value, question, placeholder) {
    const next = () => askNext(message)
    pending.value = {
      question, placeholder, write: true, feedback: true, onSkip: next,
      onSubmit: (text) => { setFeedback(message, value, text); next() },
    }
  }

  function askNext(message) {
    if (message.proposal?.state === 'pending') askSave(message)
    else if (remaining.value <= 0) askLimit()
  }

  // 횟수 소진: 입력창 위 카드에서 대화 종료 → 초기 화면으로
  function askLimit() {
    askUser('오늘 횟수를 모두 사용했어요. 내일 다시 이용할 수 있어요.', [{ label: '대화 종료하기', value: 'end' }], endConversation)
  }

  // 서버가 고른 글을 그대로 피드에 반영한다.
  // posts는 관련도 순이고, 피드도 그 순서를 지켜 위로 올린다 (stores/posts.js의 setPicks).
  async function applySources(message, posts, category = null, query = '') {
    message.sources = posts.map((p) => ({ ...p }))  // 메시지마다 저장 상태가 따로 놀게 복사
    if (!posts.length) return

    aiPicks.value = posts
    pickSeq.value++
    await usePostsStore().setPicks(posts.map((p) => p.id), query)
  }

  function clearPicks() {
    aiPicks.value = []
  }

  // extra.allowOther: '직접 입력' 선택지 추가 / onSkip: 건너뛸 때 이어서 할 일
  // extra.feedback: 평가 카드 표시 / inline: 선택지를 한 줄에 나란히
  function askUser(question, options, onPick, extra = {}) {
    pending.value = { question, options, onPick, ...extra }
  }

  function dismiss() {
    const p = pending.value
    pending.value = null
    p?.onSkip?.()
  }

  function answer(option) {
    const p = pending.value
    pending.value = null
    p?.onPick(option)
  }

  // 저장 제안: 네/아니요 → 내 폴더 선택(폴더 아이콘) / 새 폴더 만들기 / 폴더 없이 저장
  function askSave(message) {
    askUser('이 글들을 내 폴더에 저장할까요?', [{ label: '네, 저장할게요', value: 'yes' }, { label: '아니요', value: 'no' }], (o) => {
      if (o.value === 'no') return resolveProposal(message, false)
      askFolder(message)
    })
  }

  function askFolder(message) {
    const foldersStore = useFoldersStore()
    const options = [
      ...foldersStore.folders.map((f) => ({ label: f.name, value: f.id, color: f.color })),
      { label: '새 폴더 만들기', value: '__new__', plus: true },
      { label: '폴더 없이 저장', value: '__none__' },
    ]
    askUser('어느 폴더에 저장할까요?', options, (o) => {
      if (o.value === '__new__') return askNewFolder(message)
      resolveProposal(message, true, o.value === '__none__' ? null : foldersStore.byId(o.value))
    })
  }

  // 새 폴더 이름/색을 입력받는 카드 (입력창 위)
  function askNewFolder(message) {
    pending.value = {
      question: '새 폴더 이름을 정해 주세요',
      form: true,
      defaultColor: FOLDER_COLORS[useFoldersStore().folders.length % FOLDER_COLORS.length],
      onSubmit: async ({ name, color }) =>
        resolveProposal(message, true, await useFoldersStore().create(name, color)),
    }
  }

  function submitForm(payload) {
    const p = pending.value
    pending.value = null
    p?.onSubmit(payload)
  }

  // 저장 제안 승인/거절 - 실제 저장은 사용자가 버튼을 눌렀을 때만 (AI는 제안만)
  async function resolveProposal(message, accepted, folder) {
    if (!message.proposal) return
    message.proposal.folder = folder?.name ?? null // 폴더 없이 저장이면 null
    message.proposal.folderId = folder?.id ?? null
    message.proposal.folderColor = folder?.color ?? null
    if (!accepted) {
      message.proposal.state = 'declined'
      return
    }
    message.proposal.state = 'saving'

    // 서버가 알려준 글 번호를 쓴다. aiPicks는 피드 표시용이라 경로(비슷한 글·인기 글)에 따라 비어 있다.
    const ids = message.proposal.postIds ?? []
    const bookmarks = useBookmarksStore()
    const motion = new Promise((r) => setTimeout(r, 2700)) // 저장 모션이 한 바퀴 이상 보이게

    try {
      // 북마크를 **먼저 끝낸 뒤** 폴더에 담는다.
      // 서버의 assign은 '북마크 행이 있으면 폴더를 지정'하는 구조라, 동시에 보내면
      // 아직 행이 없어서 조용히 건너뛴다 - 저장은 됐는데 폴더엔 없는 상태가 된다.
      await Promise.all(
        ids
          .filter((id) => !bookmarks.bookmarkedPostIds.includes(id))
          .map((id) => bookmarks.toggle(id).catch(() => {})),
      )
      await useFoldersStore().assign(ids, folder?.id ?? null)
    } catch { /* 개별 실패는 위에서 삼킨다 - 여기까지 오면 화면은 '저장함'으로 마무리 */ }

    await motion
    message.proposal.state = 'saved'
    savedCount.value += ids.length
    message.sources?.forEach((p, i) => setTimeout(() => (p.saved = true), i * 160)) // 카드가 차례로 폴더에 꽂히는 느낌
    // 폴더에 담았으면 공유 레포로 push할지 물어봄 (MVP 범위 밖이라 꺼둠)
    if (SHOW_PUSH_OFFER && folder) setTimeout(() => askPush(message, folder), 900)
  }

  // 공유 드라이브 push 제안 - 사용자가 네를 눌렀을 때만 (목업: 프론트 저장)
  function askPush(message, folder) {
    askUser(`'${folder.name}' 폴더를 공유 드라이브에 push 할까요?`, [{ label: '네, push할게요', value: 'yes' }, { label: '아니요', value: 'no' }], (o) => {
      if (o.value === 'no') return (message.push = { state: 'declined' })
      message.push = { state: 'pushing', folder: folder.name, color: folder.color }
      setTimeout(() => {
        const items = (message.sources ?? []).map((p) => ({ postId: aiPicks.value.length ? p.id : null, title: p.title, category: p.category }))
        const repo = useCommunityStore().push({ name: folder.name, color: folder.color, items })
        message.push = { state: 'pushed', folder: folder.name, color: folder.color, owner: repo.owner, count: items.length }
      }, 2600)
    })
  }

  // 👍👎. 화면은 바로 바꾸고 서버 전송은 기다리지 않는다 - 눌렀는데 반응이 늦으면 더 이상하다.
  // 전송이 실패해도 되돌리지 않는다(피드백이 본론이 아니다). 좋아요가 아니면 이유를 고를 때 한 번 더 덮어쓴다.
  // 좋아요/보통/별로. 서버는 1/0/-1 로 받는다 (chat_logs.feedback)
  const FEEDBACK_SCORE = { up: 1, mid: 0, down: -1 }

  function setFeedback(message, value, reason = null) {
    message.feedback = { value, reason }
    sendFeedback(message.logId, FEEDBACK_SCORE[value] ?? 0, reason)
  }

  return { isOpen, greetingDismissed, narrowHintDismissed, aiPicks, pickSeq, clearPicks, elapsed, pending, askUser, answer, dismiss, submitForm, width, dragging, setWidth, narrow, isMobile, messages, status, remaining, limit, canUse, loadAccess, greeting, savedCount, history, endConversation, openConversation, open, close, ask, resolveProposal, setFeedback }
})
