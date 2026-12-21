// 파일 모음 탭 API - 정보 공유 글에 붙은 문서 목록 (이미지·영상 제외, 로그인 필요)
import http from './http'

export function fetchFileList({ keyword, kind, sort = 'latest', page = 0, size = 20 } = {}) {
  return http.get('/api/files', {
    params: { keyword: keyword || undefined, kind: kind || undefined, sort, page, size },
  })
}
