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

현재 운영 주소는 [Static Site](https://damachochi-ai.onrender.com)와 [AI Web Service 상태 확인](https://damachochi-ai-api.onrender.com/health)입니다. 상태 확인에서 `{"ok":true}`가 나오면 서버가 실행 중입니다.

| Web Service 항목 | 값 |
|---|---|
| Root Directory | `source` |
| Build Command | `npm ci --include=dev` |
| Start Command | `npm run start:ai` |
| Health Check Path | `/health` |

공개 테스트에는 Render **`damachochi-ai-api` → Environment**에 아래 값을 설정합니다.

| Web Service 환경 변수 | 값 |
|---|---|
| `DALBUKI_PUBLIC_BYOK` | `true` |
| `GOOGLE_CLIENT_ID` | 달북이 주소를 승인된 JavaScript 원본에 등록한 Google 웹 클라이언트 ID |
| `DALBUKI_WEB_ORIGIN` | `https://damachochi-ai.onrender.com` |
| `OPENAI_MODEL` | 웹 검색 지원 모델 (예: `gpt-5.4-mini`) |

기존 Static Site에는 `NEXT_PUBLIC_DALBUKI_AI_URL`을 유지합니다. Google Auth Platform이 테스트 모드라면 Google의 테스트 사용자만 로그인할 수 있으므로, 공개 이용자에게 열 때는 Google Auth Platform의 게시 상태도 확인합니다. 앱의 **AI 연결 → Google 로그인 → 내 OpenAI API 키**에서 실제 대화를 시작합니다. 공개 모드는 운영자 OpenAI 키나 이메일 허용 목록을 사용하지 않습니다.

이용자 OpenAI 키는 탭 메모리에만 두고 AI 요청 때 서버를 거쳐 OpenAI로 전송합니다. 서버가 키와 로그인 토큰을 기록하거나 저장하지 않습니다. 이번 연결의 최근 AI 대화 최대 3회가 다음 질문에 함께 전송됩니다. 공개 모드는 한국 날짜 기준 계정당 20회·서비스 전체 100회, 동시 요청 전체 3건으로 제한하며, 서버 재시작 시 메모리 카운터는 초기화됩니다.

개인 전용으로 운영하려면 공개 모드를 끄고 `OPENAI_API_KEY`와 `DALBUKI_ALLOWED_GOOGLE_EMAILS`를 설정합니다. 기존 연결 키 방식은 두 Google 환경 변수를 설정하지 않은 경우에만 사용할 수 있습니다.

[OpenAI 시작 가이드](https://developers.openai.com/api/docs/quickstart) · [웹 검색과 출처](https://developers.openai.com/api/docs/guides/tools-web-search)
