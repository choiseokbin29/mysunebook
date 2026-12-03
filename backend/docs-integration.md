# 다음 단계 연결 계약 — 아직 구현하지 않은 모듈

## 제작 UI
- 영상 URL은 한 개의 문자열 필드. 프리셋은 이름·성격·배경·문체와 speaker 표로 편집.
- 프리셋 로컬 저장/회원 DB 저장 선택, 이전 요약 필드 별도 제공.
- 생성 시작 시 Google로 영상 URL·프리셋·이전 요약이 전달됨을 표시.
- 요청 중 버튼 중복 클릭 방지, AbortController로 취소, 429/422/504 오류 각각 안내.
- 응답을 받으면 본문 미리보기·speaker별 대본을 표시하고 다음 요약을 저장할 선택 제공.
- API 접근 토큰이나 Gemini 키는 브라우저 저장소에 보관하지 않고 서버 간 프록시에서 사용.

## 기존 제작실과 이북 내보내기
`episode_title` → 회차 제목, `ebook_markdown` → 본문으로 연결합니다. 기존 `core.js`의 `bookHTML`/`epub` 내보내기를 재사용할 수 있습니다. TXT 내보내기는 UTF-8 Blob으로 제목과 본문을 저장합니다. 원클릭 UI 연결은 후속 작업이며 현재 백엔드는 JSON만 반환합니다. 출판 플랫폼별 메타데이터/EPUB 검수는 별도 점검합니다.

## MP3 TTS와 동기화
Web Speech API는 기기의 실시간 낭독 기능이며 **MP3 파일 생성 API가 아닙니다.** MP3 소장을 제공하려면 서버 TTS 엔진/오픈소스 TTS 서비스 또는 파일 출력이 되는 상용 TTS를 사용해야 합니다.

다음 파이프라인을 연결합니다.
1. `tts_script` 배열의 index와 speaker를 고정.
2. 서버의 speaker→voice_id 매핑으로 각 구간을 합성.
3. 합성 파일의 실제 재생 길이를 측정하고 필요 시 MP3로 인코딩.
4. 구간 합성 오디오를 이어 붙인 뒤 최종 오디오의 경계 시간을 확인.
5. 최종 MP3와 `[{index,speaker,text,start_ms,end_ms}]` 타임라인 저장.
6. 독립 플레이어는 HTMLAudioElement의 currentTime/timeupdate/seeked 이벤트로 현재 구간을 찾고 강조·스크롤.
7. seek 후에도 현재 시간으로 다시 매칭하며 문장을 타이머만으로 추정하지 않음.

예정 인터페이스:
```js
const player = mountAudiobookPlayer(container, {
  audioUrl: '/signed-audio-url.mp3',
  segments: [{index:0,speaker:'narrator',text:'본문',start_ms:0,end_ms:2400}],
  autoScroll: true
});
// player.destroy(): 이벤트·오디오 리소스 해제
```

이 인터페이스는 설계 계약이며 구현된 플레이어가 아닙니다. TTS 제공자는 아직 선택하지 않았고 음성 API 키를 요구하지 않습니다. 별도 합성 엔진 없이 MP3가 만들어진다고 표시하지 않습니다.
