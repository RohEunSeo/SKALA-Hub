// 파일 모음 탭의 한 줄 - 정보 공유 글에 붙은 문서(이미지·영상 제외)
package com.skalahub.dto;

import java.time.Instant;

public record FileListItemDto(
        long id,
        String name,
        String mimetype,
        String kind,
        long sizeBytes,
        long postId,
        String postTitle,
        String userName,
        Instant postCreatedAt,
        String downloadUrl) {
}
