export const careActions = {
  feed: { label: '먹이 주기', mood: '배불러요', reply: '냠냠, 맛있어요. 챙겨줘서 고마워요!' },
  play: { label: '놀아주기', mood: '신나요', reply: '좋아요! 같이 노니까 신나요.' },
  rest: { label: '쉬어주기', mood: '편안해요', reply: '잠깐 눈을 감을게요. 곁에 있어 줘서 좋아요.' },
} as const;

export type CareAction = keyof typeof careActions;
export const foods = ['상추', '치커리', '청경채'] as const;
export type Food = typeof foods[number];

export function careFood(text: string) {
  const compact = text.replace(/[\s,.?!~]/g, '').replace(/^달북이야/, '');
  return foods.find(food => new RegExp(`^${food}(?:을|를)?(?:줄게|줘|먹어|먹을래|챙겨줄게)(?:요)?$`).test(compact));
}

export function foodMenu(text: string) {
  return /^(?:달북이야[\s,]*)?(?:먹이|간식)\s*(?:고르기|골라줘|선택|뭐\s*줄까|뭐\s*있어)[?!.\s]*$/.test(text);
}

export function careRequest(value: string): CareAction | undefined {
  const text = value.replace(/[\s,.?!~]/g, '').replace(/^달북이야/, '');
  if (/^(?:밥|먹이|간식)(?:을|를)?(?:줄게|주기|챙겨줄게|줘|먹어|먹자|먹을래)(?:요)?$/.test(text)) return 'feed';
  if (/^(?:놀아줄게|놀아주기|같이산책하자|산책하자|같이놀아줄게)(?:요)?$/.test(text)) return 'play';
  if (/^(?:같이)?(?:쉬자|쉬어|휴식하자|쉬게해줄게|잘자)(?:요)?$/.test(text)) return 'rest';
}

export function careDay(at: number) {
  return Math.floor((at + 32_400_000) / 86_400_000);
}

export function careActionIsValid(action: unknown): action is CareAction {
  return typeof action === 'string' && Object.hasOwn(careActions, action);
}
