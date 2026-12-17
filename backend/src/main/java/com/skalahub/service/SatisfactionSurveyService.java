// 만족도 조사 - 유저당 1회 제출, 관리자 집계 조회
package com.skalahub.service;

import com.skalahub.dto.SatisfactionSummaryResponse;
import com.skalahub.entity.SatisfactionSurvey;
import com.skalahub.entity.User;
import com.skalahub.repository.SatisfactionSurveyRepository;
import com.skalahub.repository.UserRepository;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class SatisfactionSurveyService {

    // 자유 의견 최대 길이 - 팝업 textarea maxlength와 맞춤
    private static final int MAX_COMMENT_LENGTH = 1000;

    // 저장을 허용하는 선택지 key - 프론트 config/surveyReasons.js와 맞춤 (모르는 key는 조용히 버린다)
    private static final Set<String> ALLOWED_REASONS = Set.of(
            // 4~5점: 도움이 된 것
            "search", "categories", "ranking", "bookmarks", "links", "curriculum", "chatbot",
            // 1~3점: 아쉬운 점
            "hard_to_find", "wrong_category", "slow_or_error", "chatbot_quality", "rarely_used");

    private final SatisfactionSurveyRepository surveyRepository;
    private final UserRepository userRepository;

    public SatisfactionSurveyService(SatisfactionSurveyRepository surveyRepository, UserRepository userRepository) {
        this.surveyRepository = surveyRepository;
        this.userRepository = userRepository;
    }

    @Transactional(readOnly = true)
    public boolean hasSubmitted(String userId) {
        return surveyRepository.existsByUserId(userId);
    }

    // 이미 제출했으면 AlreadySubmittedException (동시 요청은 DB UNIQUE 제약이 막아줌)
    @Transactional
    public void submit(String userId, Integer rating, List<String> reasons, String comment) {
        if (rating == null || rating < 1 || rating > 5) {
            throw new IllegalArgumentException("rating은 1~5 사이여야 합니다");
        }
        if (surveyRepository.existsByUserId(userId)) {
            throw new AlreadySubmittedException();
        }
        String trimmed = comment == null ? null : comment.strip();
        if (trimmed != null && trimmed.isEmpty()) trimmed = null;
        if (trimmed != null && trimmed.length() > MAX_COMMENT_LENGTH) {
            trimmed = trimmed.substring(0, MAX_COMMENT_LENGTH);
        }

        SatisfactionSurvey survey = new SatisfactionSurvey();
        survey.setUserId(userId);
        survey.setRating(rating.shortValue());
        survey.setReasons(reasons == null
                ? new ArrayList<>()
                : new ArrayList<>(reasons.stream().filter(ALLOWED_REASONS::contains).distinct().toList()));
        survey.setComment(trimmed);
        survey.setCreatedAt(LocalDateTime.now());
        try {
            surveyRepository.saveAndFlush(survey);
        } catch (DataIntegrityViolationException e) {
            throw new AlreadySubmittedException();
        }
    }

    @Transactional(readOnly = true)
    public SatisfactionSummaryResponse getSummary(int page, int size) {
        // 별점 분포 (응답 없는 별점은 0)
        long[] counts = new long[5];
        for (Object[] row : surveyRepository.countByRating()) {
            int rating = ((Number) row[0]).intValue();
            if (rating >= 1 && rating <= 5) counts[rating - 1] = ((Number) row[1]).longValue();
        }
        long total = 0;
        long sum = 0;
        List<Long> ratingCounts = new ArrayList<>();
        for (int i = 0; i < 5; i++) {
            total += counts[i];
            sum += counts[i] * (i + 1);
            ratingCounts.add(counts[i]);
        }
        double average = total == 0 ? 0 : Math.round(sum * 100.0 / total) / 100.0;

        List<SatisfactionSummaryResponse.ReasonCount> reasonCounts = surveyRepository.countByReason().stream()
                .map(row -> new SatisfactionSummaryResponse.ReasonCount(
                        (String) row[0], ((Number) row[1]).longValue()))
                .toList();

        Page<SatisfactionSurvey> result = surveyRepository.findAllByOrderByCreatedAtDesc(PageRequest.of(page, size));

        // 응답자 이름 대신 "4기 판교 5반" 같은 반 정보만 붙인다 (한 페이지 유저를 한 번에 조회)
        List<String> userIds = result.getContent().stream().map(SatisfactionSurvey::getUserId).toList();
        Map<String, User> users = userIds.isEmpty()
                ? Collections.emptyMap()
                : userRepository.findAllById(userIds).stream()
                        .collect(Collectors.toMap(User::getSlackId, Function.identity()));

        List<SatisfactionSummaryResponse.Item> items = result.getContent().stream()
                .map(s -> new SatisfactionSummaryResponse.Item(
                        s.getId(),
                        s.getRating(),
                        s.getReasons() == null ? List.of() : s.getReasons(),
                        s.getComment(),
                        classLabel(users.get(s.getUserId())),
                        s.getCreatedAt()))
                .toList();

        return new SatisfactionSummaryResponse(
                total, average, ratingCounts, reasonCounts, items, result.getNumber(), result.getTotalPages());
    }

    private String classLabel(User user) {
        if (user == null) return "알 수 없음";
        String label = Stream.of(user.getCohort(), user.getCampus(), user.getClassNum())
                .filter(Objects::nonNull)
                .filter(s -> !s.isBlank())
                .collect(Collectors.joining(" "));
        return label.isEmpty() ? "반 정보 없음" : label;
    }

    public static class AlreadySubmittedException extends RuntimeException {
    }
}
