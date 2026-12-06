export const reactions = {
  wave: { icon: '👋', duration: 2400 },
  talk: { icon: '💬', duration: 1600 },
  feed: { icon: '🥬', duration: 1700 },
  play: { icon: '✨', duration: 1700 },
  rest: { icon: '💤', duration: 2700 },
  laugh: { icon: '😄', duration: 2800 },
  cry: { icon: '💧', duration: 2800 },
  think: { icon: '💭', duration: 4200 },
  doze: { icon: '💤', duration: 0 },
  jump: { icon: '✨', duration: 2300 },
  clap: { icon: '👏', duration: 2500 },
  heart: { icon: '💚', duration: 2600 },
} as const;

export type ReactionKind = keyof typeof reactions;
export type Reaction = { kind: ReactionKind; ongoing?: boolean };

export function requestedReaction(message: string): { kind: ReactionKind; reply: string } | undefined {
  const text = message.replace(/[\s,.?!~]/g, '').replace(/^달북이야/, '');
  if (/^(?:웃어|웃어봐|웃어줘|웃어줄래)(?:요)?$/.test(text)) return { kind: 'laugh', reply: '헤헤, 이렇게 웃으면 돼요?' };
  if (/^(?:울어|울어봐|울어줘|울어줄래)(?:요)?$/.test(text)) return { kind: 'cry', reply: '훌쩍. 눈물 한 방울 연기해 봤어요.' };
  if (/^(?:생각해봐|생각해줘|생각하는모습보여줘)(?:요)?$/.test(text)) return { kind: 'think', reply: '음… 잠깐 생각해 볼게요.' };
  if (/^(?:말해봐|말해줘|말하는모습보여줘)(?:요)?$/.test(text)) return { kind: 'talk', reply: '저 여기 있어요. 어떤 이야기를 할까요?' };
  if (/^(?:인사해|인사해줘|인사해봐|안녕)(?:요|하세요)?$/.test(text)) return { kind: 'wave', reply: '안녕하세요! 반가워요.' };
  if (/^(?:제자리에서)?(?:뛰어봐|뛰어줘|점프해|점프해줘|점프해봐)(?:요)?$/.test(text)) return { kind: 'jump', reply: '폴짝! 한 번 더 뛸까요?' };
  if (/^박수(?:쳐|쳐줘|쳐봐)?(?:요)?$/.test(text)) return { kind: 'clap', reply: '짝짝짝! 여기 박수요.' };
  if (/^하트(?:줘|보여줘|날려줘|보내줘)?(?:요)?$/.test(text)) return { kind: 'heart', reply: '마음 하나 보낼게요.' };
}
