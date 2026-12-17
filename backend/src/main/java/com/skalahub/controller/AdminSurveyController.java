// 관리자 전용 만족도 조사 결과 조회 (role=admin만 접근 - SecurityConfig의 /api/admin/**)
package com.skalahub.controller;

import com.skalahub.dto.SatisfactionSummaryResponse;
import com.skalahub.service.SatisfactionSurveyService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/surveys/satisfaction")
public class AdminSurveyController {

    private final SatisfactionSurveyService surveyService;

    public AdminSurveyController(SatisfactionSurveyService surveyService) {
        this.surveyService = surveyService;
    }

    // 집계(응답 수/평균/별점 분포) + 최신순 응답 목록
    @GetMapping
    public SatisfactionSummaryResponse summary(
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return surveyService.getSummary(Math.max(0, page), Math.max(1, Math.min(size, 100)));
    }
}
