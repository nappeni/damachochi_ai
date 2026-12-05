'use client';

import { useEffect, useState, type FormEvent } from 'react';
import type { ChatTool } from '../lib/chat-tools';
import {
  CalendarError, calendarName, calendarPath, calendarRequest, calendarScope, calendarZone, dateRange,
  type GoogleCalendar, type GoogleEvent, type OAuthClient,
} from '../lib/google-calendar';

const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
const storageKey = 'turtle:google-calendar:' + clientId;
const dateFormat = new Intl.DateTimeFormat('ko-KR', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: calendarZone,
});
const displayDate = (value: GoogleEvent['start']) =>
  value?.dateTime ? dateFormat.format(new Date(value.dateTime)) : value?.date ?? '';
const oauth = () => (window as Window & { google?: { accounts: { oauth2: OAuthClient } } }).google?.accounts.oauth2;

type Draft = { id: string; summary: string; start: string; end: string };
type Session = { token: string; expiresAt: number };

export default function Calendar({ googleReady, googleLoadError, request }: {
  googleReady: boolean; googleLoadError: boolean; request?: Extract<ChatTool, { kind: 'calendar' }>;
}) {
  const [session, setSession] = useState<Session>();
  const [calendar, setCalendar] = useState<GoogleCalendar>();
  const [events, setEvents] = useState<GoogleEvent[]>([]);
  const [period, setPeriod] = useState<'week' | 'month'>('week');
  const [offset, setOffset] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [title, setTitle] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [draft, setDraft] = useState<Draft>();
  const [recoverId, setRecoverId] = useState('');
  const [createUncertain, setCreateUncertain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const range = dateRange(period, offset);

  useEffect(() => {
    if (!request) return;
    setPeriod(request.period);
    setOffset(0);
    setDraft(undefined);
  }, [request]);

  function disconnect() {
    setSession(undefined);
    setCalendar(undefined);
    setEvents([]);
    setDraft(undefined);
    setTitle('');
    setStart('');
    setEnd('');
    setRecoverId('');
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
  }, [calendar, session, range.timeMin, range.timeMax, refresh]);

  async function attach(token: string, id: string) {
    const result = await calendarRequest<GoogleCalendar>(token, calendarPath(id));
    if (result.summary !== calendarName) throw new Error(`‘${calendarName}’ 캘린더 ID를 입력해 주세요.`);
    localStorage.setItem(storageKey, result.id);
    setCreateUncertain(false);
    setCalendar(result);
    setDraft(undefined);
  }

  async function perform(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (reason) {
      if (reason instanceof CalendarError && reason.status === 401) disconnect();
      setError(reason instanceof Error ? reason.message : 'Google 요청을 완료하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }

  function connect() {
    const google = oauth();
    if (!google || !clientId) return;
    setError('');
    try {
      google.initTokenClient({
        client_id: clientId,
        scope: calendarScope,
        include_granted_scopes: false,
        error_callback: () => setError('Google 창이 닫혔거나 차단되었습니다. 다시 시도해 주세요.'),
        callback: response => {
          const token = response.access_token;
          if (response.error || !token || !google.hasGrantedAllScopes(response, calendarScope)) {
            setError('전용 캘린더 권한을 허용한 뒤 다시 연결해 주세요.');
            return;
          }
          void perform(async () => {
            setSession({ token, expiresAt: Date.now() + (Number(response.expires_in) || 3600) * 1000 });
            const saved = localStorage.getItem(storageKey);
            setCreateUncertain(saved === 'pending');
            if (saved && saved !== 'pending') await attach(token, saved);
          });
        },
      }).requestAccessToken({ prompt: 'select_account' });
    } catch {
      setError('Google 연결을 시작하지 못했습니다.');
    }
  }

  function createCalendar() {
    if (!session || createUncertain) return;
    void perform(async () => {
      localStorage.setItem(storageKey, 'pending');
      setCreateUncertain(true);
      try {
        const created = await calendarRequest<GoogleCalendar>(session.token, '/calendars', {
          summary: calendarName, timeZone: calendarZone,
        });
        localStorage.setItem(storageKey, created.id);
        setCreateUncertain(false);
        setCalendar(created);
        setNotice('전용 캘린더를 만들었습니다.');
      } catch (reason) {
        if (reason instanceof CalendarError && [400, 401, 403, 429].includes(reason.status)) {
          localStorage.removeItem(storageKey);
          setCreateUncertain(false);
          throw reason;
        }
        throw new Error('생성 결과를 확인하지 못했습니다. Google Calendar에 생성됐는지 확인하고 캘린더 ID를 연결해 주세요.');
      }
    });
  }

  function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    const first = start + ':00+09:00';
    const last = end + ':00+09:00';
    if (!title.trim() || !Number.isFinite(Date.parse(first)) || !(Date.parse(last) > Date.parse(first))) {
      setError('제목과 시작·종료 시간을 확인해 주세요.');
      return;
    }
    setDraft({ id: crypto.randomUUID().replaceAll('-', ''), summary: title.trim(), start: first, end: last });
  }

  function addEvent() {
    if (!session || !calendar || !draft) return;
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

  return (
    <section className="chat-tool-controls" aria-label="Google 캘린더">
      <h2>Google 캘린더</h2>
      {clientId && googleLoadError && <p role="alert">Google 연결 모듈을 불러오지 못했습니다.</p>}
      {!clientId && <p className="hint">Google 연결 설정 후 전용 캘린더를 사용할 수 있습니다.</p>}
      {clientId && !session && <button disabled={!googleReady || busy} onClick={connect}>Google 계정 연결</button>}
      {session && <>
        <div className="row wrap">
          <strong>{calendar?.summary ?? '전용 캘린더 설정'}</strong>
          <button className="secondary" disabled={busy} onClick={() => {
            disconnect(); setError(''); setNotice('이 화면의 Google 연결을 종료했습니다.');
          }}>연결 종료</button>
        </div>
        {!calendar && <>
          <p className="hint">‘다마고치 일정’ 전용 캘린더를 만들거나 기존 전용 캘린더를 연결할 수 있습니다.</p>
          {createUncertain && <p>이전 생성 결과를 Google Calendar에서 확인한 뒤 캘린더 ID로 연결해 주세요.</p>}
          <button disabled={busy || createUncertain} onClick={createCalendar}>다마고치 일정 만들기</button>
          <form onSubmit={event => {
            event.preventDefault();
            if (recoverId.trim()) void perform(() => attach(session.token, recoverId.trim()));
          }}>
            <label htmlFor="calendar-id">이미 만든 캘린더 ID</label>
            <div className="row">
              <input id="calendar-id" value={recoverId} onChange={event => setRecoverId(event.target.value)} />
              <button className="secondary" disabled={busy || !recoverId.trim()}>캘린더 연결</button>
            </div>
          </form>
        </>}
        {calendar && request?.action !== 'add' && <>
          <div className="row wrap mt-3">
            <button className={period === 'week' ? undefined : 'secondary'} aria-pressed={period === 'week'}
              onClick={() => { setPeriod('week'); setOffset(0); }}>주간</button>
            <button className={period === 'month' ? undefined : 'secondary'} aria-pressed={period === 'month'}
              onClick={() => { setPeriod('month'); setOffset(0); }}>월간</button>
            <button className="secondary" onClick={() => setOffset(value => value - 1)}>이전</button>
            <button className="secondary" onClick={() => setOffset(value => value + 1)}>다음</button>
            <button className="secondary" onClick={() => { setError(''); setRefresh(value => value + 1); }}>새로고침</button>
            <span>{range.label}</span>
          </div>
          {loading ? <p>일정을 불러오는 중입니다.</p>
            : events.length ? <ul className="history">{events.map(event =>
              <li key={event.id}><strong>{event.summary || '제목 없음'}</strong><span>{displayDate(event.start)}</span></li>)}</ul>
              : !error && <p className="hint">이 기간에 등록된 일정이 없습니다.</p>}
        </>}
        {calendar && request?.action === 'add' && <>
          <form onSubmit={preview}>
            <label htmlFor="event-title">일정 제목</label>
            <input id="event-title" maxLength={200} required value={title}
              onChange={event => { setDraft(undefined); setTitle(event.target.value); }} />
            <div className="columns">
              <div><label htmlFor="event-start">시작 (한국 시간)</label><input id="event-start" type="datetime-local" required
                value={start} onChange={event => { setDraft(undefined); setStart(event.target.value); }} /></div>
              <div><label htmlFor="event-end">종료 (한국 시간)</label><input id="event-end" type="datetime-local" required
                value={end} onChange={event => { setDraft(undefined); setEnd(event.target.value); }} /></div>
            </div>
            <button className="mt-3" disabled={busy}>등록 내용 확인</button>
          </form>
          {draft && <div className="restore">
            <p>{calendar.summary}에 ‘{draft.summary}’ 등록</p>
            <p>{displayDate({ dateTime: draft.start })} ~ {displayDate({ dateTime: draft.end })}</p>
            <div className="row">
              <button disabled={busy} onClick={addEvent}>확인하고 등록</button>
              <button className="secondary" disabled={busy} onClick={() => setDraft(undefined)}>취소</button>
            </div>
          </div>}
        </>}
      </>}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
