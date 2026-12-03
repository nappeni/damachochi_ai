# 나의 거북이 비서

Node.js 22 환경의 로컬 MVP입니다. 이 폴더에서 실행합니다.

```powershell
npm.cmd ci
npm.cmd run dev
```

브라우저에서 `http://localhost:3000`을 엽니다. 같은 브라우저와 주소에서 성장 기록을 계속 사용할 수 있습니다.

- 대화 응답은 모의 응답입니다. 답변 방식을 가르치면 다음 응답에 반영됩니다.
- 어린 달북이와 처음 인사하면 몸집이 서서히 자랍니다. 같은 종류의 활동을 여러 날 함께하면 취미와 직업이 생깁니다.
- 성장 기록에서 변화를 되돌리거나 교육 내용을 수정·삭제할 수 있습니다.
- 다른 브라우저로 옮길 때는 암호화 백업을 내보내고 복원합니다. 복원은 확인 후 현재 기록 전체를 교체합니다.

실제 AI·카카오 검색과 서버 동기화는 후속 단계입니다.

## Render 정적 배포

Render에서 **Static Site**를 만들고 배포할 Git 저장소를 연결합니다.

| 설정 | 값 |
|---|---|
| Branch | `main` |
| Root Directory | `source` |
| Build Command | `npm ci --include=dev && npm run build` |
| Publish Directory | `out` |
| Environment Variables | `STATIC_EXPORT=1` |

사이트 주소가 달라지면 브라우저의 저장 공간도 달라집니다. localhost에서 만든 기록은 암호화 백업으로 내보낸 뒤 Render 주소에서 복원합니다. 기록은 브라우저별로 저장되며 PC와 휴대폰의 자동 동기화는 후속 기능입니다.

## Google 캘린더 연결

1. Google Cloud 프로젝트에서 Google Calendar API를 사용 설정합니다. OAuth 동의 화면을 구성하고 외부 앱을 테스트 모드로 쓰는 경우 본인 계정을 테스트 사용자로 추가합니다.
2. **웹 애플리케이션** OAuth 클라이언트를 만듭니다. 승인된 JavaScript 원본에 실제 Render 주소와 로컬 테스트용 `http://localhost:3000`을 등록합니다. 주소에는 경로나 마지막 슬래시를 붙이지 않습니다.
3. Render Static Site의 환경 변수에 `NEXT_PUBLIC_GOOGLE_CLIENT_ID`를 해당 클라이언트 ID로 추가하고 다시 배포합니다. 로컬에서는 `source/.env.local`에 같은 이름으로 설정하고 개발 서버를 재시작합니다. 클라이언트 비밀번호는 사용하지 않습니다.
4. 앱에서 **Google 계정 연결 → 다마고치 일정 만들기**를 선택합니다. 다른 브라우저에서는 Google Calendar 설정의 **캘린더 통합 → 캘린더 ID**를 복사해 기존 전용 캘린더를 연결할 수 있습니다.

권한 범위는 `https://www.googleapis.com/auth/calendar.app.created`입니다. 액세스 토큰은 연결 중에만 메모리에 두며, 새로고침하거나 만료되면 다시 연결합니다. 브라우저에는 전용 캘린더 ID만 저장합니다. 연결 종료는 현재 화면의 토큰을 지우며, Google 계정에 부여한 권한 자체는 Google 계정의 서드 파티 연결 설정에서 철회할 수 있습니다.

[Google 웹 OAuth 안내](https://developers.google.com/identity/oauth2/web/guides/use-token-model) · [캘린더 API 권한](https://developers.google.com/workspace/calendar/api/auth)

## 카카오맵 연결

1. 카카오 개발자 콘솔에서 무료 쿼터가 표시된 앱을 선택하고 **카카오맵 → 사용 설정**을 확인합니다.
2. **앱 → 플랫폼 키 → JavaScript 키 → JavaScript SDK 도메인**에 실제 Render 주소를 추가합니다. 로컬 테스트가 필요하면 `http://localhost:3000`도 추가합니다.
3. Render 환경 변수에 `NEXT_PUBLIC_KAKAO_MAP_JS_KEY`를 JavaScript 키로 설정하고 재배포합니다.

키가 없으면 카카오맵 검색 링크를 열 수 있습니다. 키가 있으면 앱에서 검색 결과를 보고, 사용자가 내 주변 검색을 선택할 때만 대략적인 위치를 카카오에 전달합니다.

[카카오맵 사용 설정](https://developers.kakao.com/docs/ko/kakaomap/common) · [지도 Web SDK](https://apis.map.kakao.com/web/documentation/)

## 실제 AI 대화

기존 Static Site는 계속 사용하고, 같은 저장소로 Render **Web Service** 한 개를 추가합니다.

현재 운영 주소는 [Static Site](https://damachochi-ai.onrender.com)와 [AI Web Service 상태 확인](https://damachochi-ai-api.onrender.com/health)입니다. 상태 확인에서 `{"ok":true}`가 나오면 서버가 실행 중입니다. 실제 AI 답변은 앱에서 연결 키로 인증한 뒤 확인합니다.

| Web Service 항목 | 값 |
|---|---|
| Root Directory | `source` |
| Build Command | `npm ci --include=dev` |
| Start Command | `npm run start:ai` |
| Health Check Path | `/health` |

Web Service 환경 변수에 개인 `OPENAI_API_KEY`, 웹 검색을 지원하는 `OPENAI_MODEL`(예: `gpt-5.4-mini`), Static Site의 정확한 주소인 `DALBUKI_WEB_ORIGIN`, 별도로 생성한 32자 이상의 무작위 `DALBUKI_ACCESS_KEY`를 입력합니다. Static Site에는 Web Service 주소만 `NEXT_PUBLIC_DALBUKI_AI_URL`로 추가하고 다시 배포합니다.

앱에서 **달북이 설정 및 도구 → AI 대화 연결**을 열고 `DALBUKI_ACCESS_KEY` 값을 입력합니다. 서버의 OpenAI API 키를 이 화면에 입력하지 않습니다. AI 연결 키는 브라우저 메모리에만 남아 화면을 새로 열 때 다시 입력해야 합니다.

AI를 연결하면 질문과 최근 대화 최대 3회가 OpenAI에 전달됩니다. 서버는 한국 날짜 기준 하루 최대 20회와 동시 요청 한 건을 적용합니다. 이 카운터는 메모리에 있어 Web Service를 재시작하면 초기화됩니다. OpenAI API와 웹 검색 사용료는 Render 요금과 별도입니다.

[OpenAI 시작 가이드](https://developers.openai.com/api/docs/quickstart) · [웹 검색과 출처](https://developers.openai.com/api/docs/guides/tools-web-search)
