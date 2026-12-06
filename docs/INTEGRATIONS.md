# 외부 연동 명세 초안
모의 응답으로 로컬 MVP를 먼저 검증한다. 실제 AI와 카카오는 로컬 확장 단계에서 연결한다. 계정 연동은 이후 단계에서 검증한다.

## AI
OpenAI API: 범용 대화, 업무 계획, 문서, 웹 검색 대체, 이미지/STT 후보. ChatGPT 구독과 API 과금은 별개.
Perplexity API: 일반/심층 조사, 출처 URL 저장. API 미등록/인증 오류/크레딧 부족/호출 제한/장애 시 사용자 허용 및 비용 한도 내 OpenAI 웹 검색으로 전환. 잔액 조회 미지원 시 오류 응답 사용. 둘 다 실패하면 기존 자료 분석 또는 수동 조사 안내. 검색 없이 최신 정보를 조사했다고 주장하지 않는다.
## 외부 계정
- Google Calendar: 채팅에서 캘린더를 처음 연결할 때 목록 읽기(`calendar.calendarlist.readonly`), 본인 소유 일정 관리(`calendar.events.owned`), 새 캘린더 생성(`calendar.app.created`)과 계정 확인(`openid`) 권한을 요청한다. 반복 일정은 선택한 회차만 바꾼다. 수정·삭제에 `If-Match`를 적용해 확인 이후 바뀐 일정을 보호한다. 공유 캘린더 쓰기는 후속 검토 대상이다. [Google Calendar 권한](https://developers.google.com/workspace/calendar/api/auth) · [일정 버전 검사](https://developers.google.com/workspace/calendar/api/guides/version-resources)
- Google Docs·Drive: 새 문서 초안은 사용자가 입력한 요청으로 생성하고, 확인 후 Drive API로 Google Docs 형식에 변환해 저장한다. `drive.file` 권한과 Google Picker로 저장 폴더를 고르며 기본 위치는 내 드라이브 최상위다. 기존 문서는 사용자가 고른 첫 탭의 일반 텍스트 문단과 수정 요청만 동의 후 OpenAI에 전달한다. 별도 확인 후 Docs API로 반영하며 문서 버전이 달라지면 적용을 중단한다. [Google Picker](https://developers.google.com/workspace/drive/picker/guides/web-picker) · [Google Docs 버전 검증](https://developers.google.com/workspace/docs/api/reference/rest/v1/documents/batchUpdate)
- Figma: REST 읽기/분석 우선. 쓰기는 Plugin API 또는 지원 MCP 등 별도 검증. 일반 REST로 자유로운 디자인 편집을 가정하지 않는다.
- Instagram: 공식 API, 지원되는 프로페셔널 계정, 권한 검수 확인. 계정별 콘텐츠 스타일, 미리보기 및 승인, 게시 결과 ID 확인. 이미지 전달 방식 검증. 예약은 후속 단계.
- Naver Blog: 공식 글쓰기 API 종료에 따라 제목/본문/이미지/태그 내보내기 및 사용자 직접 게시. 비밀번호 수집이나 비공식 자동 로그인 우회 금지.
- 확장 후보: Sheets, Slides, GitHub, Gmail, YouTube, Threads, Facebook, MCP.
## 주변 장소 검색
- 현재 정적 앱은 카카오맵 Web SDK의 키워드 검색으로 음식점과 시설을 찾고, 장소명·주소·거리(제공 시)·상세 링크를 표시한다. 허용 도메인을 제한한 JavaScript 키를 사용한다. 백엔드에서 REST API를 연동하는 경우 REST 키는 서버 환경 변수로 관리한다.
- 주변 검색 요청 시 위치 사용을 안내하고 동의를 받는다. 거부 시 동네·역 이름으로 검색한다. 좌표는 조회에만 사용하며 DB·로그·AI 프롬프트에 남기지 않는다. 결과 없음·서비스 오류·한도 소진을 구분해 표시한다.
- 무료 쿼터 적용 앱인지 확인하고 유료 API는 비활성화한다. 백엔드 연동 시 인증과 계정별·서비스 전체 호출량 제한을 적용한다.
## 공통 계약
connect/disconnect/capabilities/execute/status, 오류 정규화, 최소 권한, 토큰 만료 처리, 연결 철회, 타임아웃, 중복 방지. 실제 API/요금/검수 조건은 구현 전 공식 문서로 확인.

## 날짜·날씨·환율·계산

- 오늘 날짜는 한국 시간으로 답하고, 사칙연산은 브라우저에서 처리한다.
- 지역을 지정하면 Open-Meteo 지명 검색과 예보 API로 오늘 날씨를 조회한다. 지명이 겹치면 도시와 도·국가 이름으로 다시 확인한다. 현재 위치는 주변 날씨를 요청하고 동의한 경우에만 조회하며 대략적인 좌표만 전송한다. 좌표와 날씨 조회 결과는 기록으로 남기지 않는다. [지명 검색](https://open-meteo.com/en/docs/geocoding-api) · [날씨 예보](https://open-meteo.com/en/docs)
- 환율은 Frankfurter 기준 환율과 기준일을 표시한다. 조회가 실패하면 재시도 방법을 안내한다.
