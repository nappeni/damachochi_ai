'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { createBackup, readBackup } from '../lib/backup';
import {
  activities, defaultCompanionName, emptyJournal, firstMeeting, growth, lessons, maximumCompanionNameLength, profile, reply,
  type Activity, type Entry, type Journal, type Lesson,
} from '../lib/companion';
import { journalTransaction } from '../lib/storage';
import { calculationAnswer, exchangeAnswer, parseConversion, todayAnswer, weatherAnswer, weatherLocation } from '../lib/quick-answers';
import Calendar from './calendar';
import PlaceSearch from './place-search';

const dateFormat = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' });

export default function Home() {
  const [journal, setJournal] = useState<Journal>();
  const [message, setMessage] = useState('');
  const [weatherPrompt, setWeatherPrompt] = useState(false);
  const [weather, setWeather] = useState('');
  const [now, setNow] = useState(0);
  const [nameDraft, setNameDraft] = useState<string>();
  const [lesson, setLesson] = useState<Lesson>('간결하게');
  const [editing, setEditing] = useState<string>();
  const [password, setPassword] = useState('');
  const [file, setFile] = useState<File>();
  const [pendingRestore, setPendingRestore] = useState<Journal>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const refresh = () => {
      setNow(Date.now());
      void journalTransaction().then(data => {
        if (active) setJournal(data);
      }).catch(() => {
        if (active) setError('로컬 저장소를 열 수 없습니다. 브라우저 설정을 확인해 주세요.');
      });
    };
    refresh();
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  const entries = journal?.entries ?? [];
  const companionName = journal?.companionName ?? defaultCompanionName;
  const metAt = journal && firstMeeting(journal);
  const age = growth(metAt, now);
  const current = profile(journal ?? emptyJournal, now);
  const disabled = !journal || busy;
  const activityDisabled = disabled || metAt === undefined;

  async function perform(operation: () => Promise<void>) {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await operation();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '처리 중 오류가 발생했습니다.');
    } finally {
      setBusy(false);
    }
  }

  async function save(update: (entries: Entry[], journal: Journal) => Entry[], success: string) {
    const next = await journalTransaction(previous => ({
      ...previous, metAt: firstMeeting(previous), entries: update(previous.entries, previous),
    }));
    setJournal(next);
    setPendingRestore(undefined);
    setStatus(success);
  }

  function add(entries: Entry[], entry: Omit<Entry, 'id' | 'at'>) {
    if (entries.length >= 20_000) throw new Error('저장 가능한 기록 수를 초과했습니다.');
    return [...entries, { ...entry, id: crypto.randomUUID(), at: Date.now() }];
  }

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = message.trim();
    if (!text || activityDisabled) return;
    setWeatherPrompt(false);
    setWeather('');
    if (/날씨/.test(text) && !/내일|모레|어제|다음\s*주/.test(text)) {
      setError('');
      setStatus('');
      setWeatherPrompt(true);
      setMessage('');
      return;
    }
    void perform(async () => {
      let answer: string | undefined;
      const conversion = parseConversion(text) ??
        (/^(?:오늘\s*)?(?:달러|엔화?|유로|위안화?|파운드|[A-Za-z]{3})\s*환율[?\s]*$/i.test(text)
          ? parseConversion('1 ' + text.replace(/오늘\s*|\s*환율[?\s]*$/g, '') + ' 원') : undefined);
      if (conversion) {
        try {
          answer = await exchangeAnswer(conversion);
        } catch {
          answer = '기준 환율을 가져오지 못했어요. 통화 이름을 확인하거나 잠시 후 다시 요청해 주세요.';
        }
      } else if (/오늘\s*(?:날짜|몇\s*월|며칠|무슨\s*요일)|지금\s*(?:날짜|며칠)/.test(text)) {
        answer = todayAnswer();
      } else {
        try {
          answer = calculationAnswer(text);
        } catch (reason) {
          answer = reason instanceof Error ? reason.message : '숫자와 연산 기호를 확인해 주세요.';
        }
        if (!answer && /환율|환전|환산/.test(text)) answer = '예를 들어 “100달러를 원으로”라고 적어 주세요.';
        if (!answer && /날씨/.test(text)) answer = '현재는 오늘 날씨를 확인할 수 있어요. “오늘 날씨”라고 물어봐 주세요.';
      }
      await save((previous, saved) => add(previous, {
        kind: 'chat', text: `나: ${text}\n${companionName}: ${answer ?? reply(profile(saved, now).personality)}`,
      }), '대화를 저장했습니다.');
      setMessage('');
    });
  }

  function lookUpWeather() {
    setWeatherPrompt(false);
    void perform(async () => {
      const coords = await weatherLocation();
      try {
        setWeather(await weatherAnswer(coords));
      } catch {
        setError('날씨를 불러오지 못했어요. 잠시 후 다시 시도하거나 날씨 앱에서 확인해 주세요.');
      }
    });
  }

  function meet() {
    void perform(async () => {
      const met = Date.now();
      setJournal(await journalTransaction(previous => ({
        ...previous, metAt: firstMeeting(previous) ?? met,
      })));
      setNow(met);
      setPendingRestore(undefined);
      setStatus(`${companionName}: 만나서 반가워요! 우리 천천히 친해져요.`);
    });
  }

  function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextName = nameDraft?.trim();
    if (disabled || !nextName || nextName.length > maximumCompanionNameLength) return;
    void perform(async () => {
      setJournal(await journalTransaction(previous => ({ ...previous, companionName: nextName })));
      setPendingRestore(undefined);
      setNameDraft(undefined);
      setStatus(`이름을 ‘${nextName}’로 저장했어요.`);
    });
  }

  function teach(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (activityDisabled) return;
    void perform(async () => {
      const text = `답변은 ${lesson}`;
      await save(previous => editing
        ? previous.map(entry => entry.id === editing ? { ...entry, value: lesson, text } : entry)
        : add(previous, { kind: 'lesson', text, value: lesson }), '교육 내용을 저장했습니다.');
      setEditing(undefined);
    });
  }

  function complete(activity: Activity) {
    void perform(() => save(previous => add(previous, {
      kind: 'activity', value: activity, text: `${activities[activity].label} 모의 업무 완료`,
    }), `${activities[activity].label} 활동을 저장했습니다.`));
  }

  function exportBackup() {
    void perform(async () => {
      const blob = await createBackup(await journalTransaction(), password);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'turtle-companion.turtlebackup';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setPassword('');
      setStatus('암호화 백업을 내보냈습니다.');
    });
  }

  function prepareRestore() {
    if (!file) return;
    void perform(async () => {
      setPendingRestore(await readBackup(file, password));
      setPassword('');
    });
  }

  function restore() {
    if (!pendingRestore) return;
    void perform(async () => {
      setJournal(await journalTransaction(() => pendingRestore));
      setNameDraft(undefined);
      setPendingRestore(undefined);
      setStatus('백업으로 복원했습니다.');
    });
  }

  return (
    <main>
      <header className="hero">
        <div className="avatar" aria-hidden="true" style={{ fontSize: age.size }}>🐢</div>
        <div>
          <h1 className="break-all">{companionName}</h1>
          <p>대화하고 함께 일하며 성장하는 나의 거북이 비서</p>
          {metAt !== undefined && <p>{age.stage} · 함께한 지 {age.days === 0 ? '첫날' : age.days + '일'}</p>}
          {nameDraft === undefined &&
            <button type="button" className="secondary mt-2" disabled={disabled}
              onClick={() => setNameDraft(companionName)}>이름 바꾸기</button>}
        </div>
      </header>
      {journal && metAt === undefined && (
        <section className="card" aria-label="첫 만남">
          <h2>어린 거북과 첫 만남</h2>
          <p>“안녕하세요! 저는 {companionName}예요. 우리 천천히 친해져요.”</p>
          <button type="button" className="mt-2" disabled={disabled} onClick={meet}>처음 인사하기</button>
        </section>
      )}
      {nameDraft !== undefined && (
        <form className="card" onSubmit={rename}>
          <label htmlFor="companion-name">거북이 이름</label>
          <div className="row wrap">
            <input id="companion-name" required maxLength={maximumCompanionNameLength} value={nameDraft}
              onChange={event => setNameDraft(event.target.value)} />
            <button disabled={disabled || !nameDraft.trim()}>이름 저장</button>
            <button type="button" className="secondary" onClick={() => setNameDraft(undefined)}>취소</button>
          </div>
        </form>
      )}
      <section className="card" aria-label="거북이 상태">
        <h2>현재 상태 <span>{busy ? '처리 중' : journal ? '대기' : '불러오는 중'}</span></h2>
        <dl className="profile">
          <div><dt>말투</dt><dd>{current.personality}</dd></div>
          <div><dt>취미</dt><dd>{current.hobby}</dd></div>
          <div><dt>직업</dt><dd>{current.job}</dd></div>
        </dl>
        {(current.lessonReason || current.activityReason) && (
          <p className="hint">변화 이유 {[current.lessonReason, current.activityReason].filter(Boolean).join(' · ')}</p>
        )}
      </section>
      <div className="columns">
        <section className="card">
          <h2>대화 <span>모의 응답</span></h2>
          <ol className="chat" aria-label="최근 대화">
            {entries.filter(entry => entry.kind === 'chat').slice(-8)
              .map(entry => <li key={entry.id}>{entry.text}</li>)}
          </ol>
          <form onSubmit={send}>
            <label htmlFor="message">거북이에게 할 말</label>
            <div className="row">
              <input id="message" value={message} maxLength={1000}
                onChange={event => setMessage(event.target.value)} />
              <button disabled={activityDisabled || !message.trim()}>보내기</button>
            </div>
          </form>
          {weatherPrompt && <div className="restore">
            <p>오늘 날씨를 알아보려면 현재 위치가 필요해요. 대략적인 위치를 Open-Meteo에 보내도 될까요?</p>
            <div className="row wrap">
              <button disabled={busy} onClick={lookUpWeather}>위치 사용 허용</button>
              <button className="secondary" onClick={() => {
                setWeatherPrompt(false);
                setWeather('괜찮아요. 위치 공유 없이 쓰는 날씨 앱에서 지역을 직접 찾아보세요.');
              }}>건너뛰기</button>
            </div>
          </div>}
          {weather && <div className="restore" role="status">
            <p>{weather}</p>
            {weather.startsWith('오늘 주변') && <a className="underline" href="https://open-meteo.com/">출처 Open-Meteo</a>}
          </div>}
        </section>
        <section className="card">
          <h2>교육과 공동 활동</h2>
          <form onSubmit={teach}>
            <label htmlFor="lesson">답변 방식</label>
            <div className="row">
              <select id="lesson" value={lesson} onChange={event => setLesson(event.target.value as Lesson)}>
                {lessons.map(item => <option key={item}>{item}</option>)}
              </select>
              <button disabled={activityDisabled}>{editing ? '수정 저장' : '가르치기'}</button>
              {editing && <button type="button" className="secondary" onClick={() => setEditing(undefined)}>취소</button>}
            </div>
          </form>
          <h3>함께 완료한 모의 업무 기록</h3>
          <div className="row wrap">
            {(Object.keys(activities) as Activity[]).map(activity =>
              <button className="secondary" disabled={activityDisabled} key={activity} onClick={() => complete(activity)}>
                {activities[activity].label}
              </button>)}
          </div>
          <p className="hint">여러 날에 걸쳐 함께한 활동이 쌓이면 취미와 직업이 생겨요.</p>
        </section>
      </div>
      <section className="card">
        <h2>성장 기록</h2>
        {!entries.some(entry => entry.kind !== 'chat') && <p className="hint">교육하거나 모의 업무를 함께하면 기록이 생깁니다.</p>}
        <ol className="history">
          {entries.filter(entry => entry.kind !== 'chat').toReversed().map(entry => (
            <li key={entry.id}>
              <div><strong>{entry.text}</strong><small>{dateFormat.format(entry.at)}{entry.undone ? ' · 되돌림' : ''}</small></div>
              <div className="row">
                {!entry.undone && <button className="secondary" disabled={disabled} onClick={() => {
                  void perform(() => save(previous => previous.map(item =>
                    item.id === entry.id ? { ...item, undone: true } : item), '이 변화를 되돌렸습니다.'));
                }}>되돌리기</button>}
                {entry.kind === 'lesson' && <>
                  {!entry.undone && <button className="secondary" disabled={disabled}
                    onClick={() => { setLesson(entry.value as Lesson); setEditing(entry.id); document.getElementById('lesson')?.focus(); }}>수정</button>}
                  <button className="secondary" disabled={disabled} onClick={() => {
                    void perform(async () => {
                      await save(previous => previous.filter(item => item.id !== entry.id), '교육 기록을 삭제했습니다.');
                      if (editing === entry.id) setEditing(undefined);
                    });
                  }}>삭제</button>
                </>}
              </div>
            </li>
          ))}
        </ol>
      </section>
      <Calendar />
      <PlaceSearch />
      <details className="card">
        <summary>암호화 백업 및 복원</summary>
        <label htmlFor="backup-password">백업 암호</label>
        <input id="backup-password" type="password" autoComplete="off" maxLength={256}
          value={password} onChange={event => setPassword(event.target.value)} />
        <p className="hint">8자 이상으로 내보내세요. 복원할 때 같은 암호가 필요합니다.</p>
        <button disabled={disabled || password.length < 8} onClick={exportBackup}>백업 내보내기</button>
        <label htmlFor="backup-file">복원할 백업 파일</label>
        <input id="backup-file" type="file" accept=".turtlebackup" onChange={event => {
          setFile(event.target.files?.[0]);
          setPendingRestore(undefined);
        }} />
        <button className="secondary" disabled={disabled || !file || !password} onClick={prepareRestore}>백업 확인</button>
        {pendingRestore && <div className="restore">
          <p>백업 기록 {pendingRestore.entries.length}개로 현재 기록 전체를 교체합니다.</p>
          <div className="row">
            <button disabled={disabled} onClick={restore}>교체하고 복원</button>
            <button className="secondary" onClick={() => setPendingRestore(undefined)}>취소</button>
          </div>
        </div>}
      </details>
      <div className="feedback" aria-live="polite">
        {status && <p role="status">{status}</p>}
        {error && <p role="alert">{error}</p>}
      </div>
    </main>
  );
}
