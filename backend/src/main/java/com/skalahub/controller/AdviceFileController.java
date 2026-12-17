// 교수님 조언 글의 첨부파일 - 슬랙 채널이 비활성화돼도 열리도록 DB(advice_files)에서 내려줌.
// /api/files/** 라서 SecurityConfig에서 로그인 필요
package com.skalahub.controller;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Set;
import com.skalahub.entity.Post;
import com.skalahub.service.AdviceAccess;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class AdviceFileController {

    // 브라우저에서 바로 그려도 안전한 형식 - 나머지는 전부 다운로드로 내려줌
    private static final Set<String> INLINE_TYPES = Set.of("image/png", "image/jpeg", "image/gif", "image/webp");

    private final JdbcTemplate jdbcTemplate;

    private final AdviceAccess adviceAccess;

    public AdviceFileController(JdbcTemplate jdbcTemplate, AdviceAccess adviceAccess) {
        this.adviceAccess = adviceAccess;
        this.jdbcTemplate = jdbcTemplate;
    }

    @GetMapping("/api/files/advice/{id}")
    public ResponseEntity<byte[]> get(@PathVariable String id) {
        // 글이 삭제(숨김)되면 첨부도 같이 막히도록 posts와 조인
        List<ResponseEntity<byte[]>> rows = jdbcTemplate.query(
                """
                SELECT f.name, f.mimetype, f.data FROM advice_files f
                JOIN posts p ON p.id = f.post_id
                WHERE f.id = ? AND p.is_deleted = false
                  AND (? OR p.source_channel_id <> ?)
                """,
                (rs, i) -> {
                    String mimetype = rs.getString("mimetype");
                    boolean inline = INLINE_TYPES.contains(mimetype);
                    ContentDisposition disposition = (inline ? ContentDisposition.inline() : ContentDisposition.attachment())
                            .filename(rs.getString("name"), StandardCharsets.UTF_8)
                            .build();
                    return ResponseEntity.ok()
                            .contentType(inline ? MediaType.parseMediaType(mimetype) : MediaType.APPLICATION_OCTET_STREAM)
                            .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                            .header("X-Content-Type-Options", "nosniff")
                            .body(rs.getBytes("data"));
                },
                id,
                adviceAccess.canViewFourthFloor(),
                Post.FOURTH_FLOOR_CHANNEL_ID);
        return rows.isEmpty() ? ResponseEntity.notFound().build() : rows.get(0);
    }
}
