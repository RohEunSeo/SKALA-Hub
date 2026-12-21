// 슬랙 파일 ID → 우리 Storage에 옮겨 둔 파일(post_files.id) 찾기.
// posts.files(슬랙 원본 JSON)는 동기화 때 다시 써지므로, 거기에 우리 ID를 적지 않고 슬랙 파일 ID로 이 표를 찾는다.
// 행이 수백 개뿐이라 통째로 메모리에 들고 10분마다 새로 읽는다 (글 목록마다 DB를 또 묻지 않으려고).
//
// 보관함(Storage)이 실제로 열리는지도 같이 확인한다. 접속 값이 없거나 틀려서 열리지 않으면 옮겨 둔 파일이 없는 것처럼 굴어,
// 사진·파일이 깨지지 않고 예전 방식(슬랙 프록시)으로 돌아가게 한다. 이유는 storageStatus()로 /api/health에 보인다.
package com.skalahub.service;

import java.util.HashMap;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

@Component
public class PostFileIndex {

    private static final Logger log = LoggerFactory.getLogger(PostFileIndex.class);
    private static final long REFRESH_MS = 10 * 60 * 1000L;
    // 보관함이 안 열릴 때는 값을 고친 직후를 빨리 알아차리도록 더 자주 다시 확인한다
    private static final long RETRY_MS = 60 * 1000L;
    private static final String BUCKET = "post-files";

    private final JdbcTemplate jdbcTemplate;
    private final RestClient restClient = RestClient.create();
    private final String supabaseUrl;
    private final String serviceRoleKey;
    private volatile Map<String, Long> byFileId = Map.of();
    private volatile long loadedAt = 0;
    private volatile long nextCheckMs = REFRESH_MS;
    private volatile String storageStatus = "not-checked";

    public PostFileIndex(
            JdbcTemplate jdbcTemplate,
            @Value("${supabase.url:}") String supabaseUrl,
            @Value("${supabase.service-role-key:}") String serviceRoleKey) {
        this.jdbcTemplate = jdbcTemplate;
        this.supabaseUrl = cleanEnv(supabaseUrl).replaceAll("/+$", "");
        this.serviceRoleKey = cleanEnv(serviceRoleKey);
    }

    /** 환경변수를 복사해 붙일 때 딸려 오기 쉬운 눈에 안 보이는 글자(줄바꿈·공백·따옴표)를 지운다.
     *  HTTP 헤더·주소에 줄바꿈이 있으면 JDK가 IllegalArgumentException으로 거절하기 때문 (PostFileController도 같이 쓴다) */
    public static String cleanEnv(String value) {
        return value == null ? "" : value.replaceAll("[\\s\"']", "");
    }

    /** 옮겨 둔 파일이면 post_files.id, 아니면 null (보관함이 안 열리면 항상 null → 슬랙 프록시 방식) */
    public Long find(String slackFileId) {
        if (slackFileId == null) {
            return null;
        }
        refreshIfStale();
        return byFileId.get(slackFileId);
    }

    /** /api/health에 보여 줄 보관함 상태: ok | not-configured | failed:<이유> (이유에는 비밀값이 없다) */
    public String storageStatus() {
        refreshIfStale();
        return storageStatus;
    }

    private void refreshIfStale() {
        if (System.currentTimeMillis() - loadedAt > nextCheckMs) {
            refresh();
        }
    }

    private synchronized void refresh() {
        if (System.currentTimeMillis() - loadedAt <= nextCheckMs) {
            return;
        }
        String status = probeStorage();
        Map<String, Long> next = new HashMap<>();
        if ("ok".equals(status)) {
            jdbcTemplate.query("SELECT slack_file_id, id FROM post_files", rs -> {
                next.put(rs.getString(1), rs.getLong(2));
            });
        }
        byFileId = next;
        storageStatus = status;
        loadedAt = System.currentTimeMillis();
        nextCheckMs = "ok".equals(status) ? REFRESH_MS : RETRY_MS;
    }

    // 보관함 정보를 service_role 키로 한 번 읽어 본다 - 접속 값이 맞는지 확인하는 용도
    private String probeStorage() {
        if (supabaseUrl.isBlank() || serviceRoleKey.isBlank()) {
            return "not-configured";
        }
        try {
            restClient
                    .get()
                    .uri(supabaseUrl + "/storage/v1/bucket/" + BUCKET)
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + serviceRoleKey)
                    .header("apikey", serviceRoleKey)
                    .retrieve()
                    .toBodilessEntity();
            return "ok";
        } catch (RestClientResponseException e) {
            log.warn("Storage 접속 확인 실패: HTTP {}", e.getStatusCode().value());
            return "failed:http-" + e.getStatusCode().value();
        } catch (Exception e) {
            log.warn("Storage 접속 확인 실패: {}", e.getClass().getSimpleName());
            return "failed:" + e.getClass().getSimpleName();
        }
    }
}
