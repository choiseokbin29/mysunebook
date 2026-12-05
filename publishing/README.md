# 찰 출판사 공식 유튜브 채널 연결

찰 출판사 공식 유튜브 채널을 사용할 Google 계정에서 YouTube Data API v3가 활성화된 OAuth 클라이언트를 준비합니다. 채널 조회와 업로드 권한으로 해당 채널에 동의합니다.

- `https://www.googleapis.com/auth/youtube.readonly`
- `https://www.googleapis.com/auth/youtube.upload`

Google의 OAuth 승인 코드 요청에는 `access_type=offline`을 사용하고, 반환받은 코드를 서버에서 토큰으로 교환해 refresh token을 발급받습니다. 승인 화면에서 찰 출판사 채널을 선택합니다. OAuth 클라이언트, 토큰, Supabase 비밀 키는 Vercel 서버 환경 변수에만 저장합니다.

| 환경 변수 | 값 |
|---|---|
| CHARL_YOUTUBE_OWNER_ID | 업로드를 승인할 Supabase 사용자 UUID |
| CHARL_YOUTUBE_CHANNEL_ID | 공식 YouTube 채널 ID (`UC…`) |
| CHARL_YOUTUBE_CLIENT_ID | Google OAuth 클라이언트 ID |
| CHARL_YOUTUBE_CLIENT_SECRET | Google OAuth 클라이언트 비밀값 |
| CHARL_YOUTUBE_REFRESH_TOKEN | 공식 채널로 승인한 refresh token |
| CHARL_SUPABASE_PUBLISHABLE_KEY | 찰 출판사의 Supabase 공개 클라이언트 키 |
| CHARL_YOUTUBE_SUPABASE_SECRET_KEY | 게시 기록 관리용 Supabase 서버 전용 비밀 키 |

환경 변수를 추가하고 다시 배포한 후, 영상 제작실에서 공식 채널 연결을 확인합니다. 첫 시험은 제작 자료실의 MP4를 **비공개**로 올리고 유튜브 스튜디오에서 재생과 썸네일을 확인합니다. 비교할 이미지는 같은 프로젝트에 JPEG/PNG로 올리며 최대 2MB입니다.

API 프로젝트의 감사 상태에 따라 요청한 공개 범위가 비공개로 제한될 수 있습니다. 출판사 화면은 유튜브가 반환한 공개 범위를 표시합니다. 업로드 완료 여부를 확인할 수 없으면 이 화면에서 같은 파일의 중복 업로드가 차단됩니다. 유튜브 스튜디오에서 해당 제목의 업로드를 확인한 뒤 운영자가 게시 기록을 대조합니다.

- [OAuth 서버 애플리케이션과 오프라인 접근](https://developers.google.com/identity/protocols/oauth2/web-server)
- [YouTube 영상 업로드](https://developers.google.com/youtube/data/reference/rest/v3/videos/insert)
- [YouTube 맞춤 썸네일](https://developers.google.com/youtube/v3/docs/thumbnails/set)
