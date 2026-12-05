export const calendarScope = [
  'openid',
  'https://www.googleapis.com/auth/calendar.app.created',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.events.owned',
].join(' ');
export const calendarName = '다마고치 일정';
export const calendarZone = 'Asia/Seoul';

type TokenResponse = { access_token?: string; expires_in?: number; error?: string };
export type OAuthClient = {
  initTokenClient(config: {
    client_id: string;
    login_hint?: string;
    scope: string;
    include_granted_scopes: boolean;
    callback: (response: TokenResponse) => void;
    error_callback: () => void;
  }): { requestAccessToken(options: { prompt: string }): void };
  hasGrantedAllScopes(response: TokenResponse, ...scopes: string[]): boolean;
  revoke(token: string, callback: (response: { successful?: boolean }) => void): void;
};

export type GoogleCalendar = { id: string; summary: string; primary?: boolean; accessRole?: string };
export type GoogleEvent = {
  id: string;
  etag?: string;
  recurringEventId?: string;
  eventType?: string;
  summary?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
};

export class CalendarError extends Error {
  constructor(public status: number) {
    super(status === 401 ? 'Google 연결이 만료되었습니다. 다시 연결해 주세요.'
      : status === 403 ? '캘린더에 접근할 수 없습니다. Google 권한과 API 설정을 확인해 주세요.'
      : status === 404 ? '해당 캘린더에 접근할 수 없습니다. 연결한 Google 계정을 확인해 주세요.'
      : status === 412 ? '일정이 다른 곳에서 바뀌었어요. 최신 내용을 확인하고 다시 선택해 주세요.'
      : status === 429 ? 'Google 요청 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.'
      : 'Google Calendar 요청을 처리하지 못했습니다.');
  }
}

export async function calendarRequest<T>(token: string, path: string, body?: object,
  change?: { method: 'PATCH' | 'DELETE'; etag: string }): Promise<T> {
  const response = await fetch('https://www.googleapis.com/calendar/v3' + path, {
    method: change?.method ?? (body ? 'POST' : 'GET'),
    headers: {
      Authorization: 'Bearer ' + token,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(change ? { 'If-Match': change.etag } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new CalendarError(response.status);
  return response.status === 204 ? undefined as T : response.json() as Promise<T>;
}

export function calendarPath(id: string) {
  return '/calendars/' + encodeURIComponent(id);
}

export function dateRange(period: 'week' | 'month', offset: number, now = new Date()) {
  // UTC getters operate on the Seoul wall-clock date, independent of the browser timezone.
  const seoul = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const year = seoul.getUTCFullYear();
  const month = seoul.getUTCMonth();
  const monday = seoul.getUTCDate() - (seoul.getUTCDay() + 6) % 7 + offset * 7;
  const start = period === 'week' ? Date.UTC(year, month, monday) : Date.UTC(year, month + offset, 1);
  const end = period === 'week' ? Date.UTC(year, month, monday + 7) : Date.UTC(year, month + offset + 1, 1);
  const day = (value: number) => new Date(value).toISOString().slice(0, 10);
  return {
    label: day(start) + ' ~ ' + day(end - 1),
    timeMin: day(start) + 'T00:00:00+09:00',
    timeMax: day(end) + 'T00:00:00+09:00',
  };
}
