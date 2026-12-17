// 만족도 조사 API (로그인 필요 - SecurityConfig의 /api/surveys/**)
// 사이트가 먼저 띄우는 팝업에서 쓴다: 이미 응답했는지 확인 + 1회 제출
package com.skalahub.controller;

import com.skalahub.dto.SatisfactionSubmitRequest;
import com.skalahub.service.SatisfactionSurveyService;
import java.security.Principal;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/surveys/satisfaction")
public class SurveyController {

    private final SatisfactionSurveyService surveyService;

    public SurveyController(SatisfactionSurveyService surveyService) {
        this.surveyService = surveyService;
    }

    @GetMapping("/me")
    public Map<String, Boolean> mySubmission(Principal principal) {
        return Map.of("submitted", surveyService.hasSubmitted(principal.getName()));
    }

    @PostMapping
    public ResponseEntity<?> submit(Principal principal, @RequestBody SatisfactionSubmitRequest request) {
        try {
            surveyService.submit(principal.getName(), request.rating(), request.reasons(), request.comment());
            return ResponseEntity.status(HttpStatus.CREATED).build();
        } catch (SatisfactionSurveyService.AlreadySubmittedException e) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", "already_submitted"));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", "invalid_rating"));
        }
    }
}
