export const gameNames = { chain: '끝말잇기', questions: '스무고개' } as const;
export type GameName = keyof typeof gameNames;

const words = new Set(
  '사과 과자 자동차 차표 표범 범고래 래퍼 퍼즐 즐거움 움막 막대기 기차 차례 예절 절구 구름 음악 악기 기린 린스 스키 키위 위성 성냥 냥이 이불 불꽃 꽃병 병아리 리본 본문 문어 어깨 깨소금 금요일 일기 기차역 역삼각형 형제 제비 비누 누나 나무 무지개 개구리 리듬 듬뿍 바다 다람쥐 쥐며느리 가지 지우개 개발 발자국 국수 수박 박물관 관람차 차도 도시 시장 장미 미술 술래 잡지 지구 구두 두부 부채 채소 소금 물고기 고양이 강아지 토끼 거북이 사탕 탕수육 육지 종이 오리 로봇 이슬 슬리퍼'.split(' '),
);

const riddles = [
  { name: '거북이', aliases: ['거북'], traits: ['동물', '물', '육지', '작', '껍질'] },
  { name: '고양이', aliases: ['냥이'], traits: ['동물', '육지', '작', '털', '집'] },
  { name: '사과', aliases: [], traits: ['과일', '빨간', '먹', '작', '나무'] },
  { name: '바나나', aliases: [], traits: ['과일', '노란', '먹', '작', '나무'] },
  { name: '자전거', aliases: [], traits: ['물건', '타', '바퀴', '육지'] },
  { name: '의자', aliases: [], traits: ['물건', '집', '앉'] },
];
const traits = ['동물', '과일', '물건', '빨간', '노란', '먹', '바퀴', '집', '물', '육지', '작', '털', '껍질', '나무', '타', '앉'];

export type Game =
  | { name: 'chain'; used: string[]; rounds: number }
  | { name: 'questions'; riddle: number; asked: number };

type Turn = { reply: string; next?: Game; completed?: boolean };

export function playRequest(text: string): GameName | 'choose' | undefined {
  const compact = text.replace(/[\s,.?!~]/g, '').replace(/^달북이야/, '');
  if (/^끝말잇기(?:하자|해줘|할래|할까요|해볼까|게임)?$/.test(compact)) return 'chain';
  if (/^스무고개(?:하자|해줘|할래|할까요|해볼까|게임)?$/.test(compact)) return 'questions';
  if (/^(?:같이)?(?:놀자|놀아요|놀아줘|놀래|놀까|게임(?:하자|해줘|할래|할까|해볼까))$/.test(compact)) return 'choose';
}

export function beginGame(name: GameName): Turn {
  if (name === 'chain') {
    return { reply: '제가 먼저 할게요. 사과! “과”로 시작하는 단어를 말해 주세요.',
      next: { name, used: ['사과'], rounds: 0 } };
  }
  return { reply: '정답을 하나 골랐어요. “동물인가요?”처럼 예·아니요로 답할 질문을 하거나 정답을 맞혀 보세요.',
    next: { name, riddle: Math.floor(Math.random() * riddles.length), asked: 0 } };
}

export function playTurn(game: Game, input: string): Turn {
  const text = input.replace(/[\s,.?!~]/g, '');
  if (/^(?:그만(?:하자|할래|해줘)?|멈춰|여기까지|게임(?:종료|끝)|이제그만)$/.test(text)) {
    return { reply: '좋아요. 여기까지 할게요. 같이 놀아서 즐거웠어요.',
      completed: game.name === 'chain' ? game.rounds > 0 : game.asked > 0 };
  }
  if (game.name === 'chain') {
    const first = game.used.at(-1)?.at(-1);
    if (!text.startsWith(first ?? '') || game.used.includes(text)) {
      return { reply: `“${first}”로 시작하고 아직 안 쓴 단어를 말해 주세요.`, next: game };
    }
    if (!words.has(text)) return { reply: '제가 아는 단어 목록에는 없어요. 다른 단어를 말해 볼까요?', next: game };
    const used = [...game.used, text];
    const response = [...words].find(word => word.startsWith(text.at(-1) ?? '') && !used.includes(word));
    if (!response) return { reply: '제가 이어갈 단어를 못 찾았어요. 이번엔 이겼네요!', completed: true };
    if (game.rounds >= 4) return { reply: `${response}! 다섯 번이나 이어갔네요. 재밌었어요!`, completed: true };
    return { reply: `${response}! 이번엔 “${response.at(-1)}”로 시작해 주세요.`,
      next: { ...game, rounds: game.rounds + 1, used: [...used, response] } };
  }

  const riddle = riddles[game.riddle];
  const guess = text.replace(/^정답은?/, '').replace(/(?:인가요|이예요|이에요|예요|이야|야)$/, '');
  if ([riddle.name, ...riddle.aliases].includes(guess)) {
    return { reply: `맞았어요! 정답은 ${riddle.name}예요.`, completed: true };
  }
  if (/^(?:정답알려줘|모르겠어|포기)$/.test(text)) {
    return { reply: `정답은 ${riddle.name}예요. 다음에 또 놀아요!`, completed: game.asked > 0 };
  }
  const trait = traits.find(value => text.includes(value));
  const knownGuess = riddles.some(item => [item.name, ...item.aliases].includes(guess));
  if (!trait && !knownGuess) {
    return { reply: '그 질문에는 제가 답하기 어려워요. “동물인가요?”, “집에서 볼 수 있어요?”처럼 물어봐 주세요.', next: game };
  }
  const asked = game.asked + 1;
  if (asked === 20) return { reply: `스무 번 다 물어봤어요! 정답은 ${riddle.name}예요.`, completed: true };
  const yes = !knownGuess && trait !== undefined && riddle.traits.includes(trait);
  return { reply: `${yes ? '네, 맞아요.' : '아니요.'} 질문이 ${20 - asked}번 남았어요.`, next: { ...game, asked } };
}
