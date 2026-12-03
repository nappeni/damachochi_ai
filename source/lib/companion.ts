const lessons = ['간결하게', '차분하게', '결론부터'] as const;
export type Lesson = typeof lessons[number];
export { lessons };

export const activities = {
  research: { label: '자료 조사', hobby: '자료 탐색', job: '조사원' },
  writing: { label: '초안 작성', hobby: '글쓰기', job: '편집자' },
  organizing: { label: '할 일 정리', hobby: '목록 정리', job: '일정 관리자' },
} as const;

export type Activity = keyof typeof activities;
export type Entry = {
  id: string;
  at: number;
  kind: 'lesson' | 'activity' | 'chat';
  text: string;
  value?: Lesson | Activity;
  undone?: boolean;
};
export const defaultCompanionName = '달북이';
export const maximumCompanionNameLength = 24;
export type Journal = { version: 1; entries: Entry[]; companionName?: string };
export const emptyJournal: Journal = { version: 1, entries: [] };

export function profile(entries: Entry[]) {
  const active = entries.filter(entry => !entry.undone);
  const lesson = active.findLast(entry => entry.kind === 'lesson');
  const counts: Record<Activity, number> = { research: 0, writing: 0, organizing: 0 };
  let favorite: Activity | undefined;
  for (const entry of active) {
    if (entry.kind !== 'activity') continue;
    const activity = entry.value as Activity;
    counts[activity]++;
    if (!favorite || counts[activity] >= counts[favorite]) favorite = activity;
  }
  return {
    personality: lesson?.value ?? '다정하게',
    hobby: favorite ? activities[favorite].hobby : '아직 탐색 중',
    job: favorite && counts[favorite] >= 2 ? activities[favorite].job : '개인 비서',
    lessonReason: lesson?.text,
    activityReason: favorite ? `${activities[favorite].label} 활동 ${counts[favorite]}회` : undefined,
  };
}

export function reply(personality: string) {
  if (personality === '간결하게') return '좋아요! 같이 정리해 봐요.';
  if (personality === '결론부터') return '가장 중요한 일 하나부터 같이 정리해 봐요.';
  if (personality === '차분하게') return '천천히 하나씩 살펴볼까요? 편할 때 더 들려줘요.';
  return '좋아요! 어떤 일부터 같이 해볼까요?';
}

export function validateJournal(value: unknown): Journal {
  if (!value || typeof value !== 'object') throw new Error('백업 형식이 올바르지 않습니다.');
  const journal = value as Journal;
  if (journal.version !== 1 || !Array.isArray(journal.entries) || journal.entries.length > 20_000) {
    throw new Error('지원하지 않는 백업입니다.');
  }
  if (journal.companionName !== undefined &&
      (typeof journal.companionName !== 'string' || !journal.companionName.trim() ||
        journal.companionName.length > maximumCompanionNameLength)) {
    throw new Error('백업에 저장된 캐릭터 이름이 올바르지 않습니다.');
  }
  const ids = new Set<string>();
  for (const entry of journal.entries) {
    if (!entry || typeof entry.id !== 'string' || ids.has(entry.id) ||
        !Number.isFinite(entry.at) || Math.abs(entry.at) > 8.64e15 ||
        typeof entry.text !== 'string' || entry.text.length > 2500 ||
        (entry.undone !== undefined && typeof entry.undone !== 'boolean')) {
      throw new Error('백업 기록이 손상되었습니다.');
    }
    const valid = (entry.kind === 'chat' && entry.value === undefined) ||
      (entry.kind === 'lesson' && lessons.some(lesson => lesson === entry.value)) ||
      (entry.kind === 'activity' && typeof entry.value === 'string' && Object.hasOwn(activities, entry.value));
    if (!valid) throw new Error('지원하지 않는 기록이 있습니다.');
    ids.add(entry.id);
  }
  return journal;
}
