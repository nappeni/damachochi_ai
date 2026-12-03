# 나의 거북이 비서

Node.js 22 환경의 로컬 MVP입니다. 이 폴더에서 실행합니다.

```powershell
npm.cmd ci
npm.cmd run dev
```

브라우저에서 `http://localhost:3000`을 엽니다. 같은 브라우저와 주소에서 성장 기록을 계속 사용할 수 있습니다.

- 대화 응답은 모의 응답입니다. 답변 방식을 가르치면 다음 응답에 반영됩니다.
- 모의 업무를 기록하면 가장 자주 한 활동이 취미가 됩니다. 같은 활동이 두 번 이상 기록되면 관련 직업이 생깁니다.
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
