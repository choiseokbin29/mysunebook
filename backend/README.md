# 마이선 · YouTube → 웹소설 핵심 백엔드

Node.js 22+ / Express / 공식 `@google/genai` 3.7.0 / Zod. 기존 제작실과 분리된 실행 단위입니다. `yt-dlp`, 영상 다운로드, 자막 스크래핑을 사용하지 않습니다.

## 현재 구현 범위

- `POST /api/episodes/adapt`: 영상 URL 1개와 프리셋·이전 요약을 입력받아 정확히 4개 필드의 JSON을 반환합니다.
- `GET /api/models`: API 키 계정에서 허용 모델이 보이는지 확인합니다. 무료 잔여량 조회는 아닙니다.
- `GET /health`: 서버 상태와 API 키 설정 유무를 확인합니다. 외부 모델 요청은 하지 않습니다.
- 공식 SDK의 `models.generateContent()` + `fileData.fileUri` + `responseJsonSchema`.
- 서버 .env 기본 모델 또는 요청별 model 선택. 기본 `gemini-3.8-flash`, 허용 `gemini-3.8-flash,gemini-4-hydrogen`.
- 프리셋을 매 요청 systemInstruction에 주입. 이전 요약은 별도 자료로 전달.
- 길이·스키마·요약 문장 수·speaker·본문/낭독 대본 순서 검증. 실패 시 텍스트만 1회 보정. 잘린 출력은 실패 응답.
- 요청당 영상은 정확히 하나입니다. 보정 요청에는 영상 URL을 다시 첨부하지 않습니다.
- API 키가 없거나 영상에 접근할 수 없는 상황을 성공한 것으로 가장하지 않습니다.

**이 배치에서는 핵심 백엔드만 구현했습니다. URL 입력 UI·프리셋 저장 UI·API 결과를 기존 다운로드와 연결하기·TTS 플레이어·MP3 합성은 다음 작업입니다. 기존 텍스트 제작실의 HTML/EPUB 내보내기는 별도로 유지됩니다.**

## 폴더

```text
mysunebook/
├── index.html / app.js / core.js   # 기존 텍스트 출판 제작실
└── backend/
    ├── package.json / package-lock.json
    ├── .env.example / .gitignore
    ├── examples/adapt-request.json
    ├── src/
    │   ├── server.js                # 로컬 서버 실행
    │   ├── app.js                   # API 라우팅·요청 ID·오류 응답
    │   ├── errors.js
    │   ├── check-models.js
    │   ├── config/env.js            # 환경변수·허용 모델
    │   ├── schemas/episode.js       # URL·입출력 JSON·품질 검증
    │   ├── prompts/adaptation.js    # 프리셋·이전 회차 주입
    │   ├── services/gemini.js       # SDK 호출·1회 보정
    │   └── middleware/access.js     # 접근 토큰·동시 생성·분당 제한
    ├── tests/backend.test.js
    └── docs-integration.md          # 이북·TTS 후속 연결 계약
```

## 설치·실행

```bash
cd backend
npm ci
cp .env.example .env
# .env의 GEMINI_API_KEY를 서버에서만 설정
npm run check:models
npm test
npm start
```

`http://127.0.0.1:8787`에서 실행합니다. `.env`는 backend 디렉터리에서 읽습니다. 다른 폴더에서 실행해도 경로가 바뀌지 않습니다. API 키는 Git·프런트엔드·생성 파일·로그에 넣지 않습니다.

## 실제 각색 호출

`examples/adapt-request.json`의 영상 URL·프리셋을 원하는 값으로 수정합니다. 예시 URL은 Google 문서의 공개 샘플이며 제작할 영상은 사용자가 선택해야 합니다.

```bash
curl http://127.0.0.1:8787/api/episodes/adapt \
  -H 'Content-Type: application/json' \
  --data-binary @examples/adapt-request.json \
  --output episode.json
```

API 접근 토큰을 설정했다면 서버 간 호출에 `Authorization: Bearer <API_ACCESS_TOKEN>` 헤더를 추가합니다. 이 토큰도 공개 JavaScript에 넣지 않습니다.

성공 응답은 아래 형식이며 실제 본문은 공백 포함 4,000~5,000자입니다.

```json
{
  "episode_title": "회차 제목",
  "summary_for_next": "첫 문장.\n둘째 문장.\n셋째 문장.",
  "ebook_markdown": "제목을 제외한 완성 본문…",
  "tts_script": [
    { "speaker": "narrator", "text": "지문…" },
    { "speaker": "character_1", "text": "“대사…”" }
  ]
}
```

`X-Gemini-Model`, `X-Manuscript-Characters`, `X-Generation-Attempts` 응답 헤더로 모델·문자 수·보정 여부를 확인합니다. 응답 JSON 본문에 메타데이터를 추가하지 않습니다.

### 프리셋 규칙

- 필수: `protagonist_name`, `personality`, `background`, `writing_style`.
- `characters`: 선택. `character_1`은 주인공에 사용하며 명시적인 표가 있으면 그 이름을 사용합니다. 다른 인물을 발화자로 쓰려면 표에 `character_2` 등으로 추가합니다.
- 다음 회차 요청에서는 응답의 `summary_for_next`를 `previous_summary`에 넣습니다.
- 프리셋은 요청마다 보내는 JSON 자료입니다. 이 서버는 고객 파일이나 프리셋을 디스크에 저장하지 않습니다. 저장 UI·회원별 DB는 후속 단계입니다.

