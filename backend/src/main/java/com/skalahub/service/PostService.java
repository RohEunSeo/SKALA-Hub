// 피드 게시글 조회 (검색/필터/매핑)
package com.skalahub.service;

import com.skalahub.dto.FileAttachmentDto;
import com.skalahub.dto.LinkPreviewDto;
import com.skalahub.dto.PostPageResponse;
import com.skalahub.dto.PostResponse;
import com.skalahub.dto.ReplyResponse;
import com.skalahub.entity.LinkPreview;
import com.skalahub.entity.Post;
import com.skalahub.entity.Reply;
import com.skalahub.entity.User;
import com.skalahub.repository.LinkPreviewRepository;
import com.skalahub.repository.PostRepository;
import com.skalahub.repository.ReplyRepository;
import com.skalahub.repository.UserRepository;
import com.skalahub.util.CampusResolver;
import com.skalahub.util.SlackLinkParser;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Service
public class PostService {

    private static final ZoneId ZONE = ZoneId.of("Asia/Seoul");
    private static final Set<String> VALID_SORTS = Set.of("latest", "popular", "oldest", "saved");
    // 링크 있는 게시글이 이 수를 넘을 일은 없다고 보고 잡은 넉넉한 상한(전체 채널 게시글 수보다 큼)
    private static final int LINKED_POSTS_FETCH_LIMIT = 5000;

    private final PostRepository postRepository;
    private final ReplyRepository replyRepository;
    private final UserRepository userRepository;
    private final LinkPreviewRepository linkPreviewRepository;
    private final AdviceAccess adviceAccess;
    private final PostFileIndex postFileIndex;
    private final JsonMapper jsonMapper = JsonMapper.builder().build();

    private final String channelId;
    private final String workspaceUrl;

    public PostService(
            PostRepository postRepository,
            ReplyRepository replyRepository,
            UserRepository userRepository,
            LinkPreviewRepository linkPreviewRepository,
            AdviceAccess adviceAccess,
            PostFileIndex postFileIndex,
            @Value("${slack.channel-id}") String channelId,
            @Value("${slack.workspace-url}") String workspaceUrl) {
        this.postRepository = postRepository;
        this.replyRepository = replyRepository;
        this.userRepository = userRepository;
        this.linkPreviewRepository = linkPreviewRepository;
        this.adviceAccess = adviceAccess;
        this.postFileIndex = postFileIndex;
        this.channelId = channelId;
        this.workspaceUrl = workspaceUrl;
    }

    public PostPageResponse search(
            String category,
            String tag,
            String keyword,
            String author,
            String date,
            String campus,
            Boolean hasLink,
            String sort,
            boolean advice,
            String channel,
            int page,
            int size) {
        Page<Post> result =
                searchPosts(category, tag, keyword, author, date, campus, hasLink, sort, advice, channel, page, size);
        return wrapPage(result);
    }

    // 링크 모음 탭 그룹핑(LinkService)용 - 같은 필터로 "링크 있는 게시글" 전체를 페이지네이션 없이 가져옴.
    // URL 기준 그룹이 게시글 페이지 경계와 맞지 않아, 그룹을 정확히 합치려면 필터에 맞는 게시글을 전부 모은 뒤
    // 거기서 그룹을 만들어야 함(그룹 단위 페이지네이션은 LinkService가 그 뒤에 따로 적용)
    public List<Post> findLinkedPosts(String category, String tag, String keyword, String author, String date, String campus, String sort) {
        return searchPosts(category, tag, keyword, author, date, campus, true, sort, false, null, 0, LINKED_POSTS_FETCH_LIMIT)
                .getContent();
    }

    private Page<Post> searchPosts(
            String category,
            String tag,
            String keyword,
            String author,
            String date,
            String campus,
            Boolean hasLink,
            String sort,
            boolean advice,
            String channel,
            int page,
            int size) {
        LocalDateTime[] range = resolveDateRange(date);
        boolean campusActive = campus != null && !campus.isBlank();
        List<String> campusSlackIds = resolveCampusSlackIds(campus, campusActive);

        return postRepository.search(
                blankToNull(category),
                blankToNull(tag),
                blankToNull(keyword),
                blankToNull(author),
                range[0],
                range[1],
                campusActive,
                campusSlackIds,
                hasLink,
                normalizeSort(sort),
                advice,
                blankToNull(channel),
                adviceAccess.canViewFourthFloor(),
                PageRequest.of(page, size));
    }

