// 만족도 조사 제출 - 별점(1~5, 필수) + 선택지 key 목록(선택) + 자유 의견(선택)
package com.skalahub.dto;

import java.util.List;

public record SatisfactionSubmitRequest(Integer rating, List<String> reasons, String comment) {
}
