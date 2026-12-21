// 파일 모음 탭 응답 - 한 페이지 분량 + 전체 개수 + 종류별 개수(필터 칩에 표시)
package com.skalahub.dto;

import java.util.List;
import java.util.Map;

public record FileListPageResponse(
        List<FileListItemDto> items,
        long total,
        int page,
        int size,
        Map<String, Long> kindCounts) {
}
