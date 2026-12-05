# 내 목소리 연결

Voicebox를 실행할 컴퓨터에서 공식 배포판을 설치하고 Qwen3‑TTS 1.7B Base 한국어 음성 복제 모델을 준비합니다. Voicebox HTTP 서버는 루프백에 바인딩합니다. 기본 앱 포트는 17493이며 변경한 경우 아래 환경 변수로 지정합니다.

- 설치 및 서버 문서 [Voicebox 공식 문서](https://github.com/jamiepine/voicebox)
- 한국어와 Apache 2.0 모델 가중치 [Qwen3-TTS-12Hz-1.7B-Base 모델 카드](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-Base)

동일한 컴퓨터에서 다음 환경 변수를 설정하고 Python 3.10 이상으로 `python3 voice/gateway.py`를 실행합니다.

| 실행 PC 환경 변수 | 값 |
|---|---|
| CHARL_VOICE_OWNER_ID | 내 목소리를 등록하고 사용할 찰 출판사 Supabase 사용자 UUID |
| CHARL_SUPABASE_PUBLISHABLE_KEY | 찰 출판사 Supabase 공개 클라이언트 키 |
| CHARL_VOICE_GATEWAY_SECRET | 32자 이상의 무작위 ASCII 비밀값 |
| CHARL_VOICE_DATA_DIR | 프로필 식별자를 보관할 영구 비공개 폴더 |
| CHARL_VOICEBOX_PORT | Voicebox 내부 포트, 기본 17493 |
| CHARL_VOICEBOX_API_KEY | Voicebox에 API 인증을 설정한 경우 해당 키 |

게이트웨이는 127.0.0.1:8753에서 실행됩니다. 관리 중인 HTTPS 역방향 프록시에서 정확한 `POST /voice` 경로만 이 포트로 연결합니다. 프록시가 요청 헤더를 전달해야 하며 Voicebox의 내부 포트는 외부에 열지 않습니다. Vercel 서버 환경 변수에 `CHARL_VOICE_GATEWAY_URL`과 같은 `CHARL_VOICE_GATEWAY_SECRET` 값을 설정합니다. 게이트웨이는 공유 비밀과 실제 Supabase 세션의 사용자 ID를 모두 확인합니다. 본인 녹음은 Voicebox 설정의 데이터 디렉터리에 보관됩니다.

제작실의 **내 목소리**에서 서버 상태를 확인하고 2MB 이하 WAV, MP3, M4A 녹음과 녹음에서 실제로 읽은 문장을 등록합니다. 250자까지 미리듣고, 2,000자까지 회차 또는 회차 일부를 MP3로 생성합니다. 생성한 MP3를 프로젝트에 저장하면 장면의 낭독·대사 음성 목록에 표시됩니다. 동기 요청은 55초 안에 끝나야 하므로 모델을 미리 준비하고 긴 원고는 짧은 구간으로 나누어 낭독합니다.