### 검증·비용

- 문자 수는 Unicode code point 기준이며 본문의 내부 공백·줄바꿈을 포함합니다. 앞뒤 공백은 제거합니다.
- 요약은 `Intl.Segmenter('ko')`로 3문장인지 검사합니다.
- `tts_script[*].text`를 합친 결과와 본문을 NFC 정규화하고 공백만 제거하여 비교합니다. 낭독 순서·문구 누락을 검출합니다. 본문은 문단형 Markdown으로 제한하여 마크업을 읽는 문제를 피합니다.
- 기본 최대 출력 16,384 토큰. 본문과 낭독 대본이 함께 출력되므로 짧은 출력 한도를 사용하지 마세요.
- 검증 실패 보정은 추가 생성 1회이며 API 사용량이 추가됩니다. `GEMINI_REPAIR_ATTEMPTS=0`으로 끌 수 있습니다.
- 429/권한/안전/모델 오류를 자동 재시도하거나 다른 유료 모델로 전환하지 않습니다. SDK HTTP 재시도도 1회 시도(재시도 없음)입니다.
- Free Tier는 모델·프로젝트·지역별 제한이 있습니다. 무료 무제한 또는 항상 성공을 보장하지 않습니다. 영상 지원은 preview이며 정책·한도가 바뀔 수 있습니다.
- 공개 URL 형식 검사로 실제 공개 여부를 판정할 수 없습니다. 비공개·일부공개·연령/지역 제한·삭제 영상 등은 Gemini에서 실패할 수 있습니다. 서버는 영상을 직접 확인하거나 내려받지 않습니다.
- 소설의 독창성·원본과의 실질적 유사성은 자동 검증만으로 보장하지 않습니다. 본인 영상·이용 가능한 자료를 선택하고 출판 전 원고를 검토하세요.

### 오류

| HTTP | code | 의미 |
|---|---|---|
|400|INVALID_REQUEST / MODEL_NOT_ALLOWED|URL·프리셋·허용 모델 확인|
|401|UNAUTHORIZED|백엔드 접근 토큰 누락/오류|
|413|BODY_TOO_LARGE|요청 본문 128KB 초과|
|422|VIDEO_OR_REQUEST_UNSUPPORTED / GENERATION_BLOCKED|영상 접근·모델 입력 제한 또는 생성 제한|
|429|GEMINI_QUOTA_EXCEEDED / SERVER_BUSY|공급자 할당량 또는 서버 한도|
|502|GEMINI_CREDENTIAL_ERROR / GEMINI_MODEL_UNAVAILABLE|서버 키·계정·모델 설정|
|502|INVALID_GENERATION / GENERATION_TRUNCATED|생성 구조·분량·일치 검증 실패 또는 잘린 응답|
|503|GEMINI_NOT_CONFIGURED|서버 키 미설정|
|503|GEMINI_OVERLOADED|Google 모델 일시 과부하|
|504|GENERATION_TIMEOUT|제한 시간 또는 연결 취소|

공급자 오류 원문·키·프롬프트·원고를 오류 응답에 노출하지 않습니다. 화면에서는 `request_id`와 친절한 메시지를 표시하면 됩니다.

## 배포 위치

현재 Vercel 정적 제작실과 이 Express 프로세스는 실행 방식이 다릅니다. `backend/`를 서버나 컨테이너에서 Node 프로세스로 실행하거나, 다음 단계에서 인증된 서버리스 API/작업 큐로 변환해야 합니다. 정적 파일 배포만으로 Express 서버가 실행되지는 않습니다. 긴 영상은 호스팅의 함수 시간 제한을 고려해야 합니다.

외부 바인딩에는 32자 이상의 접근 토큰이 필수입니다. 로컬 기본값에서는 외부 접속을 받지 않습니다. 생성 제한은 단일 프로세스 메모리 기준입니다. 다중 서버에서는 로그인·사용자별 할당량·공유 저장소 기반 제한과 작업 큐를 연결하세요. CORS 전체 허용을 설정하지 않았습니다. 브라우저는 같은 출처의 인증된 프록시로 요청하도록 연결하는 것이 다음 단계입니다.

## 검증 상태

`npm test`는 네트워크 없는 단위/HTTP 테스트와 실제 SDK → 로컬 모의 공급자 전송 테스트를 포함합니다. 이 테스트는 Google에 영상 생성 요청을 보내지 않으며 실제 API 성공을 뜻하지 않습니다. 실제 키와 선택된 영상으로 별도 검증해야 합니다.

## 참고한 공식 문서 (2026-12-03 확인)
- https://ai.google.dev/gemini-api/docs/video-understanding
- https://googleapis.github.io/js-genai/release_docs/interfaces/types.GenerateContentConfig.html
- https://ai.google.dev/gemini-api/docs/structured-output
- https://ai.google.dev/gemini-api/docs/pricing
- https://github.com/googleapis/js-genai
