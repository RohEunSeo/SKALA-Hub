// SatisfactionSurvey 엔티티 DB 접근 - 응답 여부 확인 / 관리자 목록·집계
package com.skalahub.repository;

import com.skalahub.entity.SatisfactionSurvey;
import java.util.List;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface SatisfactionSurveyRepository extends JpaRepository<SatisfactionSurvey, Long> {

    boolean existsByUserId(String userId);

    Page<SatisfactionSurvey> findAllByOrderByCreatedAtDesc(Pageable pageable);

    // 별점별 응답 수 - [rating, count] 행 목록 (응답 없는 별점은 빠지므로 서비스에서 0으로 채움)
    @Query("SELECT s.rating, COUNT(s) FROM SatisfactionSurvey s GROUP BY s.rating")
    List<Object[]> countByRating();

    // 선택지별 고른 사람 수 - [key, count] 행 목록, 많은 순
    @Query(value = "SELECT r, COUNT(*) AS cnt FROM satisfaction_surveys, unnest(reasons) AS r GROUP BY r ORDER BY cnt DESC",
            nativeQuery = true)
    List<Object[]> countByReason();
}
