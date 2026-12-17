// 만족도 조사 응답 - 유저당 1행 (satisfaction_surveys 테이블, user_id UNIQUE)
package com.skalahub.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "satisfaction_surveys")
@Getter
@Setter
@NoArgsConstructor
public class SatisfactionSurvey {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(length = 50, unique = true, nullable = false)
    private String userId;

    // 1~5 (DB CHECK 제약 + 서비스에서 한 번 더 검증)
    @Column(nullable = false)
    private Short rating;

    // 선택지 key 목록 (text[]) - 라벨은 프론트 config/surveyReasons.js
    @JdbcTypeCode(SqlTypes.ARRAY)
    @Column(nullable = false)
    private List<String> reasons = new ArrayList<>();

    @Column(columnDefinition = "text")
    private String comment;

    private LocalDateTime createdAt;
}
