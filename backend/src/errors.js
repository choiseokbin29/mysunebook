export class AppError extends Error {
  constructor(status, code, message, details) { super(message); this.status = status; this.code = code; this.details = details; }
}
export function providerError(error) {
  if (error instanceof AppError) return error;
  if (error?.name === 'AbortError' || error?.name === 'TimeoutError') return new AppError(504, 'GENERATION_TIMEOUT', '생성 시간이 초과되었거나 요청이 취소되었습니다.');
  const status = Number(error?.status ?? error?.code);
  if (status === 429) return new AppError(429, 'GEMINI_QUOTA_EXCEEDED', 'Gemini 할당량을 초과했습니다. 잠시 후 다시 시도하거나 계정의 모델별 한도를 확인하세요.');
  if (status === 503) return new AppError(503, 'GEMINI_OVERLOADED', 'Gemini 모델이 일시적으로 혼잡합니다. 잠시 후 다시 시도하거나 다른 허용 모델을 선택하세요.');
  if (status === 404) return new AppError(502, 'GEMINI_MODEL_UNAVAILABLE', '선택한 Gemini 모델을 사용할 수 없습니다. 모델 설정과 계정 접근 권한을 확인하세요.');
  if (status === 400) return new AppError(422, 'VIDEO_OR_REQUEST_UNSUPPORTED', '영상 또는 요청을 Gemini가 처리하지 못했습니다. 공개 영상 여부·접근 제한·길이와 모델 지원을 확인하세요.');
  if (status === 401 || status === 403) return new AppError(502, 'GEMINI_CREDENTIAL_ERROR', '서버의 Gemini API 키·권한·지역 설정을 확인하세요.');
  return new AppError(502, 'GEMINI_UPSTREAM_ERROR', 'Gemini 처리 중 오류가 발생했습니다. 요청 ID와 서버 설정을 확인하세요.');
}
