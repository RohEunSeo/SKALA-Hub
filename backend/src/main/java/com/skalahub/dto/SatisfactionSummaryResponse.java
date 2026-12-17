// 관리자 만족도 조사 화면 - 집계(응답 수/평균/별점 분포) + 최신순 응답 목록 한 페이지
// 응답자 이름은 내려주지 않는다 - 팝업에서 "관리자에게는 반 정보만 보여요"라고 안내하고 솔직한 의견을 받기 위해
package com.skalahub.dto;

import java.time.LocalDateTime;
import java.util.List;

public record SatisfactionSummaryResponse(
        long totalCount,
        double averageRating,
        // index 0 = 1점 ... index 4 = 5점
        List<Long> ratingCounts,
        // 선택지 key → 고른 사람 수 (많은 순)
        List<ReasonCount> reasonCounts,
        List<Item> items,
        int page,
        int totalPages) {

    public record Item(Long id, int rating, List<String> reasons, String comment, String classLabel, LocalDateTime createdAt) {
    }

    public record ReasonCount(String key, long count) {
    }
}
