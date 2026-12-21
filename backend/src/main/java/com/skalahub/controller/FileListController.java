// 파일 모음 탭 - 정보 공유 글에 붙은 문서를 한곳에 모아 보여준다 (슬랙이 닫혀도 사이트에서 바로 받을 수 있도록).
// 파일 본문은 post_files(Supabase Storage)에 있고 받기는 PostFileController(/api/files/post/{id})가 맡는다. 여기는 목록만.
// /api/files/** 라서 SecurityConfig에서 로그인 필요.
package com.skalahub.controller;

import com.skalahub.dto.FileListItemDto;
import com.skalahub.dto.FileListPageResponse;
import com.skalahub.entity.Post;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class FileListController {

    // 이 크기를 넘는 파일은 목록에서 뺀다 - 한 번 받을 때마다 Supabase 전송량(무료 월 5GB)을 크게 쓰기 때문 (28MB 설치 파일 등)
    private static final long MAX_LISTED_BYTES = 25L * 1024 * 1024;
    private static final Set<String> KINDS = Set.of("pdf", "doc", "sheet", "text", "zip", "app", "other");
    private static final int MAX_PAGE_SIZE = 50;

    // 파일 이름·형식으로 나눈 종류 - 목록 칩과 필터가 같은 기준을 쓰도록 SQL 한 곳에서 정한다
    private static final String BASE_SQL =
            """
            SELECT f.id, f.name, f.mimetype, f.size_bytes, f.post_id, p.user_name, p.created_at AS post_created_at,
                   COALESCE(p.reaction_count, 0) AS reaction_count,
                   COALESCE(NULLIF(p.ai_title, ''), left(regexp_replace(COALESCE(p.content, ''), '\\s+', ' ', 'g'), 60)) AS post_title,
                   CASE
                     WHEN f.mimetype = 'application/pdf' THEN 'pdf'
                     WHEN lower(f.name) ~ '\\.(docx?|hwpx?|pptx?)$' THEN 'doc'
                     WHEN lower(f.name) ~ '\\.(xlsx?|csv)$' THEN 'sheet'
                     WHEN f.mimetype LIKE 'text/%' OR lower(f.name) ~ '\\.(txt|md|json|ipynb)$' THEN 'text'
                     WHEN lower(f.name) ~ '\\.(zip|7z|tar|gz)$' THEN 'zip'
                     WHEN lower(f.name) ~ '\\.(dmg|exe|pkg|msi|apk)$' THEN 'app'
                     ELSE 'other'
                   END AS kind
            FROM post_files f
            JOIN posts p ON p.id = f.post_id
            WHERE p.is_deleted = false
              AND p.source_channel_id = ?
              AND f.mimetype NOT LIKE 'image/%'
              AND f.mimetype NOT LIKE 'video/%'
              AND f.size_bytes <= ?
            """;

    // 정렬 - 사용자가 보낸 값을 SQL에 그대로 넣지 않고 아래 고정 문장 중 하나로만 바꾼다.
    // 모두 같은 글의 파일이 이어서 나오도록 post_id를 함께 정렬한다. 인기순은 파일 자체에 반응이 없어 그 글의 반응(👍) 수 기준
    private static final String ORDER_LATEST = " ORDER BY post_created_at DESC, post_id DESC, id ASC";
    private static final String ORDER_OLDEST = " ORDER BY post_created_at ASC, post_id ASC, id ASC";
    private static final String ORDER_POPULAR =
            " ORDER BY reaction_count DESC, post_created_at DESC, post_id DESC, id ASC";

    private final JdbcTemplate jdbcTemplate;

    public FileListController(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    @GetMapping("/api/files")
    public FileListPageResponse list(
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String kind,
            @RequestParam(defaultValue = "latest") String sort,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        int safePage = Math.max(page, 0);
        int safeSize = Math.min(Math.max(size, 1), MAX_PAGE_SIZE);
        String safeKind = kind != null && KINDS.contains(kind) ? kind : null;
        String order = switch (sort) {
            case "oldest" -> ORDER_OLDEST;
            case "popular" -> ORDER_POPULAR;
            default -> ORDER_LATEST;
        };
        String safeKeyword = keyword == null || keyword.isBlank() ? null : keyword.strip();

        // 종류별 개수 - 이름 검색은 반영하고 종류 필터는 뺀다 (다른 칩의 개수가 같이 줄어들면 헷갈리므로 "이 검색어면 종류별로 몇 개"를 보여준다)
        Map<String, Long> kindCounts = new LinkedHashMap<>();
        KINDS.forEach(k -> kindCounts.put(k, 0L));
        jdbcTemplate.query(
                "SELECT kind, count(*) FROM (" + BASE_SQL + ") t WHERE (?::text IS NULL OR position(lower(?) in lower(name)) > 0) GROUP BY kind",
                rs -> {
                    kindCounts.put(rs.getString(1), rs.getLong(2));
                },
                Post.INFO_CHANNEL_ID, MAX_LISTED_BYTES, safeKeyword, safeKeyword);

        String filter = "WHERE (?::text IS NULL OR position(lower(?) in lower(name)) > 0) AND (?::text IS NULL OR kind = ?)";
        Long total = jdbcTemplate.queryForObject(
                "SELECT count(*) FROM (" + BASE_SQL + ") t " + filter,
                Long.class,
                Post.INFO_CHANNEL_ID, MAX_LISTED_BYTES, safeKeyword, safeKeyword, safeKind, safeKind);

        List<FileListItemDto> items = jdbcTemplate.query(
                "SELECT * FROM (" + BASE_SQL + ") t " + filter + order + " LIMIT ? OFFSET ?",
                (rs, i) -> new FileListItemDto(
                        rs.getLong("id"),
                        rs.getString("name"),
                        rs.getString("mimetype"),
                        rs.getString("kind"),
                        rs.getLong("size_bytes"),
                        rs.getLong("post_id"),
                        rs.getString("post_title"),
                        rs.getString("user_name"),
                        rs.getTimestamp("post_created_at") == null ? null : rs.getTimestamp("post_created_at").toInstant(),
                        "/api/files/post/" + rs.getLong("id")),
                Post.INFO_CHANNEL_ID, MAX_LISTED_BYTES, safeKeyword, safeKeyword, safeKind, safeKind,
                safeSize, (long) safePage * safeSize);

        return new FileListPageResponse(items, total == null ? 0 : total, safePage, safeSize, kindCounts);
    }
}
