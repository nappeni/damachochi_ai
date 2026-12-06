'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import Script from 'next/script';
import { createBackup, readBackup } from '../lib/backup';
import {
  activities, defaultCompanionName, emptyJournal, firstMeeting, growth, lessons, maximumCompanionNameLength, profile, reply, validCitation,
  type Activity, type Citation, type Entry, type Journal, type Lesson,
} from '../lib/companion';
import { journalTransaction, restoreConflictArchive } from '../lib/storage';
import { calculationAnswer, exchangeAnswer, parseConversion, placeWeather, todayAnswer, weatherAnswer, weatherLocation, weatherRequest } from '../lib/quick-answers';
import Calendar from './calendar';
import GoogleDocument from './google-document';
import MemoryPanel from './memory-panel';
import PlaceSearch from './place-search';
import CompanionAvatar from './turtle';
import GoogleSignIn from './google-sign-in';
import { cleanAssistantOutput } from '../lib/assistant-output';
import { chatTool, toolIntro, type ChatTool } from '../lib/chat-tools';
import { useJournalSync } from './use-journal-sync';
import { SyncArchivePreview, SyncConflictPanel } from './sync-conflict';
import { beginGame, gameNames, playRequest, playTurn, type Game, type GameName } from '../lib/play';
import { isPlaceRecommendation, kakaoSearchLink, recommendationPlaces } from '../lib/place-recommendation';
import { careActions, careFood, careRequest, foodMenu, foods, type CareAction, type Food } from '../lib/care';
import { appearances, defaultAppearance, type Appearance } from '../lib/appearance';
import { reactions, requestedReaction, type Reaction } from '../lib/character-reactions';

const dateFormat = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' });
const aiService = process.env.NEXT_PUBLIC_DALBUKI_AI_URL?.replace(/\/$/, '');
const calendarClient = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
const syncPreference = 'dalbuki:sync-enabled';
type AiMode = { mode: 'key' } | { mode: 'google'; clientId: string; byok: boolean; hosted?: boolean };
type AiTurn = { role: 'user' | 'assistant'; content: string };
type GoogleSession = { credential: string; scope: string; syncEnabled: boolean };
class AIAuthenticationError extends Error {}

function CitedAnswer({ answer, citations = [], placeRecommendation = false }: {
  answer: string; citations?: Citation[]; placeRecommendation?: boolean;
}) {
  const clean = cleanAssistantOutput(answer, citations);
  const places = placeRecommendation ? recommendationPlaces(clean.text, clean.citations) : [];
  let cursor = 0;
  return <><p>{clean.citations.sort((a, b) => (a.at ?? clean.text.length) - (b.at ?? clean.text.length)).map((source, index) => {
    const end = Math.min(source.at ?? clean.text.length, clean.text.length);
    const text = clean.text.slice(cursor, end);
    cursor = end;
    return <span key={index}>{text}{' '}
      <a className="underline text-sm" href={source.url} target="_blank" rel="noreferrer">[{source.title}]</a>
    </span>;
  })}{clean.text.slice(cursor)}</p>
    {places.length > 0 && <ul className="mt-2 list-none p-0">
      {places.map((place, index) => <li key={index}>
        <a className="underline text-sm" href={kakaoSearchLink(place)} target="_blank" rel="noreferrer">
          {place} 카카오맵에서 검색
        </a>
      </li>)}
    </ul>}
  </>;
}

function conversationParts(entry: Entry) {
  const [sent, ...response] = entry.text.split('\n');
  return { question: sent.replace(/^나: /, ''), answer: response.join('\n').replace(/^[^:\n]+: /, '') };
}


async function askAI(key: string, providerKey: string, message: string, history: AiTurn[], preference: string,
  options?: { mode: 'document-create' } | { mode: 'document-edit'; excerpt: string; consent: true }
    | { mode: 'translation' } | { memories: string[]; memoryConsent: true }) {
  const response = await fetch(aiService + '/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json', Authorization: 'Bearer ' + key,
      ...(providerKey ? { 'X-OpenAI-Key': providerKey } : {}),
    },
    body: JSON.stringify({ message, history, preference, ...options }),
    signal: AbortSignal.timeout(85_000),
  });
  const result = await response.json();
  if (response.status === 401) throw new AIAuthenticationError(result.error);
  if (!response.ok || typeof result.text !== 'string' || !Array.isArray(result.citations)) {
    throw new Error(typeof result.error === 'string' ? result.error : 'AI 응답을 가져오지 못했어요. 다시 시도해 주세요.');
  }
  return { text: result.text as string, citations: (result.citations as unknown[]).filter(validCitation).slice(0, 8) };
}

