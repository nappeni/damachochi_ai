# 아키텍처 초안
## 로컬 MVP 기술 구성

| 영역 | 언어와 기술 | 역할 |
|---|---|---|
| 프론트엔드 | TypeScript, React, Next.js, Tailwind CSS | 거북이 화면, 대화와 교육, 성장 이력, 백업·복원 |
| 백엔드 | TypeScript, Node.js, Next.js Route Handlers | 실제 AI와 카카오 REST 연동 시 비밀키 처리, 요청 검증, 호출 한도 |
| 로컬 데이터 | IndexedDB | 캐릭터 상태, 성장 이력, 사용자 교육 내용과 활동 저장 |

모의 대화와 진화는 브라우저에서 실행한다. 실제 외부 API를 연결할 때는 같은 Next.js 프로젝트의 Route Handler를 사용하고 서버를 localhost에만 바인딩한다. 키는 서버 환경 변수에 저장한다. 정적 export는 서버 기능이 없는 배포를 검토할 때 적용한다. Render 배포, WebSocket, PostgreSQL 동기화는 후속 단계에서 검증한다.
## 계층
UI/캐릭터 → Agent Orchestrator → 정책/비용/승인 검증 → Provider/Tool Adapter → 외부 API 또는 로컬 저장소. AI는 실행 권한을 직접 갖지 않는다.
- Provider: OpenAI, Perplexity, 선택적 WebGPU/WebLLM. 브라우저에서 로컬 모델 성능 검증.
- Tool registry: calendar, docs, drive, figma, instagram, naver draft, recording, research, local document.
- 문서: docx.js, ExcelJS, pdf-lib 후보(한글 폰트 및 출력 검증).
- 녹음: MediaRecorder, STT API 또는 로컬 모델, 브라우저 TTS.
- 작업 상태: queued/running/awaiting_approval/succeeded/failed/unknown/cancelled. 작업 ID, 단계별 체크포인트, 외부 결과 ID 저장.
- 로컬 데이터 모델 후보: profile, character, memory, conversation, task, artifact, connector metadata, usage, approval, audit, backup manifest.
## 로컬 저장과 향후 동기화
- 개인 테스트에서는 IndexedDB에 성장 기록을 보관하고 암호화 백업·복원을 제공한다. PostgreSQL에는 명시적으로 동기화하는 캐릭터 상태와 변화 이력만 저장한다. 무료 Render PostgreSQL은 30일 만료가 있으므로 동기화 검증에 사용하며 장기 보존 방식을 검증할 때까지 기기 간 상시 동기화는 제공하지 않는다.
- WebSocket은 작업 진행과 캐릭터 변화 알림에 사용한다. 재접속에는 지수 백오프를 적용하고 최신 상태를 HTTP로 다시 조회한다. 작업과 진화 이벤트는 고유 ID로 중복 반영을 방지한다. 절전·장애 중에는 로컬 열람과 별도 연결 상태를 제공한다.
## 기술 검증 필수

- 다음 운영 MVP의 기기 간 동기화는 기존 Render AI Web Service의 인증된 HTTP API와 PostgreSQL을 사용한다. 브라우저 IndexedDB는 캐시와 미전송 변경을 유지한다. 서버가 검증한 Google 계정 식별자로 소유권을 판단하고, 저장 버전과 작업 ID로 충돌과 재시도 중 중복 반영을 처리한다.
브라우저 API CORS 및 공급자 키 정책, OAuth 토큰 교환, XSS, 모바일 저장 용량/삭제, 화면 잠금 중 녹음, PWA 오프라인 동작. 브라우저 종료 후 작업은 보장 불가. 예약 게시/결제 검증에는 서버리스 및 안전한 토큰 저장이 필요할 수 있다. 정적 웹에서 장기 API 키를 안전하게 보관할 수 있다고 가정하지 않는다.
