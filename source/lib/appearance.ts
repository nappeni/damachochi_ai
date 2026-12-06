export const appearances = {
  turtle: { label: '거북이', stageName: '거북', icon: '🐢' },
  rabbit: { label: '토끼', stageName: '토끼', icon: '🐰' },
  cat: { label: '고양이', stageName: '고양이', icon: '🐱' },
  fox: { label: '여우', stageName: '여우', icon: '🦊' },
  sloth: { label: '나무늘보', stageName: '나무늘보', icon: '🦥' },
  goldfish: { label: '금붕어', stageName: '금붕어', icon: '🐠' },
  dog: { label: '강아지', stageName: '강아지', icon: '🐶' },
  polarBear: { label: '북극곰', stageName: '북극곰', icon: '🐻‍❄️' },
  panda: { label: '판다', stageName: '판다', icon: '🐼' },
  redPanda: { label: '레서판다', stageName: '레서판다', icon: '🦝' },
  hamster: { label: '햄스터', stageName: '햄스터', icon: '🐹' },
} as const;

export type Appearance = keyof typeof appearances;
export const defaultAppearance: Appearance = 'turtle';

export function validAppearance(value: unknown): value is Appearance {
  return typeof value === 'string' && Object.hasOwn(appearances, value);
}
