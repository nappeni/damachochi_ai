export const appearances = {
  turtle: { label: '거북이', stageName: '거북', icon: '🐢' },
  rabbit: { label: '토끼', stageName: '토끼', icon: '🐰' },
  cat: { label: '고양이', stageName: '고양이', icon: '🐱' },
} as const;

export type Appearance = keyof typeof appearances;
export const defaultAppearance: Appearance = 'turtle';

export function validAppearance(value: unknown): value is Appearance {
  return typeof value === 'string' && Object.hasOwn(appearances, value);
}
