// 화면 전반 레이아웃 상태 - 사이드바 접힘 여부 등 (페이지 이동에도 유지되어야 해서 컴포넌트 로컬 상태 대신 스토어에 둠)
import { defineStore } from 'pinia'
import { ref } from 'vue'

export const useUiStore = defineStore('ui', () => {
  // 데스크톱~태블릿 폭에서 사용자가 수동으로 사이드바를 접었는지 - 새로고침 시엔 초기화되고, 같은 세션 내
  // 페이지 이동(라우팅) 간에는 유지됨
  const sidebarCollapsed = ref(false)

  // 피드 화면 상단 탭('posts' | 'links' | 'curriculum') - FeedView가 로컬로 들고 있던 값을 사이드바
  // "링크 모음 / SKALA 커리큘럼" 하위 메뉴와 공유하기 위해 스토어에 동기화 (FeedView가 유일한 갱신 주체,
  // 사이드바가 피드 화면에서 값을 바꾸면 FeedView가 감시하다가 탭을 전환)
  const feedTab = ref('posts')

  // 한 방문(페이지 로드)에 팝업은 하나만 - 팝업이 연달아 뜨면 둘 다 안 읽고 닫는다.
  // 우선순위: 진입 팝업(SitePopup) > 공지 팝업(AnnouncementPopup) > 만족도 조사(SatisfactionPopup).
  // 진입 팝업·만족도 조사는 띄울 때 이 값을 켜고, 공지·만족도 조사는 이 값이 켜져 있으면 건너뛴다
  // (건너뛴 공지는 읽음 처리하지 않으니 다음 방문이나 알림벨에서 볼 수 있다)
  const popupShownThisVisit = ref(false)
  // 공지 팝업이 지금 열려 있는지 - 만족도 조사가 그 위에 겹쳐 뜨지 않게 (AnnouncementPopup이 갱신)
  const announcementPopupOpen = ref(false)
  // 수료 축하 화면이 떠 있는지 - 떠 있는 동안 진입 팝업은 닫힐 때까지 기다리고, 공지·만족도 팝업은 비켜준다
  const celebrationOpen = ref(false)
  // 축하 화면 바로 다음 차례로 만족도 조사가 예약됐거나 떠 있는 동안 true - 진입 팝업이 그 뒤로 기다린다
  const surveyTurn = ref(false)

  function collapseSidebar() {
    sidebarCollapsed.value = true
  }

  function expandSidebar() {
    sidebarCollapsed.value = false
  }

  return {
    sidebarCollapsed,
    feedTab,
    popupShownThisVisit,
    announcementPopupOpen,
    celebrationOpen,
    surveyTurn,
    collapseSidebar,
    expandSidebar,
  }
})
