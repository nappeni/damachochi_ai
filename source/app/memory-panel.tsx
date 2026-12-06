'use client';

import { useState } from 'react';
import type { Entry } from '../lib/companion';

export default function MemoryPanel({ initial, entries, disabled, save, remove }: {
  initial: string;
  entries: Entry[];
  disabled: boolean;
  save: (id: string | undefined, text: string, useAI: boolean) => Promise<boolean>;
  remove: (id: string) => Promise<void>;
}) {
  const [text, setText] = useState(initial);
  const [editing, setEditing] = useState<string>();
  const [useAI, setUseAI] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string>();
  return <section className="chat-tool-controls" aria-label="장기 기억">
    <h2>장기 기억</h2>
    <form onSubmit={event => {
      event.preventDefault();
      if (disabled || !text.trim()) return;
      void save(editing, text.trim(), useAI).then(saved => {
        if (saved) { setEditing(undefined); setText(''); setUseAI(false); }
      });
    }}>
      <label htmlFor="memory-text">기억할 내용</label>
      <textarea id="memory-text" className="w-full rounded-lg border p-2" rows={2} maxLength={280}
        value={text} disabled={disabled} onChange={event => setText(event.target.value)} />
      <label>
        <input type="checkbox" checked={useAI} disabled={disabled} onChange={event => setUseAI(event.target.checked)} />
        {' '}추천이나 취향을 물을 때 이 기억을 OpenAI에 보내 반영해요.
      </label>
      <button disabled={disabled || !text.trim()}>{editing ? '기억 수정 저장' : '기억 저장'}</button>
    </form>
    {entries.length > 0 && <ul className="history">
      {entries.map(entry => <li key={entry.id}>
        <div><p className="whitespace-pre-wrap break-words">{entry.text}</p>
          <small>{entry.value === 'ai' ? 'AI 반영 허용' : '기록만 저장'}</small>
        </div>
        <div className="row wrap">
          <button type="button" className="secondary" disabled={disabled} onClick={() => {
            setEditing(entry.id); setText(entry.text); setUseAI(entry.value === 'ai'); setConfirmDelete(undefined);
          }}>수정</button>
          <button type="button" className="secondary" disabled={disabled} onClick={() => setConfirmDelete(entry.id)}>삭제</button>
          {confirmDelete === entry.id && <>
            <button type="button" disabled={disabled} onClick={() => {
              void remove(entry.id).then(() => {
                setConfirmDelete(undefined);
                if (editing === entry.id) { setEditing(undefined); setText(''); setUseAI(false); }
              });
            }}>이 기억 삭제</button>
            <button type="button" className="secondary" disabled={disabled} onClick={() => setConfirmDelete(undefined)}>취소</button>
          </>}
        </div>
      </li>)}
    </ul>}
  </section>;
}
