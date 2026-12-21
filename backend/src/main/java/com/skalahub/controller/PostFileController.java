// 정보 공유 글의 첨부파일(이미지·문서) - 슬랙 계정이 비활성화돼도 열리도록 Supabase Storage(post-files, 비공개)에서 내려준다.
// 브라우저는 Storage에 직접 못 가고(비공개) 이 서버가 service_role 키로 대신 가져온다. /api/files/** 라서 로그인 필요.
// 파일 위치는 post_files 표에 있고, 글이 삭제(숨김)되면 첨부도 같이 막히도록 posts와 조인한다.
package com.skalahub.controller;

import com.skalahub.service.PostFileIndex;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClient;

@RestController
public class PostFileController {

    private static final Logger log = LoggerFactory.getLogger(PostFileController.class);
    private static final String BUCKET = "post-files";
    // 브라우저에서 바로 그려도 안전한 형식 - 나머지는 전부 다운로드로 내려줌 (AdviceFileController와 같은 기준)
    private static final Set<String> INLINE_TYPES = Set.of("image/png", "image/jpeg", "image/gif", "image/webp");

    private final JdbcTemplate jdbcTemplate;
    private final RestClient restClient = RestClient.create();
    private final String supabaseUrl;
    private final String serviceRoleKey;

    public PostFileController(
            JdbcTemplate jdbcTemplate,
            @Value("${supabase.url:}") String supabaseUrl,
            @Value("${supabase.service-role-key:}") String serviceRoleKey) {
        this.jdbcTemplate = jdbcTemplate;
        this.supabaseUrl = PostFileIndex.cleanEnv(supabaseUrl).replaceAll("/+$", "");
        this.serviceRoleKey = PostFileIndex.cleanEnv(serviceRoleKey);
    }

    private record FileRow(String name, String mimetype, String storagePath) {
    }

    @GetMapping("/api/files/post/{id}")
    public ResponseEntity<byte[]> get(@PathVariable long id) {
        List<FileRow> rows = jdbcTemplate.query(
                """
                SELECT f.name, f.mimetype, f.storage_path FROM post_files f
                JOIN posts p ON p.id = f.post_id
                WHERE f.id = ? AND p.is_deleted = false
                """,
                (rs, i) -> new FileRow(rs.getString("name"), rs.getString("mimetype"), rs.getString("storage_path")),
                id);
        if (rows.isEmpty()) {
            return ResponseEntity.notFound().build();
        }
        if (supabaseUrl.isBlank() || serviceRoleKey.isBlank()) {
            log.error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY가 설정되지 않아 첨부파일을 내려줄 수 없습니다");
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).build();
        }

        FileRow row = rows.get(0);
        byte[] data;
        try {
            data = restClient
                    .get()
                    .uri(supabaseUrl + "/storage/v1/object/" + BUCKET + "/" + row.storagePath())
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + serviceRoleKey)
                    .header("apikey", serviceRoleKey)
                    .retrieve()
                    .body(byte[].class);
        } catch (Exception e) {
            log.warn("Storage에서 첨부파일을 가져오지 못했습니다 (id={})", id, e);
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY).build();
        }

        boolean inline = INLINE_TYPES.contains(row.mimetype());
        ContentDisposition disposition = (inline ? ContentDisposition.inline() : ContentDisposition.attachment())
                .filename(row.name(), StandardCharsets.UTF_8)
                .build();
        return ResponseEntity.ok()
                .contentType(inline ? MediaType.parseMediaType(row.mimetype()) : MediaType.APPLICATION_OCTET_STREAM)
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .header("X-Content-Type-Options", "nosniff")
                // 파일은 바뀌지 않으므로 브라우저가 하루 동안 다시 받지 않게 한다 (로그인 필요한 파일이라 private)
                .header(HttpHeaders.CACHE_CONTROL, "private, max-age=86400")
                .body(data);
    }
}
