'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ChatTool } from '../lib/chat-tools';
import {
  CalendarError, calendarName, calendarPath, calendarRequest, calendarScope, calendarZone, dateRange,
  type GoogleCalendar, type GoogleEvent, type OAuthClient,
} from '../lib/google-calendar';

const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
const dateFormat = new Intl.DateTimeFormat('ko-KR', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: calendarZone,
});
const displayDate = (value: GoogleEvent['start']) =>
  value?.dateTime ? dateFormat.format(new Date(value.dateTime)) : value?.date ?? '';
const oauth = () => (window as Window & { google?: { accounts: { oauth2: OAuthClient } } }).google?.accounts.oauth2;

type Draft = { id: string; summary: string; start: string; end: string; allDay: boolean };
type Session = { token: string; expiresAt: number };

export default function Calendar({ googleReady, googleLoadError, request, credential }: {
  googleReady: boolean; googleLoadError: boolean; request?: Extract<ChatTool, { kind: 'calendar' }>;
  credential?: string;
}) {
  const [session, setSession] = useState<Session>();
  const [calendar, setCalendar] = useState<GoogleCalendar>();
  const [calendars, setCalendars] = useState<GoogleCalendar[]>([]);
  const [destination, setDestination] = useState<'existing' | 'new'>();
  const [newName, setNewName] = useState(calendarName);
  const [target, setTarget] = useState<GoogleEvent>();
  const [events, setEvents] = useState<GoogleEvent[]>([]);
  const [loadedRange, setLoadedRange] = useState('');
  const [period, setPeriod] = useState<'week' | 'month'>('week');
  const [offset, setOffset] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [title, setTitle] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [draft, setDraft] = useState<Draft>();
  const [createUncertain, setCreateUncertain] = useState(false);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const range = dateRange(period, offset);
  const rangeKey = JSON.stringify([calendar?.id, range.timeMin, range.timeMax, refresh]);
  const action = request?.action ?? 'view';
  const allDay = Boolean(target?.start?.date);

  useEffect(() => {
    if (!request) return;
    setPeriod(request.period);
    setOffset(0);
    setDraft(undefined);
    setTarget(undefined);
    setDestination(undefined);
    setTitle('');
    setStart('');
    setEnd('');
    setNotice('');
    setError('');
  }, [request]);

  function disconnect() {
    setSession(undefined);
    setCalendar(undefined);
    setCalendars([]);
    setEvents([]);
    setDraft(undefined);
    setTitle('');
    setStart('');
    setEnd('');
    setTarget(undefined);
    setDestination(undefined);
  }

  useEffect(() => {
    if (!session) return;
    const timer = window.setTimeout(() => {
      disconnect();
      setError('Google 연결이 만료되었습니다. 다시 연결해 주세요.');
    }, Math.max(0, session.expiresAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [session]);

  useEffect(() => {
    if (!session || !calendar) return;
    let active = true;
    const load = async () => {
      setLoading(true);
      setEvents([]);
      try {
        const params = new URLSearchParams({
          timeMin: range.timeMin, timeMax: range.timeMax, singleEvents: 'true', orderBy: 'startTime',
          maxResults: '250',
        });
        const results: GoogleEvent[] = [];
        do {
          const response = await calendarRequest<{ items?: GoogleEvent[]; nextPageToken?: string }>(
            session.token, calendarPath(calendar.id) + '/events?' + params,
          );
          if (!active) return;
          results.push(...(response.items ?? []));
          if (!response.nextPageToken) break;
          params.set('pageToken', response.nextPageToken);
        } while (active);
        setEvents(results);
        setLoadedRange(rangeKey);
      } catch (reason) {
        if (!active) return;
        if (reason instanceof CalendarError && reason.status === 401) disconnect();
        setError(reason instanceof CalendarError ? reason.message : '일정을 불러오지 못했습니다.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [calendar, session, range.timeMin, range.timeMax, rangeKey]);

  async function listCalendars(token: string) {
    const params = new URLSearchParams({ minAccessRole: 'owner', maxResults: '250' });
    const list: GoogleCalendar[] = [];
    do {
      const result = await calendarRequest<{ items?: GoogleCalendar[]; nextPageToken?: string }>(
        token, '/users/me/calendarList?' + params,
      );
      list.push(...(result.items ?? []).filter(item => item.accessRole === 'owner'));
      if (!result.nextPageToken) return list;
      params.set('pageToken', result.nextPageToken);
    } while (true);
  }

  async function perform(action: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (reason) {
      if (reason instanceof CalendarError && reason.status === 401) disconnect();
      setError(reason instanceof Error ? reason.message : 'Google 요청을 완료하지 못했습니다.');
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  function connect() {
    const google = oauth();
    if (!google || !clientId) return;
    setError('');
    try {
      const subject = credential
        ? (JSON.parse(atob(credential.split('.')[1].replaceAll('-', '+').replaceAll('_', '/'))) as { sub: string }).sub
        : undefined;
      google.initTokenClient({
        client_id: clientId,
        login_hint: subject,
        scope: calendarScope,
        include_granted_scopes: false,
        error_callback: () => setError('Google 창이 닫혔거나 차단되었습니다. 다시 시도해 주세요.'),
        callback: response => {
          const token = response.access_token;
          if (response.error || !token || !google.hasGrantedAllScopes(response, ...calendarScope.split(' '))) {
            setError('캘린더 권한을 허용한 뒤 다시 연결해 주세요.');
            return;
          }
          void perform(async () => {
            if (subject) {
              const identity = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
                headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(15_000),
              });
              if (!identity.ok || (await identity.json()).sub !== subject) {
                throw new Error('달북이에 로그인한 Google 계정으로 캘린더를 연결해 주세요.');
              }
            }
            const list = await listCalendars(token);
            setCalendars(list);
            setSession({ token, expiresAt: Date.now() + (Number(response.expires_in) || 3600) * 1000 });
            setCalendar(list.find(item => item.summary === calendarName) ?? list.find(item => item.primary) ?? list[0]);
          });
        },
      }).requestAccessToken({ prompt: 'select_account' });
    } catch {
      setError('Google 연결을 시작하지 못했습니다.');
    }
  }

  function createCalendar() {
    if (!session || busy || createUncertain || !newName.trim()) return;
    void perform(async () => {
      setCreateUncertain(true);
      try {
        const created = await calendarRequest<GoogleCalendar>(session.token, '/calendars', {
          summary: newName.trim(), timeZone: calendarZone,
        });
        setCalendars(previous => [...previous.filter(item => item.id !== created.id), created]);
        setCreateUncertain(false);
        setCalendar(created);
        setDestination('existing');
        setNotice('캘린더를 만들었어요. 등록할 일정 내용을 확인해 주세요.');
      } catch (reason) {
        if (reason instanceof CalendarError && [400, 401, 403, 429].includes(reason.status)) {
          setCreateUncertain(false);
          throw reason;
        }
        throw new Error('캘린더 생성 결과가 불확실해요. 기존 캘린더 목록을 새로고침해 확인해 주세요.');
      }
    });
  }

  function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    const first = allDay ? start : start + ':00+09:00';
    const last = allDay ? end : end + ':00+09:00';
    if (!title.trim() || !Number.isFinite(Date.parse(first)) || !(Date.parse(last) > Date.parse(first))) {
      setError('제목과 시작·종료 시간을 확인해 주세요.');
      return;
    }
    setDraft({ id: crypto.randomUUID().replaceAll('-', ''), summary: title.trim(), start: first, end: last, allDay });
  }

  function addEvent() {
    if (!session || !calendar || !draft || busy) return;
    const path = calendarPath(calendar.id) + '/events';
    void perform(async () => {
      try {
        await calendarRequest<GoogleEvent>(session.token, path, {
          id: draft.id, summary: draft.summary,
          start: { dateTime: draft.start, timeZone: calendarZone },
          end: { dateTime: draft.end, timeZone: calendarZone },
        });
      } catch (reason) {
        if (!(reason instanceof CalendarError) || reason.status !== 409) throw reason;
        const existing = await calendarRequest<GoogleEvent>(session.token, path + '/' + draft.id);
        if (existing.summary !== draft.summary ||
            Date.parse(existing.start?.dateTime ?? '') !== Date.parse(draft.start) ||
            Date.parse(existing.end?.dateTime ?? '') !== Date.parse(draft.end)) throw reason;
      }
      setDraft(undefined);
      setTitle('');
      setStart('');
      setEnd('');
      setNotice('Google Calendar에 일정을 등록했습니다.');
      setRefresh(value => value + 1);
    });
  }

  function selectEvent(event: GoogleEvent) {
    setTarget(event);
    setDraft(undefined);
    setTitle(event.summary ?? '');
    const toInput = (value: GoogleEvent['start']) => value?.date ??
      (value?.dateTime ? new Date(Date.parse(value.dateTime) + 9 * 3600_000).toISOString().slice(0, 16) : '');
    setStart(toInput(event.start));
    setEnd(toInput(event.end));
    setError('');
  }

  function changeEvent() {
    if (!session || !calendar || !target?.etag || busy || (action !== 'delete' && !draft)) return;
    const removing = action === 'delete';
    const path = calendarPath(calendar.id) + '/events/' + encodeURIComponent(target.id);
    const time = (value: string) => draft?.allDay ? { date: value } : { dateTime: value, timeZone: calendarZone };
    const body = removing || !draft ? undefined : {
      summary: draft.summary, start: time(draft.start), end: time(draft.end),
    };
    void perform(async () => {
      try {
        await calendarRequest(session.token, path, body, { method: removing ? 'DELETE' : 'PATCH', etag: target.etag! });
        setNotice(removing ? '일정을 삭제했어요.' : '일정을 수정했어요.');
      } finally {
        setTarget(undefined);
        setDraft(undefined);
        setRefresh(value => value + 1);
      }
    });
  }

  return (
    <section className="chat-tool-controls" aria-label="Google 캘린더">
      <h2>Google 캘린더</h2>
      {clientId && googleLoadError && <p role="alert">Google 연결 모듈을 불러오지 못했습니다.</p>}
      {!clientId && <p className="hint">Google 연결 설정 후 캘린더를 사용할 수 있어요.</p>}
      {clientId && !session && <button disabled={!googleReady || busy} onClick={connect}>Google 계정 연결</button>}
      {session && <>
        <div className="row wrap">
          <strong>{calendars.find(item => item.primary)?.summary ?? '연결된 Google 계정'}</strong>
          <button className="secondary" disabled={busy} onClick={() => {
            disconnect(); setError(''); setNotice('이 화면의 Google 연결을 종료했습니다.');
          }}>연결 종료</button>
        </div>
        {action === 'add' && <div className="row wrap">
          <button className="secondary" disabled={busy} aria-pressed={destination === 'existing'}
            onClick={() => { setDestination('existing'); setDraft(undefined); }}>기존 캘린더에 넣기</button>
          <button className="secondary" disabled={busy} aria-pressed={destination === 'new'}
            onClick={() => { setDestination('new'); setDraft(undefined); }}>새 캘린더 만들기</button>
        </div>}
        {action === 'add' && destination === 'new' && <>
          <label htmlFor="new-calendar-name">새 캘린더 이름</label>
          <input id="new-calendar-name" maxLength={100} value={newName} disabled={busy || createUncertain}
            onChange={event => setNewName(event.target.value)} />
          <button disabled={busy || createUncertain || !newName.trim()} onClick={createCalendar}>확인하고 캘린더 만들기</button>
        </>}
        {createUncertain && <button className="secondary" disabled={busy} onClick={() => void perform(async () => {
          const list = await listCalendars(session.token);
          const matches = list.filter(item => item.summary === newName.trim());
          setCalendars(list);
          if (matches.length === 1) setCalendar(matches[0]);
          setDestination('existing');
          setCreateUncertain(false);
          setNotice('목록을 갱신했어요. 캘린더를 확인해 주세요.');
        })}>기존 캘린더 목록 새로고침</button>}
        {(action !== 'add' || destination === 'existing') && <>
          <label htmlFor="calendar-destination">캘린더 선택</label>
          <select id="calendar-destination" disabled={busy} value={calendar?.id ?? ''}
            onChange={event => {
              setCalendar(calendars.find(item => item.id === event.target.value));
              setTarget(undefined); setDraft(undefined); setError('');
            }}>
            {!calendar && <option value="">캘린더를 선택해 주세요</option>}
            {calendars.map(item => <option key={item.id} value={item.id}>
              {item.summary}{item.primary ? ' (기본)' : ''}
            </option>)}
          </select>
        </>}
        {calendar && action !== 'add' && <>
          <div className="row wrap mt-3">
            <button className={period === 'week' ? undefined : 'secondary'} aria-pressed={period === 'week'}
              disabled={busy} onClick={() => { setPeriod('week'); setOffset(0); setTarget(undefined); setDraft(undefined); }}>주간</button>
            <button className={period === 'month' ? undefined : 'secondary'} aria-pressed={period === 'month'}
              disabled={busy} onClick={() => { setPeriod('month'); setOffset(0); setTarget(undefined); setDraft(undefined); }}>월간</button>
            <button className="secondary" disabled={busy} onClick={() => { setOffset(value => value - 1); setTarget(undefined); setDraft(undefined); }}>이전</button>
            <button className="secondary" disabled={busy} onClick={() => { setOffset(value => value + 1); setTarget(undefined); setDraft(undefined); }}>다음</button>
            <button className="secondary" disabled={busy} onClick={() => {
              setError(''); setTarget(undefined); setDraft(undefined); setRefresh(value => value + 1);
            }}>새로고침</button>
            <span>{range.label}</span>
          </div>
          {loading || (!error && loadedRange !== rangeKey) ? <p>일정을 불러오는 중입니다.</p>
            : events.length ? <ul className="history">{events.map(event =>
              <li key={event.id}>
                <strong>{event.summary || '제목 없음'}</strong><span>{displayDate(event.start)}</span>
                {action !== 'view' && event.etag && (!event.eventType || event.eventType === 'default') &&
                  <button className="secondary" disabled={busy} onClick={() => selectEvent(event)}>
                    {action === 'edit' ? '이 일정 수정' : '이 일정 삭제'}
                  </button>}
              </li>)}</ul>
              : !error && <p className="hint">이 기간에 등록된 일정이 없습니다.</p>}
        </>}
        {calendar && ((action === 'add' && destination === 'existing') || (action === 'edit' && target)) && <>
          <form onSubmit={preview}>
            <label htmlFor="event-title">일정 제목</label>
            <input id="event-title" maxLength={200} required value={title}
              onChange={event => { setDraft(undefined); setTitle(event.target.value); }} />
            <div className="columns">
              <div><label htmlFor="event-start">시작 (한국 시간)</label><input id="event-start" type={allDay ? 'date' : 'datetime-local'} required
                value={start} onChange={event => { setDraft(undefined); setStart(event.target.value); }} /></div>
              <div><label htmlFor="event-end">{allDay ? '종료 다음 날' : '종료 (한국 시간)'}</label><input id="event-end" type={allDay ? 'date' : 'datetime-local'} required
                value={end} onChange={event => { setDraft(undefined); setEnd(event.target.value); }} /></div>
            </div>
            <button className="mt-3" disabled={busy}>{action === 'edit' ? '수정 내용 확인' : '등록 내용 확인'}</button>
          </form>
          {draft && <div className="restore">
            <p>{calendar.summary} · {action === 'edit' ? `‘${target?.summary || '제목 없음'}’ → ` : ''}‘{draft.summary}’</p>
            <p>{allDay ? draft.start : displayDate({ dateTime: draft.start })} ~ {allDay ? draft.end : displayDate({ dateTime: draft.end })}</p>
            {target?.recurringEventId && <p>선택한 회차만 바꿔요.</p>}
            {action === 'edit' && <p>참석자가 있으면 Google에서 변경 알림을 보낼 수 있어요.</p>}
            <div className="row">
              <button disabled={busy} onClick={action === 'edit' ? changeEvent : addEvent}>
                {action === 'edit' ? '확인하고 수정' : '확인하고 등록'}
              </button>
              <button className="secondary" disabled={busy} onClick={() => setDraft(undefined)}>취소</button>
            </div>
          </div>}
        </>}
        {calendar && action === 'delete' && target && <div className="restore">
          <p>{calendar.summary} · ‘{target.summary || '제목 없음'}’ · {displayDate(target.start)}</p>
          {target.recurringEventId && <p>선택한 회차만 지워요.</p>}
          <p>참석자가 있으면 Google에서 변경 알림을 보낼 수 있어요.</p>
          <button disabled={busy} onClick={changeEvent}>확인하고 삭제</button>
          <button className="secondary" disabled={busy} onClick={() => setTarget(undefined)}>취소</button>
        </div>}
      </>}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
