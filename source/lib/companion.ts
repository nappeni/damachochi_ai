import { gameNames, type GameName } from './play.ts';
import { careActionIsValid, careActions, careDay, foods, type CareAction, type Food } from './care.ts';
import { appearances, defaultAppearance, validAppearance, type Appearance } from './appearance.ts';

const lessons = ['간결하게', '차분하게', '결론부터'] as const;
export type Lesson = typeof lessons[number];
export { lessons };

export const activities = {
  research: { label: '자료 조사', hobby: '자료 탐색', job: '조사원' },
  writing: { label: '초안 작성', hobby: '글쓰기', job: '편집자' },
  organizing: { label: '할 일 정리', hobby: '목록 정리', job: '일정 관리자' },
} as const;

export type Activity = keyof typeof activities;
export type Citation = { url: string; title: string; at?: number };
export function validCitation(value: unknown): value is Citation {
  if (!value || typeof value !== 'object') return false;
  const { url, title, at } = value as Citation;
  return typeof url === 'string' && /^https:\/\//i.test(url) && url.length <= 2000 &&
    typeof title === 'string' && title.trim().length > 0 && title.length <= 240 &&
    (at === undefined || (Number.isInteger(at) && at >= 0 && at <= 1400));
}
export type Entry = {
  id: string;
  at: number;
  kind: 'lesson' | 'activity' | 'chat' | 'play' | 'care' | 'memory';
  text: string;
  value?: Lesson | Activity | GameName | CareAction | 'ai';
  food?: Food;
  undone?: boolean;
  citations?: Citation[];
};
export const defaultCompanionName = '달북이';
export const maximumCompanionNameLength = 24;
export type Journal = { version: 1; entries: Entry[]; companionName?: string; metAt?: number; appearance?: Appearance };
export const emptyJournal: Journal = { version: 1, entries: [] };

export function journalSnapshot(journal: Journal) {
  return JSON.stringify({
    version: journal.version,
    entries: journal.entries.map(({ id, at, kind, text, value, undone, citations, food }) => ({
      id, at, kind, text, value, undone, citations: citations?.map(({ url, title, at }) => ({ url, title, at })), food,
    })),
    companionName: journal.companionName,
    metAt: journal.metAt,
    appearance: journal.appearance,
  });
}

export function firstMeeting(journal: Journal) {
  return journal.metAt ?? journal.entries.reduce<number | undefined>(
    (earliest, entry) => earliest === undefined ? entry.at : Math.min(earliest, entry.at),
    undefined,
  );
}

export function growth(metAt: number | undefined, now: number, appearance = defaultAppearance) {
  const days = metAt === undefined ? 0 : Math.max(0, (now - metAt) / 86_400_000);
  const animal = appearances[appearance].stageName;
  return {
    days: Math.floor(days),
    size: 26 + Math.min(days, 180) / 180 * 30,
    stage: (days >= 180 ? '어른 ' : days >= 30 ? '자라는 ' : '어린 ') + animal,
  };
}

