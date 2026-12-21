// 4층 공지 채널에서 복사한 글의 열람 권한.
// 2026-12-21부터 전체 공개(FOURTH_FLOOR_PUBLIC). 다시 4층(1~5반) 교육생과 관리자만 보게 하려면 false로.
// 목록·검색·상세·저장한 글·첨부파일이 모두 이 한 곳을 거친다
package com.skalahub.service;

import com.skalahub.entity.Post;
import com.skalahub.repository.UserRepository;
import com.skalahub.util.CampusResolver;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

@Component
public class AdviceAccess {

    private static final boolean FOURTH_FLOOR_PUBLIC = true;

    private final UserRepository userRepository;

    public AdviceAccess(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    public boolean canViewFourthFloor() {
        if (FOURTH_FLOOR_PUBLIC) {
            return true;
        }
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated()) {
            return false;
        }
        if (auth.getAuthorities().stream().anyMatch(a -> a.getAuthority().equals("ROLE_ADMIN"))) {
            return true;
        }
        return userRepository
                .findById(auth.getName())
                .map(user -> "4층".equals(CampusResolver.resolveFloor(user.getClassNum())))
                .orElse(false);
    }

    public boolean canView(Post post) {
        return !Post.FOURTH_FLOOR_CHANNEL_ID.equals(post.getSourceChannelId()) || canViewFourthFloor();
    }
}
