'use client';

import { useEffect, useState } from 'react';
import { journalSnapshot, type Journal } from '../lib/companion';
import { latestConflictArchive, type StoredConflictArchive } from '../lib/storage';
import type { ConflictSide, SyncConflict } from './use-journal-sync';
import { appearances, defaultAppearance } from '../lib/appearance';

const dateFormat = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul' });
const sideName = { local: '이 기기 기록', remote: '서버 기록', previous: '복원 전 기록' } as const;

function JournalPreview({ title, journal }: { title: string; journal: Journal }) {
  const recent = journal.entries.slice(-3).reverse();
  return <section className="sync-preview" aria-label={title}>
    <h3>{title}</h3>
    <p>{journal.companionName ?? '달북이'} · {appearances[journal.appearance ?? defaultAppearance].label} · 기록 {journal.entries.length}개</p>
    {recent.length ? <ul>
      {recent.map(entry => <li key={entry.id}>
        <time>{dateFormat.format(entry.at)}</time>
        <p>{entry.text.slice(0, 160)}</p>
      </li>)}
    </ul> : <p>최근 활동 기록이 없어요.</p>}
  </section>;
}

export function SyncConflictPanel({ conflict, resolving, resolve }: {
  conflict: SyncConflict;
  resolving: boolean;
  resolve: (snapshot: SyncConflict, side: ConflictSide) => Promise<void>;
}) {
  const [choice, setChoice] = useState<{ snapshot: SyncConflict; side: ConflictSide }>();
  return <section className="sync-comparison" aria-label="동기화 기록 비교">
    <div className="sync-comparison-grid">
      <JournalPreview title={sideName.local} journal={conflict.local} />
      <JournalPreview title={sideName.remote} journal={conflict.remote.journal} />
    </div>
    <div className="row wrap">
      <button className="secondary" type="button" disabled={resolving}
        onClick={() => setChoice({ snapshot: conflict, side: 'local' })}>이 기기 기록 선택</button>
      <button className="secondary" type="button" disabled={resolving}
        onClick={() => setChoice({ snapshot: conflict, side: 'remote' })}>서버 기록 선택</button>
    </div>
    {choice && <div className="restore">
      <p><strong>{sideName[choice.side]}</strong>으로 이어갈까요? 다른 기록은 이 브라우저에 보관해요.</p>
      <div className="row wrap">
        <button type="button" disabled={resolving} onClick={() => {
          void resolve(choice.snapshot, choice.side).then(() => setChoice(undefined));
        }}>확인하고 이어가기</button>
        <button type="button" className="secondary" disabled={resolving} onClick={() => setChoice(undefined)}>취소</button>
      </div>
    </div>}
  </section>;
}

export function SyncArchivePreview({ scope, refresh, journal, canRestore, syncing, restore }: {
  scope: string;
  refresh: string;
  journal?: Journal;
  canRestore: boolean;
  syncing: boolean;
  restore: (key: string, expected: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [archive, setArchive] = useState<StoredConflictArchive>();
  const [choice, setChoice] = useState<{ archive: StoredConflictArchive; expected: string }>();
  const [restores, setRestores] = useState(0);
  useEffect(() => {
    let active = true;
    void latestConflictArchive(scope).then(value => {
      if (active) setArchive(value);
    }).catch(() => {});
    return () => { active = false; };
  }, [scope, refresh, restores]);
  if (!archive) return null;
  return <div className="sync-comparison">
    <button type="button" className="secondary" aria-expanded={open}
      onClick={() => { setOpen(value => !value); setChoice(undefined); }}>
      최근 보관 기록 {open ? '닫기' : '보기'}
    </button>
    {open && <>
      <JournalPreview title={sideName[archive.side] + ' · ' + dateFormat.format(archive.at)} journal={archive.journal} />
      <button type="button" className="secondary" disabled={!canRestore || !journal}
        onClick={() => { if (journal) setChoice({ archive, expected: journalSnapshot(journal) }); }}>이 보관 기록 복원</button>
      {choice && <div className="restore">
        <p><strong>{choice.archive.journal.companionName ?? '달북이'}</strong> 보관 기록으로 돌아갈까요?
          현재 기록은 이 브라우저에 보관해요.</p>
        {syncing && <p>복원한 기록은 같은 계정의 다른 기기에도 동기화돼요.</p>}
        <div className="row wrap">
          <button type="button" disabled={!canRestore} onClick={() => {
            void restore(choice.archive.key, choice.expected).then(() => {
              setChoice(undefined);
              setRestores(value => value + 1);
            });
          }}>확인하고 복원</button>
          <button type="button" className="secondary" onClick={() => setChoice(undefined)}>취소</button>
        </div>
      </div>}
    </>}
  </div>;
}