export function profile(journal: Journal, now: number) {
  const active = journal.entries.filter(entry => !entry.undone);
  const lesson = active.findLast(entry => entry.kind === 'lesson');
  const days = growth(firstMeeting(journal), now).days;
  const activityDays: Record<Activity, Set<number>> = {
    research: new Set(), writing: new Set(), organizing: new Set(),
  };
  const playDays: Record<GameName, Set<number>> = { chain: new Set(), questions: new Set() };
  const caredDays = new Set<number>();
  const foodDays: Record<Food, Set<number>> = { 상추: new Set(), 치커리: new Set(), 청경채: new Set() };
  let mood: string | undefined;
  let lastCareAt = -Infinity;
  for (const entry of active) {
    const date = careDay(entry.at);
    if (entry.kind === 'activity') activityDays[entry.value as Activity].add(date);
    if (entry.kind === 'play') {
      playDays[entry.value as GameName].add(date);
      caredDays.add(date);
    }
    if (entry.kind === 'care' && careActionIsValid(entry.value)) {
      caredDays.add(date);
      if (entry.value === 'feed' && entry.food && Object.hasOwn(foodDays, entry.food)) foodDays[entry.food].add(date);
      if (date === careDay(now) && entry.at >= lastCareAt) {
        mood = careActions[entry.value].mood;
        lastCareAt = entry.at;
      }
    }
  }
  const favorite = (Object.keys(activities) as Activity[]).reduce(
    (best, activity) => activityDays[activity].size > activityDays[best].size ? activity : best,
    'research',
  );
  const count = activityDays[favorite].size;
  const favoriteGame = playDays.chain.size >= playDays.questions.size ? 'chain' : 'questions';
  const gameCount = playDays[favoriteGame].size;
  const hasGameHobby = days >= 14 && gameCount >= 3 && gameCount >= count;
  const favoriteFood = foods.reduce((best, food) => foodDays[food].size > foodDays[best].size ? food : best, foods[0]);
  const hasHobby = days >= 14 && count >= 3;
  const hasJob = days >= 30 && count >= 10;
  return {
    personality: lesson?.value ?? '다정하게',
    hobby: hasGameHobby ? gameNames[favoriteGame] : hasHobby ? activities[favorite].hobby : '아직 탐색 중',
    job: hasJob ? activities[favorite].job : '개인 비서',
    affinity: caredDays.size >= 7 ? '서로 익숙해졌어요'
      : caredDays.size >= 3 ? '조금 더 가까워졌어요'
      : caredDays.size ? '친해지는 중' : '첫 만남',
    mood,
    favoriteFood: foodDays[favoriteFood].size >= 2 ? favoriteFood : undefined,
    lessonReason: lesson?.text,
    activityReason: hasGameHobby ? `${gameNames[favoriteGame]} 놀이 ${gameCount}일`
      : hasHobby ? `${activities[favorite].label} 활동 ${count}일` : undefined,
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
  if (journal.appearance !== undefined && !validAppearance(journal.appearance)) {
    throw new Error('지원하지 않는 캐릭터 외형입니다.');
  }
  if (journal.metAt !== undefined &&
      (!Number.isFinite(journal.metAt) || journal.metAt < 0 || journal.metAt > 8.64e15)) {
    throw new Error('백업에 저장된 첫 만남 날짜가 올바르지 않습니다.');
  }
  const ids = new Set<string>();
  for (const entry of journal.entries) {
    if (!entry || typeof entry.id !== 'string' || ids.has(entry.id) ||
        !Number.isFinite(entry.at) || Math.abs(entry.at) > 8.64e15 ||
        typeof entry.text !== 'string' || entry.text.length > 2500 ||
        (entry.citations !== undefined && (!Array.isArray(entry.citations) ||
          entry.citations.length > 8 || !entry.citations.every(validCitation))) ||
        (entry.undone !== undefined && typeof entry.undone !== 'boolean')) {
      throw new Error('백업 기록이 손상되었습니다.');
    }
    const valid = (entry.kind === 'chat' && entry.value === undefined) ||
      (entry.kind === 'memory' && (entry.value === undefined || entry.value === 'ai') && entry.text.length <= 280 && Boolean(entry.text.trim())) ||
      (entry.kind === 'play' && typeof entry.value === 'string' && Object.hasOwn(gameNames, entry.value)) ||
      (entry.kind === 'care' && careActionIsValid(entry.value)) ||
      (entry.kind === 'lesson' && lessons.some(lesson => lesson === entry.value)) ||
      (entry.kind === 'activity' && typeof entry.value === 'string' && Object.hasOwn(activities, entry.value));
    if (!valid || (entry.food !== undefined && !(entry.kind === 'care' && entry.value === 'feed' && foods.includes(entry.food)))) {
      throw new Error('지원하지 않는 기록이 있습니다.');
    }
    ids.add(entry.id);
  }
  return journal;
}
