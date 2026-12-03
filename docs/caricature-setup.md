# 사진 캐리커처 생성 연결

Vercel Node 함수 `/api/caricature`와 제작실 3단계의 사진·스타일·동의·생성·적용 UI.
Google Gemini 이미지 편집: https://aistudio.google.com/docs/image-generation
사진은 클라이언트에서 JPEG로 축소 후 전송. 서버는 파일/DB에 기록하지 않고 요청·응답 본문을 로그에 남기지 않음. 공급자 처리 정책은 별도 적용. 결과는 선택 적용 시 브라우저 프로젝트에 저장되고 HTML/EPUB로 포함.

환경변수:
- GEMINI_API_KEY: 서버 전용 유효 키. NEXT_PUBLIC 등의 공개 접두사 사용 금지.
- GEMINI_IMAGE_MODEL: 기본 gemini-nano-banana-2.1; 지원 모델로 변경 가능.
- CARICATURE_PRICE_NOTICE: 고객에게 보여줄 실제 비용 정책. 결제 모듈은 없음. 유료 고객 결제를 처리한 것처럼 표시하면 안 됨.
- CARICATURE_ENABLED: 위 설정 및 공급자 결제/쿼터 확인 후 true.

공개 활성화 전 Vercel Firewall에서 `/api/caricature` POST의 분산 요청 제한과 사업자 예산 상한 설정. 코드의 프로세스별 시간당 3회 제한은 다중 인스턴스 전체 할당량을 보장하지 않는다. 회원 인증은 현재 미연결이므로 무제한 공개 활성화 금지.

키 없는 상태에서도 사진 선택, 네 스타일, 결과 업로드, 표지/프로필 적용은 가능. 생성 버튼은 비활성 상태와 사유를 표시. API 연결 전 필터 이미지를 AI 생성 결과로 표시하지 않는다.
