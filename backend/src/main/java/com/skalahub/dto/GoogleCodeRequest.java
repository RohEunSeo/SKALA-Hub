// 구글 계정 연동/로그인 - 프론트가 구글에서 받은 인가 코드
// redirectUri: 팝업(Google Identity Services)이면 비움, 팝업이 막힌 사람용 "이동했다가 돌아오기" 방식이면 돌아온 주소
package com.skalahub.dto;

public record GoogleCodeRequest(String code, String redirectUri) {
}