export default function Home() {
  const [mode, setMode] = useState<AiMode>();
  const [retry, setRetry] = useState(0);
  const [checking, setChecking] = useState(Boolean(aiService));
  const [session, setSession] = useState<GoogleSession>();
  const [googleReady, setGoogleReady] = useState(false);
  const [googleLoadError, setGoogleLoadError] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [syncEnabled, setSyncEnabled] = useState(true);

  useEffect(() => {
    try { setSyncEnabled(localStorage.getItem(syncPreference) !== 'false'); }
    catch { /* The login choice still applies to this session. */ }
  }, []);

  useEffect(() => {
    if (!aiService) return;
    const controller = new AbortController();
    void fetch(aiService + '/auth-mode', {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(85_000)]),
    }).then(async response => {
      if (!response.ok) throw new Error();
      const next = await response.json();
      if (!(next.mode === 'key' || (next.mode === 'google' && typeof next.clientId === 'string'))) throw new Error();
      if (!controller.signal.aborted) setMode(next);
    }).catch(() => {
      if (!controller.signal.aborted) setLoginError('달북이 서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.');
    }).finally(() => { if (!controller.signal.aborted) setChecking(false); });
    return () => controller.abort();
  }, [retry]);

  async function signIn(credential: string) {
    if (signingIn) return;
    setSigningIn(true);
    setLoginError('');
    try {
      const response = await fetch(aiService + '/connect', {
        method: 'POST', headers: { Authorization: 'Bearer ' + credential }, signal: AbortSignal.timeout(85_000),
      });
      const result = await response.json();
      if (!response.ok || !/^[a-f0-9]{64}$/.test(result.account ?? '')) {
        setLoginError(result.error ?? '로그인을 완료하지 못했어요. 잠시 후 다시 시도해 주세요.');
        return;
      }
      setSession({ credential, scope: 'google:' + result.account, syncEnabled });
    } catch {
      setLoginError('달북이 서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.');
    } finally {
      setSigningIn(false);
    }
  }

  const hosted = mode?.mode === 'google' && mode.hosted;
  if (!aiService || (mode && !hosted)) return <DalbukiChat initialMode={mode} />;

  return <>
    {hosted && <Script id="google-identity" src="https://accounts.google.com/gsi/client" strategy="afterInteractive"
      onReady={() => setGoogleReady(true)} onError={() => setGoogleLoadError(true)} />}
    {session ? <DalbukiChat key={session.scope} initialMode={mode} session={session}
      managedGoogle={{ googleReady, googleLoadError }}
      onSignOut={message => { setSession(undefined); setLoginError(message ?? ''); }} />
      : <main className="login-page">
        <section className="login-panel" aria-label="달북이 로그인">
          <div className="login-brand">
            <svg className="login-logo" viewBox="0 0 96 96" aria-hidden="true">
              <rect width="96" height="96" rx="29" fill="#dcebd7" />
              <path d="M60 16a13 13 0 1 0 14 18 13 13 0 0 1-14-18Z" fill="#e7af51" />
              <path d="M73 23v8m-4-4h8" stroke="#976829" strokeWidth="1.5" strokeLinecap="round" />
              <ellipse cx="49" cy="72" rx="29" ry="5" fill="#c8ddc2" />
              <ellipse cx="41" cy="66" rx="8" ry="7" fill="#6f9b61" />
              <ellipse cx="65" cy="66" rx="8" ry="7" fill="#6f9b61" />
              <path d="M32 63a22 22 0 0 1 44 0c0 4-44 4-44 0Z" fill="#285b43" />
              <path d="m44 52 9-6 10 6-4 9H48Z" fill="#75a26a" />
              <path d="M34 64h40" stroke="#f1cc82" strokeWidth="3" strokeLinecap="round" />
              <circle cx="31" cy="60" r="12" fill="#a8cb83" />
              <circle cx="27" cy="57" r="1.8" fill="#203a2c" />
              <path d="M25 63q3 3 6 0" fill="none" stroke="#315841" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <h1>달북이</h1>
            <p>Google 계정으로 로그인하고<br />달북이와 이야기를 시작해요.</p>
          </div>
          <div className="login-actions">
          {checking && <p role="status">달북이 서버에 연결하고 있어요.</p>}
          {hosted && !googleLoadError && <>
            <label className="login-sync">
              <input type="checkbox" checked={syncEnabled} disabled={signingIn}
                onChange={event => {
                  const enabled = event.target.checked;
                  setSyncEnabled(enabled);
                  try { localStorage.setItem(syncPreference, String(enabled)); }
                  catch { /* The login choice still applies to this session. */ }
                }} />
              <span>다른 기기에서 이어가기</span>
            </label>
            <p className="hint">선택하면 이전 기록을 포함한 대화·성장·캐릭터 설정이 계정별로 Render 서버에 저장돼요.</p>
            <GoogleSignIn clientId={mode.clientId} ready={googleReady} disabled={signingIn} onCredential={signIn} />
          </>}
          {signingIn && <p role="status">Google 로그인을 확인하고 있어요.</p>}
          {(loginError || googleLoadError) && <p role="alert">{loginError || 'Google 로그인 화면을 불러오지 못했어요. 새로고침해 주세요.'}</p>}
          {!mode && !checking && <button onClick={() => {
            setChecking(true); setLoginError(''); setRetry(value => value + 1);
          }}>다시 연결</button>}
          </div>
        </section>
      </main>}
  </>;
}