    private List<String> resolveCampusSlackIds(String campus, boolean campusActive) {
        if (!campusActive) {
            return List.of("__unused__");
        }
        List<String> campusSlackIds = userRepository.findAll().stream()
                .filter(u -> campus.equals(CampusResolver.resolveFloor(u.getClassNum())))
                .map(User::getSlackId)
                .toList();
        return campusSlackIds.isEmpty() ? List.of("__no_match__") : campusSlackIds;
    }

    private String normalizeSort(String sort) {
        return VALID_SORTS.contains(sort) ? sort : "latest";
    }

    // Home/MyPage 등 다른 화면에서도 같은 매핑 로직을 재사용하기 위한 공개 메서드
    public PostPageResponse wrapPage(Page<Post> result) {
        List<PostResponse> content = toResponses(result.getContent());
        return new PostPageResponse(
                content,
                result.getNumber(),
                result.getSize(),
                result.getTotalElements(),
                result.getTotalPages(),
                postRepository.findLastSyncedAt());
    }

    public PostResponse getPost(Long id) {
        Post post = postRepository
                .findById(id)
                .filter(p -> !Boolean.TRUE.equals(p.getIsDeleted()))
                .filter(adviceAccess::canView)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "게시글을 찾을 수 없습니다"));
        return toResponse(post);
    }

    // 게시글 작성자 본인 또는 관리자만 AI 제목을 직접 고쳐 쓸 수 있음 - 작성자가 아니고 관리자 권한도
    // 없으면 403. 저장된 값이 null이 아니게 되므로 이후 동기화가 자동으로 덮어쓰지 않음
    // (SlackSyncService.upsertPost()는 ai_title이 null일 때만 재생성을 트리거함)
    @Transactional
    public PostResponse updateAiTitle(Long postId, String newTitle, Authentication auth) {
        Post post = postRepository
                .findById(postId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "게시글을 찾을 수 없습니다"));

        boolean isAdmin = auth.getAuthorities().stream()
                .anyMatch(authority -> authority.getAuthority().equals("ROLE_ADMIN"));
        boolean isOwner = post.getUserSlackId() != null && post.getUserSlackId().equals(auth.getName());
        if (!isAdmin && !isOwner) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "본인 게시글만 수정할 수 있습니다");
        }

        String trimmed = newTitle == null ? "" : newTitle.trim();
        if (trimmed.length() < 2 || trimmed.length() > 60) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "제목은 2~60자로 입력해주세요");
        }

        post.setAiTitle(trimmed);
        post = postRepository.save(post);
        return toResponse(post);
    }

    // 존재 확인 쿼리를 따로 두지 않고 바로 조회 - 프론트에서 이미 로드된 게시글에 대해서만 호출되므로
    // 없는 postId가 들어올 일이 없고, DB가 원격(Supabase)이라 왕복 쿼리를 하나라도 줄이는 게 체감 속도에 큼
    public List<ReplyResponse> getReplies(Long postId) {
        return replyRepository.findByPost_IdOrderByCreatedAtAsc(postId).stream()
                .map(this::toReplyResponse)
                .toList();
    }

    private ReplyResponse toReplyResponse(Reply reply) {
        return new ReplyResponse(
                reply.getId(),
                reply.getUserName(),
                reply.getUserAvatarUrl(),
                reply.getContent(),
                reply.getCreatedAt());
    }

    // Home 순위보드 등 다른 서비스에서도 재사용 - 게시글 1건짜리 조회(상세 화면 등)용. 여러 건을 한 번에 변환할 땐
    // toResponses()를 써야 link_previews 조회가 게시글 수만큼 반복되지 않음
    public PostResponse toResponse(Post post) {
        List<LinkPreviewDto> attachments = parseAttachments(post.getAttachments());
        Map<String, LinkPreview> overrides = loadOverrides(collectLinkUrls(post.getContent(), attachments));
        List<LinkPreviewDto> links = parseLinks(post.getContent(), attachments, overrides);
        return buildResponse(post, attachments, links);
    }

    // 목록 화면(피드/링크 모음)용 - link_previews 오버라이드 조회를 게시글별로 반복하지 않고 전체 게시글의 URL을
    // 모아 한 번만 조회한다. 게시글이 많고 링크도 많은 링크 모음 탭에서 특히 중요(안 그러면 N+1로 매우 느려짐)
    public List<PostResponse> toResponses(List<Post> posts) {
        // 저장한 글·반응한 글처럼 검색 쿼리를 거치지 않는 목록에서도 4층 전용 글이 새지 않게 한 번 더 거름
        posts = posts.stream().filter(adviceAccess::canView).toList();
        List<List<LinkPreviewDto>> attachmentsList = new ArrayList<>(posts.size());
        Set<String> allUrls = new LinkedHashSet<>();
        for (Post post : posts) {
            List<LinkPreviewDto> attachments = parseAttachments(post.getAttachments());
            attachmentsList.add(attachments);
            allUrls.addAll(collectLinkUrls(post.getContent(), attachments));
        }
        Map<String, LinkPreview> overrides = loadOverrides(allUrls);

        List<PostResponse> result = new ArrayList<>(posts.size());
        for (int i = 0; i < posts.size(); i++) {
            Post post = posts.get(i);
            List<LinkPreviewDto> attachments = attachmentsList.get(i);
            List<LinkPreviewDto> links = parseLinks(post.getContent(), attachments, overrides);
            result.add(buildResponse(post, attachments, links));
        }
        return result;
    }

    // 관리자 "숨김" 갤러리 뷰 전용 - toResponses()와 똑같이 배치 조회하되, links를 parseLinks가 아니라
    // parseHiddenLinks로 채워서 "숨긴 링크만" 담긴 PostResponse 목록을 만든다(LinkService가 이걸로
    // 평소와 동일한 buildGroup() 조립 로직을 그대로 재사용해 같은 카드 UI를 그릴 수 있게 함)
    public List<PostResponse> toHiddenLinkResponses(List<Post> posts) {
        List<List<LinkPreviewDto>> attachmentsList = new ArrayList<>(posts.size());
        Set<String> allUrls = new LinkedHashSet<>();
        for (Post post : posts) {
            List<LinkPreviewDto> attachments = parseAttachments(post.getAttachments());
            attachmentsList.add(attachments);
            allUrls.addAll(collectLinkUrls(post.getContent(), attachments));
        }
        Map<String, LinkPreview> overrides = loadOverrides(allUrls);

        List<PostResponse> result = new ArrayList<>(posts.size());
        for (int i = 0; i < posts.size(); i++) {
            Post post = posts.get(i);
            List<LinkPreviewDto> attachments = attachmentsList.get(i);
            List<LinkPreviewDto> hiddenLinks = parseHiddenLinks(post.getContent(), attachments, overrides);
            result.add(buildResponse(post, attachments, hiddenLinks));
        }
        return result;
    }

    private PostResponse buildResponse(Post post, List<LinkPreviewDto> attachments, List<LinkPreviewDto> links) {
        return new PostResponse(
                post.getId(),
                post.getUserSlackId(),
                post.getUserName(),
                post.getUserAvatarUrl(),
                post.getIsInstructor(),
                post.getContent(),
                post.getAiTitle(),
                post.getCategory(),
                post.getTags(),
                post.getReactionCount(),
                post.getReplyCount(),
                post.getBookmarkCount(),
                post.getIsPinned(),
                post.getIsExcludedFromRanking(),
                post.getIsEdited(),
                post.getCreatedAt(),
                post.getPostNumber(),
                buildPermalink(post),
                attachments,
                parseFiles(post.getFiles()),
                links,
                post.isFromInfoChannel() ? null : post.getSourceChannelId());
    }

    private Set<String> collectLinkUrls(String content, List<LinkPreviewDto> attachments) {
        Set<String> urls = new LinkedHashSet<>();
        for (SlackLinkParser.SlackLink link : SlackLinkParser.extract(content)) {
            urls.add(link.url());
        }
        for (LinkPreviewDto attachment : attachments) {
            String url = attachment.fromUrl() != null ? attachment.fromUrl() : attachment.titleLink();
            if (url != null) {
                urls.add(url);
            }
        }
        return urls;
    }

    private Map<String, LinkPreview> loadOverrides(Set<String> urls) {
        if (urls.isEmpty()) {
            return Map.of();
        }
        Map<String, LinkPreview> overrides = new LinkedHashMap<>();
        linkPreviewRepository.findAllById(urls).forEach(lp -> overrides.put(lp.getUrl(), lp));
        return overrides;
    }

    private String buildPermalink(Post post) {
        String slackTs = post.getSlackTs();
        if (slackTs == null || slackTs.isBlank()) {
            return null;
        }
        return workspaceUrl + "/archives/" + (post.isFromInfoChannel() ? channelId : post.getSourceChannelId()) + "/p" + slackTs.replace(".", "");
    }

    private List<LinkPreviewDto> parseAttachments(String rawJson) {
        List<LinkPreviewDto> previews = new ArrayList<>();
        if (rawJson == null || rawJson.isBlank()) {
            return previews;
        }
        for (JsonNode node : jsonMapper.readTree(rawJson)) {
            previews.add(new LinkPreviewDto(
                    node.path("title").asString(null),
                    node.path("title_link").asString(node.path("from_url").asString(null)),
                    node.path("text").asString(null),
                    node.path("image_url").asString(node.path("thumb_url").asString(null)),
                    node.path("from_url").asString(null),
                    node.path("service_name").asString(null)));
        }
        return previews;
    }

    // 링크 모음 탭용 - 리치 미리보기(attachments) + 본문 텍스트 링크(<url|label>)를 URL 기준으로 합쳐서
    // 중복 없이 나열. 같은 URL이 attachments에 있으면 그걸, 없으면 link_previews 캐시(og:title/image)를,
    // 캐시도 없으면 라벨/URL만으로 카드를 만든다 - 단, 라벨이 "[", "]"처럼 기호뿐이면(실수로 걸린 링크) 제외.
    // 어느 경우든 관리자가 link_previews에 남긴 admin_title/hidden이 최종적으로 우선 적용됨
    private List<LinkPreviewDto> parseLinks(String content, List<LinkPreviewDto> attachments, Map<String, LinkPreview> overrides) {
        Map<String, LinkPreviewDto> richByUrl = new LinkedHashMap<>();
        for (LinkPreviewDto attachment : attachments) {
            String url = attachment.fromUrl() != null ? attachment.fromUrl() : attachment.titleLink();
            if (url != null) {
                richByUrl.put(url, attachment);
            }
        }

        List<LinkPreviewDto> links = new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();
        for (SlackLinkParser.SlackLink link : SlackLinkParser.extract(content)) {
            seen.add(link.url());
            LinkPreviewDto dto = buildLink(link.url(), link.label(), richByUrl.get(link.url()), overrides);
            if (dto != null) {
                links.add(dto);
            }
        }
        // 본문 정규식으로 못 찾은 attachment(예외 케이스)도 누락 없이 뒤에 추가
        for (LinkPreviewDto attachment : attachments) {
            String url = attachment.fromUrl() != null ? attachment.fromUrl() : attachment.titleLink();
            if (url == null || seen.add(url)) {
                LinkPreviewDto dto = buildLink(url, url, attachment, overrides);
                if (dto != null) {
                    links.add(dto);
                }
            }
        }
        return links;
    }

    // 관리자 "숨김" 갤러리 뷰 전용 - parseLinks()의 반대: hidden=true인 것만 남긴다. parseLinks()와 달리
    // 라벨이 기호뿐이어도(junk label) 걸러내지 않음 - 관리자는 정확히 뭘 숨겼는지 그대로 봐야 하기 때문
    private List<LinkPreviewDto> parseHiddenLinks(String content, List<LinkPreviewDto> attachments, Map<String, LinkPreview> overrides) {
        Map<String, LinkPreviewDto> richByUrl = new LinkedHashMap<>();
        for (LinkPreviewDto attachment : attachments) {
            String url = attachment.fromUrl() != null ? attachment.fromUrl() : attachment.titleLink();
            if (url != null) {
                richByUrl.put(url, attachment);
            }
        }

        List<LinkPreviewDto> hidden = new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();
        for (SlackLinkParser.SlackLink link : SlackLinkParser.extract(content)) {
            seen.add(link.url());
            LinkPreviewDto dto = buildHiddenLink(link.url(), link.label(), richByUrl.get(link.url()), overrides);
            if (dto != null) {
                hidden.add(dto);
            }
        }
        for (LinkPreviewDto attachment : attachments) {
            String url = attachment.fromUrl() != null ? attachment.fromUrl() : attachment.titleLink();
            if (url != null && seen.add(url)) {
                LinkPreviewDto dto = buildHiddenLink(url, url, attachment, overrides);
                if (dto != null) {
                    hidden.add(dto);
                }
            }
        }
        return hidden;
    }

    private LinkPreviewDto buildHiddenLink(String url, String label, LinkPreviewDto rich, Map<String, LinkPreview> overrides) {
        LinkPreview override = overrides.get(url);
        if (override == null || !Boolean.TRUE.equals(override.getHidden())) {
            return null;
        }
        LinkPreviewDto base = rich;
        if (base == null) {
            String title = override.getTitle() != null ? override.getTitle() : label;
            base = new LinkPreviewDto(title, url, null, override.getImageUrl(), url, override.getServiceName());
        }
        return applyAdminOverrides(base, override);
    }

    // rich(슬랙 리치 미리보기)가 있으면 그걸, 없으면 link_previews 자동 fetch 캐시(og:title/image)를,
    // 그마저 없으면 슬랙 라벨로 폴백(라벨마저 의미 없으면(기호뿐) null을 돌려줘서 목록에서 아예 빠지게 함).
    // 관리자가 link_previews에 직접 남긴 값(admin_title/admin_source)은 어느 경로든 마지막에 덮어씀 -
    // hidden이면 무조건 null (실제 이동 주소는 이 과정에서 절대 안 바뀜 - titleLink/fromUrl은 항상 원본 유지)
    // override는 호출부(toResponse/toResponses)가 미리 배치 조회해서 넘겨줌 - 여기서 개별 조회하면 게시글/링크
    // 수만큼 DB 왕복이 늘어나 N+1이 됨
    private LinkPreviewDto buildLink(String url, String label, LinkPreviewDto rich, Map<String, LinkPreview> overrides) {
        if (url == null) {
            return rich;
        }
        LinkPreview override = overrides.get(url);
        if (override != null && Boolean.TRUE.equals(override.getHidden())) {
            return null;
        }
        LinkPreviewDto base = resolveBaseLink(url, label, rich, override);
        return base != null ? applyAdminOverrides(base, override) : null;
    }

    private LinkPreviewDto resolveBaseLink(String url, String label, LinkPreviewDto rich, LinkPreview override) {
        if (rich != null) {
            // 슬랙 자체 언퍼널 당시엔 이미지가 없었지만(예: og:image가 나중에 추가된 경우) 이후
            // link_previews 자동 캐시가 이미지를 확보했다면 그걸로 보완 - 안 그러면 같은 URL을 공유하는
            // 게시글끼리 이미지 유무가 갈려서, 링크 모음 카드가 필터(대표 게시글이 바뀜)에 따라
            // 썸네일이 있다 없다 하는 문제가 생김
            if (rich.imageUrl() == null && override != null && override.getImageUrl() != null) {
                return new LinkPreviewDto(
                        rich.title(), rich.titleLink(), rich.text(), override.getImageUrl(), rich.fromUrl(), rich.serviceName());
            }
            return rich;
        }
        if (override != null && !Boolean.TRUE.equals(override.getFetchFailed()) && override.getTitle() != null) {
            return new LinkPreviewDto(
                    override.getTitle(), url, null, override.getImageUrl(), url, override.getServiceName());
        }
        if (override != null && override.getAdminTitle() != null) {
            return new LinkPreviewDto(override.getAdminTitle(), url, null, null, url, null);
        }
        if (SlackLinkParser.isJunkLabel(label)) {
            return null;
        }
        return new LinkPreviewDto(label, url, null, null, url, null);
    }

    // admin_title은 제목을, admin_source는 카드에 뜨는 출처(도메인) 텍스트(serviceName)를 덮어씀 -
    // 프론트 getLinkSource()가 serviceName을 최우선으로 쓰므로 이 필드만 바꾸면 화면 표시가 그대로 반영됨
    private LinkPreviewDto applyAdminOverrides(LinkPreviewDto dto, LinkPreview override) {
        if (override == null || (override.getAdminTitle() == null && override.getAdminSource() == null)) {
            return dto;
        }
        String title = override.getAdminTitle() != null ? override.getAdminTitle() : dto.title();
        String serviceName = override.getAdminSource() != null ? override.getAdminSource() : dto.serviceName();
        return new LinkPreviewDto(title, dto.titleLink(), dto.text(), dto.imageUrl(), dto.fromUrl(), serviceName);
    }

    private List<FileAttachmentDto> parseFiles(String rawJson) {
        List<FileAttachmentDto> files = new ArrayList<>();
        if (rawJson == null || rawJson.isBlank()) {
            return files;
        }
        for (JsonNode node : jsonMapper.readTree(rawJson)) {
            String mimetype = node.path("mimetype").asString("");
            boolean isImage = mimetype.startsWith("image/");
            String urlPrivate = node.path("url_private").asString(null);
            // 조언 글 첨부는 슬랙이 아니라 우리 DB(advice_files)에 있음 - 이미지가 아니어도 내려받을 수 있음
            String storedId = node.path("stored_id").asString(null);
            // 정보 공유 글 첨부는 Storage로 옮겨 둔 것(post_files)이 있으면 그걸로 - 슬랙 계정이 막혀도 열리고, 이미지가 아니어도 내려받을 수 있음
            Long postFileId = postFileIndex.find(node.path("id").asString(null));
            String proxyUrl = storedId != null
                    ? "/api/files/advice/" + storedId
                    : postFileId != null
                            ? "/api/files/post/" + postFileId
                            : isImage && urlPrivate != null ? buildProxyUrl(urlPrivate) : null;
            files.add(new FileAttachmentDto(
                    node.path("name").asString(node.path("title").asString("파일")),
                    node.path("filetype").asString(null),
                    mimetype,
                    isImage,
                    node.path("size").asLong(0) > 0 ? node.path("size").asLong() : null,
                    proxyUrl));
        }
        return files;
    }

    private String buildProxyUrl(String urlPrivate) {
        return "/api/files/proxy?url=" + URLEncoder.encode(urlPrivate, StandardCharsets.UTF_8);
    }

    private String blankToNull(String value) {
        return (value == null || value.isBlank()) ? null : value;
    }

    // date: "today"/"week"/"month"/"yyyy-MM" - 인식 불가하면 필터 없음 처리
    // Home 순위보드(이번주 필터)에서도 재사용하기 위해 public
    public LocalDateTime[] resolveDateRange(String date) {
        if (date == null || date.isBlank()) {
            return new LocalDateTime[] {null, null};
        }
        LocalDate today = LocalDate.now(ZONE);
        LocalDate from;
        LocalDate to;
        switch (date) {
            case "today" -> {
                from = today;
                to = today.plusDays(1);
            }
            case "week" -> {
                from = today.with(DayOfWeek.MONDAY);
                to = from.plusWeeks(1);
            }
            case "month" -> {
                from = today.withDayOfMonth(1);
                to = from.plusMonths(1);
            }
            default -> {
                try {
                    YearMonth ym = YearMonth.parse(date);
                    from = ym.atDay(1);
                    to = from.plusMonths(1);
                } catch (Exception e) {
                    return new LocalDateTime[] {null, null};
                }
            }
        }
        return new LocalDateTime[] {from.atStartOfDay(), to.atStartOfDay()};
    }
}
