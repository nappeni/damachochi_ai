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
4. 채팅에서 **일정 등록**, **일정 수정** 또는 **일정 삭제**를 요청하고 Google 계정을 연결합니다. 등록 시 기존 캘린더를 고르거나 새 이름으로 캘린더를 만듭니다. 변경 내용은 미리보기에서 확인합니다.

OAuth 동의 화면에는 `openid`, `calendar.app.created`, `calendar.calendarlist.readonly`, `calendar.events.owned` 범위를 설정합니다. 이전 연결에서 새 범위를 승인한 적이 없으면 권한을 다시 요청합니다. 액세스 토큰은 연결 중에만 메모리에 둡니다. 연결 종료는 현재 토큰을 지우며, 부여한 권한은 Google 계정의 서드 파티 연결 설정에서 철회할 수 있습니다.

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
| `DALBUKI_PUBLIC_HOSTED` | `true` |
| `DALBUKI_PUBLIC_BYOK` | `false` |
| `GOOGLE_CLIENT_ID` | 달북이 주소를 승인된 JavaScript 원본에 등록한 Google 웹 클라이언트 ID |
| `DALBUKI_WEB_ORIGIN` | `https://damachochi-ai.onrender.com` |
| `OPENAI_MODEL` | 웹 검색 지원 모델 (예: `gpt-5.4-mini`) |
| `OPENAI_API_KEY` | 운영자의 OpenAI 프로젝트 키 |
| `DATABASE_URL` | 사용량 한도를 저장할 PostgreSQL 연결 주소 (같은 Render 리전이면 내부 연결 주소) |

기존 Static Site에는 `NEXT_PUBLIC_DALBUKI_AI_URL`을 유지합니다. 운영자 부담 모드에서는 첫 화면에서 **Google 계정으로 로그인**하면 달북이 AI가 자동으로 연결됩니다. Google Calendar를 사용할 때는 캘린더 권한을 별도로 승인합니다.

## Google 문서 만들기

- 같은 Google Cloud 프로젝트에서 Google Drive API와 OAuth 범위 `https://www.googleapis.com/auth/drive.file`을 설정합니다. 달북이는 로그인한 계정과 연결한 Drive 계정이 일치하는지 확인합니다.
- 기존 Drive 폴더를 고르는 기능은 Google Picker API가 필요합니다. Static Site에 HTTP 리퍼러 및 Google Picker API 제한을 적용한 브라우저 키 `NEXT_PUBLIC_GOOGLE_PICKER_API_KEY`와 Cloud 프로젝트 번호 `NEXT_PUBLIC_GOOGLE_CLOUD_PROJECT_NUMBER`를 설정합니다.
- “구글 문서로 회의 안건 작성해줘”처럼 요청하면 채팅에서 제목·본문과 저장 위치를 확인합니다. 폴더를 고르지 않으면 내 드라이브 최상위에 저장합니다. 새 문서 생성 경로는 Drive의 Google Docs 형식 변환을 사용합니다.
- 기존 문서를 고치려면 같은 Cloud 프로젝트의 Google Docs API도 활성화합니다. “구글 문서 수정해줘”라고 요청한 뒤 Picker로 문서와 첫 탭의 일반 텍스트 문단을 고릅니다. 선택한 문단의 AI 전송과 수정안 반영은 별도로 확인합니다.

기본 요청 한도는 한국 시간 기준 계정당 하루 3회, 서비스 전체 하루 30회, 월 300회입니다. `DALBUKI_AI_ACCOUNT_DAILY_LIMIT`, `DALBUKI_AI_SERVICE_DAILY_LIMIT`, `DALBUKI_AI_SERVICE_MONTHLY_LIMIT`로 조정합니다. PostgreSQL에서 사용 가능 횟수를 먼저 차감하며, DB가 응답하지 않거나 한도를 다 쓰면 OpenAI를 호출하지 않습니다. 공급자 쪽 잔액이나 예산이 소진돼도 자동 재시도하지 않습니다.

요청 횟수 한도는 금액 한도와 별개입니다. 운영용 OpenAI 프로젝트의 결제 한도도 설정합니다. Render 무료 PostgreSQL은 생성 30일 후 만료되므로 지속 운영하려면 만료 전에 DB를 이전하거나 장기 보존 가능한 DB를 연결합니다.

운영자 부담 모드와 이용자 개인 키 공개 모드를 동시에 켤 수 없습니다. 개인 전용으로 운영하려면 두 공개 모드를 끄고 `OPENAI_API_KEY`와 `DALBUKI_ALLOWED_GOOGLE_EMAILS`를 설정합니다.

[OpenAI 프로젝트 비용 한도](https://help.openai.com/en/articles/9186755-managing-projects-in-the-api-platform) · [Render 무료 DB 제한](https://render.com/docs/free#free-postgres)