function DalbukiChat({ initialMode, session, managedGoogle, onSignOut }: {
  initialMode?: AiMode;
  session?: GoogleSession;
  managedGoogle?: { googleReady: boolean; googleLoadError: boolean };
  onSignOut?: (message?: string) => void;
}) {
  const [journal, setJournal] = useState<Journal>();
  const [message, setMessage] = useState('');
  const [weatherPrompt, setWeatherPrompt] = useState(false);
  const weatherQuestion = useRef('');
  const [sessionTurns, setSessionTurns] = useState<Entry[]>([]);
  const [view, setView] = useState<'character' | 'chat'>('character');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsTool, setSettingsTool] = useState(false);
  const [speech, setSpeech] = useState<Entry>();
  const [chatLimit, setChatLimit] = useState(12);
  const previousScroll = useRef<{ height: number; top: number } | undefined>(undefined);
  const [reaction, setReaction] = useState<Reaction>();
  const [visibleReaction, setVisibleReaction] = useState<Reaction>();
  const [lastInteraction, setLastInteraction] = useState(0);
  const [aiKey, setAiKey] = useState(session?.credential ?? '');
  const [aiKeyDraft, setAiKeyDraft] = useState('');
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  const [aiMode, setAiMode] = useState(initialMode);
  const [aiModeError, setAiModeError] = useState(false);
  const [aiHistory, setAiHistory] = useState<AiTurn[]>([]);
  const [providerKey, setProviderKey] = useState('');
  const [providerDraft, setProviderDraft] = useState('');
  const [googleReady, setGoogleReady] = useState(false);
  const [googleLoadError, setGoogleLoadError] = useState(false);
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
  const conversation = useRef<HTMLDivElement>(null);
  const [tool, setTool] = useState<ChatTool>();
  const [play, setPlay] = useState<Game | 'choose'>();
  const [showFood, setShowFood] = useState(false);
  const storageScope = session?.scope ?? 'current';
  const sync = useJournalSync(aiService, session?.credential, session?.syncEnabled ?? false, storageScope, journal, setJournal);
  const needsProviderKey = aiMode?.mode === 'google' && aiMode.byok;
  const aiConnected = Boolean(aiKey && (!needsProviderKey || providerKey));

  useEffect(() => {
    if (!aiPanelOpen || !aiService || aiMode || aiKey) return;
    let active = true;
    void fetch(aiService + '/auth-mode', { signal: AbortSignal.timeout(85_000) }).then(async response => {
      if (!active) return;
      if (response.status === 404) {
        setAiMode({ mode: 'key' });
        return;
      }
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!active) return;
      if (data.mode === 'key' || (data.mode === 'google' && typeof data.clientId === 'string')) setAiMode(data);
      else throw new Error();
    }).catch(() => { if (active) setAiModeError(true); });
    return () => { active = false; };
  }, [aiKey, aiMode, aiPanelOpen]);

  useEffect(() => {
    const panel = conversation.current;
    if (!panel || view !== 'chat') return;
    const previous = previousScroll.current;
    panel.scrollTop = previous ? previous.top + panel.scrollHeight - previous.height : panel.scrollHeight;
    previousScroll.current = undefined;
  }, [view, journal, sessionTurns, chatLimit]);

  useEffect(() => {
    setVisibleReaction(reaction);
    if (!reaction || reaction.ongoing || !reactions[reaction.kind].duration) return;
    const timeout = window.setTimeout(() => setVisibleReaction(undefined), reactions[reaction.kind].duration);
    return () => window.clearTimeout(timeout);
  }, [reaction]);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      setNow(Date.now());
      void journalTransaction(undefined, storageScope).then(data => {
        if (!active) return;
        setJournal(data);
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
  }, [storageScope]);

  const entries = journal?.entries ?? [];
  const chatEntries = useMemo(
    () => [...(journal?.entries.filter(entry => entry.kind === 'chat') ?? []), ...sessionTurns]
      .sort((first, second) => first.at - second.at),
    [journal, sessionTurns],
  );
  const companionName = journal?.companionName ?? defaultCompanionName;
  const appearance = journal?.appearance ?? defaultAppearance;
  const metAt = journal && firstMeeting(journal);
  const age = growth(metAt, now, appearance);
  const current = profile(journal ?? emptyJournal, now);
  const disabled = !journal || busy || sync.resolving || Boolean(session && sync.status === 'checking');
  const activityDisabled = disabled || metAt === undefined;

  useEffect(() => {
    if (view !== 'character' || metAt === undefined || reaction?.kind === 'doze' || reaction?.ongoing) return;
    const timeout = window.setTimeout(() => setReaction({ kind: 'doze' }), 90_000);
    return () => window.clearTimeout(timeout);
  }, [view, metAt, reaction, lastInteraction]);

  function wake() {
    setLastInteraction(Date.now());
    setReaction(previous => previous?.kind === 'doze' ? undefined : previous);
  }

  async function perform(operation: () => Promise<void>) {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await operation();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '처리 중 오류가 발생했습니다.');
    } finally {
      setReaction(previous => previous?.ongoing ? undefined : previous);
      setBusy(false);
    }
  }

  function openAiPanel() {
    setSettingsOpen(true);
    setAiModeError(false);
    setAiPanelOpen(true);
  }

  function endAI() {
    setAiKey('');
    setAiHistory([]);
    setProviderKey('');
    setProviderDraft('');
    setAiMode(undefined);
    setAiPanelOpen(false);
  }

  function connectAI(credential: string) {
    void perform(async () => {
      const response = await fetch(aiService + '/connect', {
        method: 'POST', headers: { Authorization: 'Bearer ' + credential },
        signal: AbortSignal.timeout(85_000),
      }).catch(() => undefined);
      if (!response?.ok) {
        const data = await response?.json().catch(() => undefined);
        throw new Error(data?.error ?? 'AI 서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.');
      }
      setAiHistory([]);
      setAiKey(credential);
      setAiKeyDraft('');
      if (needsProviderKey) {
        setStatus('Google 로그인 완료. 개인 OpenAI API 키를 입력해 주세요.');
      } else {
        setAiPanelOpen(false);
        setStatus('AI를 연결했어요. 달북이에게 말을 걸어 보세요.');
        window.requestAnimationFrame(() => document.getElementById('message')?.focus());
      }
    });
  }

  async function save(update: (entries: Entry[], journal: Journal) => Entry[], success: string) {
    let newReply: Entry | undefined;
    const next = await journalTransaction(previous => {
      const entries = update(previous.entries, previous);
      const recent = entries.findLast(entry => entry.kind === 'chat');
      if (entries.length > previous.entries.length && recent &&
          recent.id !== previous.entries.findLast(entry => entry.kind === 'chat')?.id) newReply = recent;
      return { ...previous, metAt: firstMeeting(previous), entries };
    }, storageScope);
    setJournal(next);
    if (newReply) setSpeech(newReply);
    setPendingRestore(undefined);
    setStatus(success);
  }

  function changeAppearance(next: Appearance) {
    if (activityDisabled || next === appearance) return;
    void perform(async () => {
      setJournal(await journalTransaction(previous => ({ ...previous, appearance: next }), storageScope));
      setPendingRestore(undefined);
      setReaction({ kind: 'wave' });
      setStatus(`${appearances[next].label} 모습으로 바꿨어요.`);
    });
  }

  function add(entries: Entry[], entry: Omit<Entry, 'id' | 'at'>) {
    if (entries.length >= 20_000) throw new Error('저장 가능한 기록 수를 초과했습니다.');
    return [...entries, { ...entry, id: crypto.randomUUID(), at: Date.now() }];
  }

  async function savePlay(text: string, replyText: string, next?: Game | 'choose', finished?: GameName) {
    await save(previous => {
      const conversation = add(previous, { kind: 'chat', text: `나: ${text}\n${companionName}: ${replyText}` });
      return finished ? add(conversation, { kind: 'play', value: finished, text: `함께한 ${gameNames[finished]} 놀이` }) : conversation;
    }, '');
    setPlay(next);
    setReaction({ kind: finished ? 'wave' : 'talk' });
    setMessage('');
  }

  function chooseGame(name: GameName) {
    if (activityDisabled) return;
    const started = beginGame(name);
    void perform(() => savePlay(gameNames[name] + ' 하자', started.reply, started.next));
  }

  function stopGame() {
    if (activityDisabled || !play || play === 'choose') return;
    const result = playTurn(play, '그만하자');
    void perform(() => savePlay('그만하자', result.reply, undefined, result.completed ? play.name : undefined));
  }

  function giveCare(text: string, care: CareAction, food?: Food) {
    const action = careActions[care];
    const replyText = food ? (food === current.favoriteFood
      ? `${food}, 제일 좋아하는 간식이에요! 또 챙겨줬네요.`
      : `${food} 잘 먹을게요. 골라줘서 고마워요!`) : action.reply;
    void perform(async () => {
      await save(previous => add(add(previous, {
        kind: 'chat', text: `나: ${text}\n${companionName}: ${replyText}`,
      }), { kind: 'care', value: care, food, text: food ? `${food} 먹이 주기` : action.label }), '');
      setNow(Date.now());
      setReaction({ kind: care });
      setMessage('');
      setShowFood(false);
    });
  }

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = message.trim();
    if (!text || activityDisabled) return;
    wake();
    const translation = /(?:로\s*번역|번역\s*(?:해\s*줘|해\s*주세요|[:：]))/.test(text);
    setTool(undefined);
    setWeatherPrompt(false);
    const motion = requestedReaction(text);
    if (motion) {
      void perform(async () => {
        await save(previous => add(previous, { kind: 'chat', text: `나: ${text}\n${companionName}: ${motion.reply}` }), '');
        setReaction({ kind: motion.kind });
        setMessage('');
      });
      return;
    }
    if (foodMenu(text)) {
      setShowFood(true);
      setMessage('');
      return;
    }
    setShowFood(false);
    const food = careFood(text);
    const care = food ? 'feed' : careRequest(text);
    if (care) {
      giveCare(text, care, food);
      return;
    }
    const requestedGame = playRequest(text);
    if (play && play !== 'choose') {
      const result = playTurn(play, text);
      void perform(() => savePlay(text, result.reply, result.next, result.completed ? play.name : undefined));
      return;
    }
    if (requestedGame) {
      if (requestedGame === 'choose') {
        void perform(() => savePlay(text, '끝말잇기 할까요, 스무고개 할까요?', 'choose'));
      } else {
        const started = beginGame(requestedGame);
        void perform(() => savePlay(text, started.reply, started.next));
      }
      return;
    }
    setPlay(undefined);
    const previousForecast = sessionTurns.at(-1);
    if (!translation && previousForecast?.citations?.some(citation => citation.title === 'Open-Meteo') &&
      Date.now() - previousForecast.at < 30 * 60_000 &&
      (chatEntries.at(-1)?.at ?? 0) <= previousForecast.at &&
      /^(?:(?:그럼|그러면|오늘)\s*,?\s*)*우산(?:을)?\s*(?:챙길까|가져갈까|필요해|가져가야\s*(?:해|돼)|챙겨야\s*(?:해|돼))(?:요)?[?!.\s]*$/.test(text)) {
      const rain = /강수 확률은 최고 (\d{1,3})%예요\.$/.exec(conversationParts(previousForecast).answer)?.[1];
      if (rain !== undefined) {
        weatherQuestion.current = text;
        showWeatherReply(`방금 확인한 최고 강수 확률은 ${rain}%예요. ${Number(rain) >= 40
          ? '작은 우산 하나 챙기면 좋겠어요.' : '우산은 가볍게 짐을 꾸리고 싶다면 두고 가도 괜찮겠어요.'}`, true);
        setMessage('');
        return;
      }
    }
    const forecast = translation ? undefined : weatherRequest(text);
    if (forecast) {
      weatherQuestion.current = text;
      setError('');
      setStatus('');
      setMessage('');
      if (forecast.kind === 'nearby') setWeatherPrompt(true);
      if (forecast.kind === 'clarify') showWeatherReply('“부산 날씨”나 “내 주변 날씨”처럼 물어봐 주세요.');
      if (forecast.kind === 'place') void perform(async () => {
        showWeatherReply(await placeWeather(forecast.name), true);
      });
      return;
    }
    void perform(async () => {
      const requestedTool = translation ? undefined : chatTool(text);
      if (requestedTool?.kind === 'memory') {
        setSettingsTool(false);
        setTool(requestedTool);
        setMessage('');
        return;
      }
      if (requestedTool) {
        setSettingsTool(false);
        await save(previous => add(previous, {
          kind: 'chat', text: `나: ${text}\n${companionName}: ${toolIntro(requestedTool)}`,
        }), '');
        if (requestedTool.kind === 'growth' && requestedTool.action === 'name') setNameDraft(companionName);
        if (requestedTool.kind === 'backup') {
          setPassword('');
          setFile(undefined);
          setPendingRestore(undefined);
        }
        setTool(requestedTool);
        setReaction({ kind: 'talk' });
        setMessage('');
        return;
      }
      let answer: string | undefined;
      let citations: Citation[] | undefined;
      if (/^(?:달북이야[\s,]*)?(?:뭘|뭐(?:를)?)\s*(?:할\s*수\s*있어(?:요)?|해\s*줄\s*수\s*있어(?:요)?)[?!.\s]*$/.test(text)) {
        answer = '“이번 주 일정 알려줘”, “근처 약국 찾아줘”, “성장 기록 보여줘”처럼 말해 보세요. “같이 놀자”라고 하면 게임도 할 수 있어요.';
      }
      const conversion = translation ? undefined : parseConversion(text) ??
        (/^(?:오늘\s*)?(?:달러|엔화?|유로|위안화?|파운드|[A-Za-z]{3})\s*환율[?\s]*$/i.test(text)
          ? parseConversion('1 ' + text.replace(/오늘\s*|\s*환율[?\s]*$/g, '') + ' 원') : undefined);
      if (conversion) {
        try {
          answer = await exchangeAnswer(conversion);
        } catch {
          answer = '기준 환율을 가져오지 못했어요. 통화 이름을 확인하거나 잠시 후 다시 요청해 주세요.';
        }
      } else if (!translation && /오늘\s*(?:날짜|몇\s*월|며칠|무슨\s*요일)|지금\s*(?:날짜|며칠)/.test(text)) {
        answer = todayAnswer();
      } else if (!translation) {
        try {
          answer = calculationAnswer(text);
        } catch (reason) {
          answer = reason instanceof Error ? reason.message : '숫자와 연산 기호를 확인해 주세요.';
        }
        if (!answer && /환율|환전|환산/.test(text)) answer = '예를 들어 “100달러를 원으로”라고 적어 주세요.';
        if (!answer && /날씨/.test(text)) answer = '현재는 오늘 날씨를 확인할 수 있어요. “오늘 날씨”라고 물어봐 주세요.';
      }
      if (!answer && aiService && !aiConnected) {
        openAiPanel();
        setStatus(aiKey && needsProviderKey ? '개인 OpenAI API 키를 입력한 뒤 메시지를 보낼 수 있어요.'
          : 'AI를 연결한 뒤 지금 메시지를 보낼 수 있어요.');
        return;
      }
      if (!answer && aiService && aiKey) {
        try {
          setReaction({ kind: 'think', ongoing: true });
          const memories = !translation && (isPlaceRecommendation(text) || /내\s*(?:취향|선호).*(?:맞|반영|추천)/.test(text))
            ? entries.filter(entry => entry.kind === 'memory' && entry.value === 'ai').slice(-3).map(entry => entry.text)
            : [];
          const result = await askAI(aiKey, providerKey, text, translation ? [] : aiHistory, current.personality,
            translation ? { mode: 'translation' } : memories.length ? { memories, memoryConsent: true } : undefined);
          answer = result.text;
          citations = result.citations;
          if (!memories.length && !translation) {
            setAiHistory(previous => [...previous, { role: 'user' as const, content: text.slice(0, 900) },
              { role: 'assistant' as const, content: result.text.slice(0, 900) }].slice(-6));
          }
        } catch (reason) {
          if (reason instanceof AIAuthenticationError) {
            if (onSignOut) {
              onSignOut('Google 로그인이 만료됐어요. 다시 로그인해 주세요.');
              return;
            }
            endAI();
            openAiPanel();
          }
          const detail = reason instanceof Error && !(reason instanceof TypeError) && reason.name !== 'TimeoutError'
            ? reason.message : 'AI 서버에 연결하지 못했어요. 잠시 후 다시 보내 주세요.';
          throw new Error(detail);
        }
      }
      await save((previous, saved) => add(previous, {
        kind: 'chat', text: `나: ${text}\n${companionName}: ${answer ?? reply(profile(saved, now).personality)}`,
        citations,
      }), '');
      setReaction({ kind: 'talk' });
      setMessage('');
    });
  }

  function showWeatherReply(text: string, sourced = false) {
    const entry: Entry = {
      id: crypto.randomUUID(), at: Date.now(), kind: 'chat', text: `나: ${weatherQuestion.current}\n${companionName}: ${text}`,
      citations: sourced ? [{ title: 'Open-Meteo', url: 'https://open-meteo.com/en/docs', at: text.length }] : undefined,
    };
    setSessionTurns(previous => [...previous, entry]);
    setSpeech(entry);
    setReaction({ kind: 'talk' });
  }

  function lookUpWeather() {
    setWeatherPrompt(false);
    void perform(async () => {
      const coords = await weatherLocation();
      try {
        showWeatherReply(await weatherAnswer(coords), true);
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
      }), storageScope));
      setNow(met);
      setPendingRestore(undefined);
      setReaction({ kind: 'wave' });
    });
  }

  function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextName = nameDraft?.trim();
    if (disabled || !nextName || nextName.length > maximumCompanionNameLength) return;
    void perform(async () => {
      setJournal(await journalTransaction(previous => ({ ...previous, companionName: nextName }), storageScope));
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
      const blob = await createBackup(await journalTransaction(undefined, storageScope), password);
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
      setJournal(await journalTransaction(() => pendingRestore, storageScope));
      setNameDraft(undefined);
      setPendingRestore(undefined);
      setStatus('백업으로 복원했습니다.');
    });
  }

  return (
    <main className="companion-app" data-view={view}>
      {!managedGoogle && (calendarClient || aiMode?.mode === 'google') && <Script id="google-identity" src="https://accounts.google.com/gsi/client"
        strategy="afterInteractive" onReady={() => setGoogleReady(true)} onError={() => setGoogleLoadError(true)} />}
      <header className="hero">
        <div>
          <h1 className="break-all">{companionName}</h1>
          <p>{metAt === undefined ? age.stage : `${age.stage} · ${age.days === 0 ? '함께한 첫날' : '함께한 지 ' + age.days + '일'}`}</p>
          {current.mood && <p>{current.mood} · {current.affinity}</p>}
        </div>
        <nav className="companion-view-switch" aria-label="화면 전환" hidden={settingsOpen}>
          <button type="button" aria-pressed={view === 'character'} aria-controls="character-view"
            onClick={() => { wake(); setView('character'); }}>캐릭터 화면</button>
          <button type="button" aria-pressed={view === 'chat'} aria-controls="chat-view"
            onClick={() => setView('chat')}>채팅 화면</button>
        </nav>
        <div className="companion-menu" onKeyDown={event => {
          if (event.key !== 'Escape' || !menuOpen) return;
          setMenuOpen(false);
          event.currentTarget.querySelector('button')?.focus();
        }}>
          <button type="button" className="secondary" aria-label="메뉴" aria-expanded={menuOpen}
            aria-controls="companion-menu-options" onClick={() => setMenuOpen(open => !open)}>☰</button>
          <div id="companion-menu-options" className="card companion-menu-options" hidden={!menuOpen}>
            <button type="button" className="secondary" onClick={() => {
              setSettingsOpen(open => !open);
              setMenuOpen(false);
            }}>{settingsOpen ? '대화로 돌아가기' : '기능 및 설정'}</button>
            {session && <button type="button" className="secondary" disabled={busy}
              onClick={() => onSignOut?.()}>로그아웃</button>}
          </div>
        </div>
      </header>
      <section className={settingsOpen ? 'card settings-page' : 'card chat-room'}
        aria-label={settingsOpen ? '기능 및 설정' : '달북이와 대화'}>
        {settingsOpen && <header className="settings-header">
          <h2>기능 및 설정</h2>
          <button type="button" className="secondary" onClick={() => setSettingsOpen(false)}>대화로 돌아가기</button>
        </header>}
        {settingsOpen && <div className="settings-shortcuts">
          {([
            ['캐릭터 외형', { kind: 'growth', action: 'appearance' }],
            ['이름 바꾸기', { kind: 'growth', action: 'name' }],
            ['답변 방식', { kind: 'growth', action: 'teach' }],
            ['성장 기록', { kind: 'growth', action: 'history' }],
            ['장기 기억', { kind: 'memory' }],
            ['Google 캘린더', { kind: 'calendar', action: 'view', period: 'week' }],
            ['Google 문서 만들기', { kind: 'document', action: 'create', instruction: '' }],
            ['Google 문서 수정', { kind: 'document', action: 'edit', instruction: '' }],
            ['카카오맵 검색', { kind: 'place', query: '', nearby: false }],
            ['백업 내보내기', { kind: 'backup', action: 'export' }],
            ['백업 복원', { kind: 'backup', action: 'restore' }],
          ] satisfies [string, ChatTool][]).map(([label, request]) => (
            <button key={label} type="button" className="secondary" disabled={disabled} onClick={() => {
              setNameDraft(request.kind === 'growth' && request.action === 'name' ? companionName : undefined);
              if (request.kind === 'backup') {
                setPassword('');
                setFile(undefined);
                setPendingRestore(undefined);
              }
              setTool(request);
              setSettingsTool(true);
            }}>{label}</button>
          ))}
        </div>}
        <section id="character-view" className="character-stage" aria-label="캐릭터 공간" hidden={settingsOpen || view !== 'character'}
          onPointerDown={wake}>
          {!settingsOpen && view === 'character' && <div className="character-walk" data-resting={reaction?.kind === 'doze' || undefined}>
            <CompanionAvatar key={appearance} appearance={appearance} size={age.size} reaction={reaction} />
            {visibleReaction && <span key={visibleReaction.kind} className="reaction-icon"
              data-reaction={visibleReaction.kind} aria-hidden="true">{reactions[visibleReaction.kind].icon}</span>}
          </div>}
          <div className="character-speech" aria-live="polite">
            {journal && metAt === undefined ? <div className="stage-bubble">
              <p>안녕하세요! 저는 {companionName}예요. 우리 천천히 친해져요.</p>
              <button type="button" className="mt-2" disabled={disabled} onClick={meet}>처음 인사하기</button>
            </div> : speech && <div className="stage-bubble stage-bubble-reply">
              <button type="button" className="stage-bubble-close" aria-label="말풍선 닫기"
                onClick={() => setSpeech(undefined)}>×</button>
              <div className="stage-bubble-body" key={speech.id} tabIndex={0}>
                <CitedAnswer answer={conversationParts(speech).answer} citations={speech.citations}
                  placeRecommendation={isPlaceRecommendation(conversationParts(speech).question)} />
              </div>
            </div>}
          </div>
        </section>
        <div id="chat-view" className="conversation" ref={conversation} aria-live="polite" hidden={settingsOpen || view !== 'chat'}>
          <div className="chat-bubble companion">
            <p>{metAt === undefined
              ? `안녕하세요! 저는 ${companionName}예요. 우리 천천히 친해져요.`
              : '오늘은 무슨 이야기를 할까요? “뭘 할 수 있어?”라고 물어봐도 좋아요.'}</p>
            {journal && metAt === undefined &&
              <button type="button" className="mt-2" disabled={disabled} onClick={meet}>처음 인사하기</button>}
          </div>
          {chatEntries.length > chatLimit && <button type="button" className="secondary mt-2" onClick={() => {
            const panel = conversation.current;
            if (panel) previousScroll.current = { height: panel.scrollHeight, top: panel.scrollTop };
            setChatLimit(limit => limit + 24);
          }}>이전 대화 보기</button>}
          <ol className="chat" aria-label="최근 대화">
            {chatEntries.slice(-chatLimit).map(entry => {
              const { question, answer } = conversationParts(entry);
              return <li key={entry.id} className="chat-turn">
                <p className="chat-bubble user">{question}</p>
                {answer && <div className="chat-bubble companion"><CitedAnswer answer={answer} citations={entry.citations}
                  placeRecommendation={isPlaceRecommendation(question)} /></div>}
              </li>;
            })}
          </ol>
        </div>
        <form className="composer" onSubmit={send} hidden={settingsOpen}>
          <label htmlFor="message" className="sr-only">{companionName}에게 할 말</label>
          <div className="row">
            <input id="message" value={message} maxLength={1000} disabled={activityDisabled}
              placeholder={metAt === undefined ? '첫 인사 후 대화할 수 있어요'
                : busy ? '답변을 준비하고 있어요' : `${companionName}에게 메시지 보내기`}
              onChange={event => { wake(); setMessage(event.target.value); }} />
            <button disabled={activityDisabled || !message.trim()}>보내기</button>
          </div>
        </form>
        <div className="chat-actions" hidden={!(tool && settingsOpen === settingsTool) &&
          (settingsOpen || (!showFood && !play && !weatherPrompt))}>
          {showFood && <div className="chat-bubble companion">
            <p>{current.favoriteFood ? `${current.favoriteFood}를 자주 챙겨줘서 좋아요. 오늘은 뭘 줄까요?` : '어떤 간식을 줄까요?'}</p>
            <div className="row wrap mt-2">
              {foods.map(food => <button type="button" key={food} disabled={activityDisabled}
                onClick={() => giveCare(food + ' 줄게', 'feed', food)}>{food}</button>)}
            </div>
          </div>}
          {play === 'choose' && <div className="row wrap my-2" aria-label="함께할 게임">
            <button type="button" className="secondary" disabled={activityDisabled} onClick={() => chooseGame('chain')}>끝말잇기</button>
            <button type="button" className="secondary" disabled={activityDisabled} onClick={() => chooseGame('questions')}>스무고개</button>
          </div>}
          {play && play !== 'choose' && <div className="row wrap my-2">
            <span className="hint">{gameNames[play.name]} 중</span>
            <button type="button" className="secondary" disabled={activityDisabled} onClick={stopGame}>게임 그만하기</button>
          </div>}
          {weatherPrompt && <div className="chat-bubble companion">
            <p>오늘 날씨를 확인하려면 대략적인 위치를 Open-Meteo에 보내도 될까요?</p>
            <div className="row wrap mt-2">
              <button disabled={busy} onClick={lookUpWeather}>위치 사용 허용</button>
              <button className="secondary" onClick={() => {
                setWeatherPrompt(false);
                showWeatherReply('괜찮아요. “부산 날씨”처럼 지역을 알려 주세요.');
              }}>건너뛰기</button>
            </div>
          </div>}
          <div className="chat-tools" hidden={!tool || settingsOpen !== settingsTool}>
            {tool && <button type="button" className="secondary" aria-label="요청 도구 닫기"
              onClick={() => { setTool(undefined); setNameDraft(undefined); }}>닫기</button>}
            {tool?.kind === 'growth' && <>
                {tool.action === 'appearance' && <section className="chat-tool-controls" aria-label="캐릭터 외형">
                  <h2>캐릭터 외형</h2>
                  <div className="row wrap">
                    {(Object.keys(appearances) as Appearance[]).map(option => <button type="button" key={option}
                      className={option === appearance ? undefined : 'secondary'} aria-pressed={option === appearance}
                      disabled={activityDisabled} onClick={() => changeAppearance(option)}>
                      <span aria-hidden="true">{appearances[option].icon} </span>{appearances[option].label}
                    </button>)}
                  </div>
                </section>}
              {tool.action === 'name' && nameDraft !== undefined && (
                  <form className="chat-tool-controls" onSubmit={rename}>
                    <label htmlFor="companion-name">거북이 이름</label>
                    <div className="row wrap">
                      <input id="companion-name" required maxLength={maximumCompanionNameLength} value={nameDraft}
                        onChange={event => setNameDraft(event.target.value)} />
                      <button disabled={disabled || !nameDraft.trim()}>이름 저장</button>
                      <button type="button" className="secondary" onClick={() => setNameDraft(undefined)}>취소</button>
                    </div>
                  </form>
                )}
                {tool.action === 'history' && <section className="chat-tool-controls" aria-label="거북이 상태">
                  <h2>현재 상태 <span>{busy ? '처리 중' : journal ? '대기' : '불러오는 중'}</span></h2>
                  <dl className="profile">
                    <div><dt>말투</dt><dd>{current.personality}</dd></div>
                    <div><dt>취미</dt><dd>{current.hobby}</dd></div>
                    <div><dt>친밀도</dt><dd>{current.affinity}</dd></div>
                    <div><dt>직업</dt><dd>{current.job}</dd></div>
                  </dl>
                  {(current.lessonReason || current.activityReason) && (
                    <p className="hint">변화 이유 {[current.lessonReason, current.activityReason].filter(Boolean).join(' · ')}</p>
                  )}
                </section>}
                {tool.action === 'teach' && <section className="chat-tool-controls">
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
                </section>}
                {tool.action === 'history' && <section className="chat-tool-controls">
                  <h2>성장 기록</h2>
                  {!entries.some(entry => entry.kind !== 'chat' && entry.kind !== 'memory') && <p className="hint">교육하거나 함께 활동하면 기록이 생깁니다.</p>}
                  <ol className="history">
                    {entries.filter(entry => entry.kind !== 'chat' && entry.kind !== 'memory').toReversed().map(entry => (
                      <li key={entry.id}>
                        <div><strong>{entry.text}</strong><small>{dateFormat.format(entry.at)}{entry.undone ? ' · 되돌림' : ''}</small></div>
                        <div className="row">
                          {!entry.undone && <button className="secondary" disabled={disabled} onClick={() => {
                            void perform(() => save(previous => previous.map(item =>
                              item.id === entry.id ? { ...item, undone: true } : item), '이 변화를 되돌렸습니다.'));
                          }}>되돌리기</button>}
                          {entry.kind === 'lesson' && <>
                            {!entry.undone && <button className="secondary" disabled={disabled}
                              onClick={() => {
                                setLesson(entry.value as Lesson);
                                setEditing(entry.id);
                                setTool({ kind: 'growth', action: 'teach' });
                              }}>수정</button>}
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
                </section>}
            </>}
            <div hidden={tool?.kind !== 'calendar'}>
              <Calendar googleReady={managedGoogle?.googleReady ?? googleReady}
                googleLoadError={managedGoogle?.googleLoadError ?? googleLoadError}
                request={tool?.kind === 'calendar' ? tool : undefined} credential={session?.credential} />
            </div>
            {tool?.kind === 'memory' && <MemoryPanel key={tool.text ?? 'list'} initial={tool.text ?? ''}
              entries={entries.filter(entry => entry.kind === 'memory').toReversed()} disabled={disabled}
              save={async (id, text, useAI) => {
                let success = false;
                await perform(async () => {
                  await save(previous => {
                    const value = useAI ? 'ai' : undefined;
                    if (id) {
                      if (!previous.some(entry => entry.id === id && entry.kind === 'memory')) throw new Error('기억이 이미 변경됐어요.');
                      return previous.map(entry => entry.id === id ? { ...entry, text, value } : entry);
                    }
                    return add(previous, { kind: 'memory', text, value });
                  }, '기억을 저장했어요.');
                  success = true;
                });
                return success;
              }}
              remove={async id => {
                await perform(() => save(previous => previous.filter(entry => entry.id !== id || entry.kind !== 'memory'),
                  '현재 기록에서 이 기억을 삭제했어요.'));
              }} />}
            {tool?.kind === 'document' && <GoogleDocument key={tool.action + tool.instruction} instruction={tool.instruction} action={tool.action}
              credential={session?.credential} scope={storageScope}
              clientId={aiMode?.mode === 'google' ? aiMode.clientId : calendarClient}
              googleReady={managedGoogle?.googleReady ?? googleReady}
              draftDocument={async (prompt, excerpt) => {
                if (!session || !aiService) throw new Error('Google 로그인과 AI 연결을 확인해 주세요.');
                return (await askAI(session.credential, '', prompt, [], current.personality, excerpt === undefined
                  ? { mode: 'document-create' } : { mode: 'document-edit', excerpt, consent: true })).text;
              }} />}
            {tool?.kind === 'place' && <PlaceSearch initialQuery={tool.query} nearby={tool.nearby} />}
            {tool?.kind === 'backup' && <section className="chat-tool-controls" aria-label="암호화 백업 및 복원">
              <label htmlFor="backup-password">백업 암호</label>
              <input id="backup-password" type="password" autoComplete="off" maxLength={256}
                value={password} onChange={event => setPassword(event.target.value)} />
              {tool.action === 'export' ? <>
              <p className="hint">8자 이상의 암호를 사용하세요.</p>
              <button disabled={disabled || password.length < 8} onClick={exportBackup}>백업 내보내기</button>
              </> : <>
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
              </>}
            </section>}
          </div>
        </div>
        {settingsOpen && session && <div className="row wrap">
          <span className="hint" role="status">AI 연결됨</span>
        </div>}
        {settingsOpen && aiService && !session && <div className="row wrap">
          <span className="hint" role="status">{aiConnected ? 'AI 연결됨' : aiKey ? 'OpenAI 키 입력 필요' : 'AI 연결 꺼짐'}</span>
          <button type="button" className="secondary" disabled={busy} aria-expanded={aiPanelOpen}
            onClick={() => aiPanelOpen ? setAiPanelOpen(false) : openAiPanel()}>{aiPanelOpen ? '닫기' : aiKey ? 'AI 설정' : 'AI 연결'}</button>
        </div>}
        {settingsOpen && aiService && !session && aiPanelOpen && <div className="ai-connection">
          {aiKey && <button type="button" className="secondary" disabled={busy} onClick={endAI}>AI 연결 종료</button>}
          {aiKey && needsProviderKey && <form onSubmit={event => {
            event.preventDefault();
            const key = providerDraft.trim();
            if (!/^sk-[A-Za-z0-9_-]{16,509}$/.test(key)) {
              setError('OpenAI API 키 형식을 확인해 주세요.');
              return;
            }
            setProviderKey(key);
            setProviderDraft('');
            setAiPanelOpen(false);
            setError('');
            setStatus('개인 키를 연결했어요. 달북이에게 말을 걸어 보세요.');
          }}>
            <p className="hint">내 키로 요청하고 사용료는 내 OpenAI 계정에 청구돼요. 키는 이 탭을 닫으면 지워져요.</p>
            <label htmlFor="openai-user-key">내 OpenAI API 키</label>
            <div className="row">
              <input id="openai-user-key" type="password" autoComplete="off" maxLength={512}
                value={providerDraft} onChange={event => setProviderDraft(event.target.value)} />
              <button disabled={busy || !providerDraft.trim()}>{providerKey ? '키 바꾸기' : 'AI 사용하기'}</button>
            </div>
          </form>}
          {!aiKey && !aiMode && <p className="hint">{aiModeError
            ? 'AI 서버에 연결하지 못했어요. 닫았다가 다시 열어 주세요.'
            : 'AI 연결 방식을 확인하고 있어요.'}</p>}
          {!aiKey && aiMode?.mode === 'google' && <>
            <p className="hint">{aiMode.hosted ? 'Google로 로그인하면 AI 키 입력 없이 이용할 수 있어요.'
              : aiMode.byok ? 'Google로 로그인한 뒤 내 OpenAI API 키로 AI를 사용해요.'
                : '허용된 Google 계정으로 로그인해 주세요.'} AI 질문과 이번 연결에서 나눈 최근 대화 최대 3회가 OpenAI에 전송돼요.</p>
            {googleLoadError ? <p role="alert">Google 로그인 화면을 불러오지 못했어요. 다시 열어 주세요.</p>
              : <GoogleSignIn clientId={aiMode.clientId} ready={googleReady} disabled={busy} onCredential={connectAI} />}
          </>}
          {!aiKey && aiMode?.mode === 'key' && <form onSubmit={event => {
              event.preventDefault();
              const key = aiKeyDraft.trim();
              if (key.length < 32) return;
              connectAI(key);
            }}>
              <p className="hint">AI 질문과 이번 연결에서 나눈 최근 대화 최대 3회가 OpenAI에 전송돼요.</p>
              <label htmlFor="ai-access">달북이 AI 연결 키</label>
              <div className="row">
                <input id="ai-access" type="password" autoComplete="off" value={aiKeyDraft}
                  onChange={event => setAiKeyDraft(event.target.value)} />
                <button disabled={busy || aiKeyDraft.trim().length < 32}>연결</button>
              </div>
            </form>}
        </div>}
        {settingsOpen && session && (
          <div className="sync-note" role="status">
            {sync.status === 'checking' && '계정 기록을 확인하고 있어요.'}
            {sync.status === 'saved' && '계정 기록 동기화됨'}
            {sync.status === 'local' && '이 기기에만 저장 중'}
            {sync.status === 'conflict' && (sync.conflict
              ? '이 기기와 서버의 기록이 달라요. 비교한 뒤 이어갈 기록을 골라 주세요.'
              : '서버에서 이전 기록을 찾지 못했어요. 이 기기의 기록은 보존했어요.')}
            {sync.status === 'expired' && '기록을 동기화하려면 Google에 다시 로그인해 주세요.'}
            {sync.status === 'limit' && '서버에 저장할 수 있는 기록 크기나 형식을 확인해 주세요.'}
            {sync.status === 'unavailable' && <>
              <span>기록은 이 기기에 저장돼요. 서버에 다시 연결할게요.</span>
              <button type="button" className="secondary" onClick={sync.retry}>다시 확인</button>
            </>}
          </div>
        )}
        {settingsOpen && session && sync.status === 'conflict' && sync.conflict && (
          <SyncConflictPanel conflict={sync.conflict} resolving={sync.resolving || busy} resolve={sync.resolve} />
        )}
        {settingsOpen && session && sync.resolution && <p className="hint" role="status">{sync.resolution}</p>}
        {settingsOpen && session && <SyncArchivePreview scope={storageScope} refresh={sync.resolution} journal={journal}
          syncing={session.syncEnabled} canRestore={!disabled && (sync.status === 'local' || sync.status === 'saved')}
          restore={async (key, expected) => {
            if (disabled || (sync.status !== 'local' && sync.status !== 'saved')) return;
            await perform(async () => {
              const restored = await restoreConflictArchive(storageScope, key, expected);
              if (!restored) throw new Error('확인하는 사이 기록이 바뀌었어요. 보관 기록을 다시 확인해 주세요.');
              setJournal(restored);
              setPendingRestore(undefined);
              setPlay(undefined);
              setTool(undefined);
              setStatus('보관 기록을 복원했어요. 복원 전의 기록도 이 브라우저에 보관했어요.');
            });
          }} />}
      </section>
      <div className="feedback" aria-live="polite">
        {status && <p role="status">{status}</p>}
        {error && <p role="alert">{error}</p>}
      </div>
    </main>
  );
}
