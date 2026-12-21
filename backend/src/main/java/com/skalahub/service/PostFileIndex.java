// 슬랙 파일 ID → 우리 Storage에 옮겨 둔 파일(post_files.id) 찾기.
// posts.files(슬랙 원본 JSON)는 동기화 때 다시 써지므로, 거기에 우리 ID를 적지 않고 슬랙 파일 ID로 이 표를 찾는다.
// 행이 수백 개뿐이라 통째로 메모리에 들고 10분마다 새로 읽는다 (글 목록마다 DB를 또 묻지 않으려고).
package com.skalahub.service;

import java.util.HashMap;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
public class PostFileIndex {

    private static final long REFRESH_MS = 10 * 60 * 1000L;

    private final JdbcTemplate jdbcTemplate;
    // Storage 접속 값이 서버에 없으면 옮겨 둔 파일도 내려줄 수 없으므로 없는 것처럼 굴어 예전 방식(슬랙 프록시)으로 돌아간다
    private final boolean storageConfigured;
    private volatile Map<String, Long> byFileId = Map.of();
    private volatile long loadedAt = 0;

    public PostFileIndex(
            JdbcTemplate jdbcTemplate,
            @Value("${supabase.url:}") String supabaseUrl,
            @Value("${supabase.service-role-key:}") String serviceRoleKey) {
        this.jdbcTemplate = jdbcTemplate;
        this.storageConfigured = !supabaseUrl.isBlank() && !serviceRoleKey.isBlank();
    }

    /** 옮겨 둔 파일이면 post_files.id, 아니면 null */
    public Long find(String slackFileId) {
        if (slackFileId == null || !storageConfigured) {
            return null;
        }
        if (System.currentTimeMillis() - loadedAt > REFRESH_MS) {
            refresh();
        }
        return byFileId.get(slackFileId);
    }

    private synchronized void refresh() {
        if (System.currentTimeMillis() - loadedAt <= REFRESH_MS) {
            return;
        }
        Map<String, Long> next = new HashMap<>();
        jdbcTemplate.query("SELECT slack_file_id, id FROM post_files", rs -> {
            next.put(rs.getString(1), rs.getLong(2));
        });
        byFileId = next;
        loadedAt = System.currentTimeMillis();
    }
}
