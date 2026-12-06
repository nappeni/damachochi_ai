'use client';

import { useEffect, useRef, useState } from 'react';
import { adoptGuestJournal, archiveConflict, hasCompanion, journalSyncTransaction, type SyncRecord } from '../lib/storage';
import { journalSnapshot, type Journal } from '../lib/companion';

type Status = 'checking' | 'local' | 'saved' | 'conflict' | 'unavailable' | 'expired' | 'limit';
export type SyncConflict = { local: Journal; remote: SyncRecord };
export type ConflictSide = 'local' | 'remote';

export function useJournalSync(
  endpoint: string | undefined,
  credential: string | undefined,
  enabled: boolean,
  scope: string,
  journal: Journal | undefined,
  onJournal: (value: Journal) => void,
) {
  const [status, setStatus] = useState<Status>('checking');
  const [conflict, setConflict] = useState<SyncConflict>();
  const [resolution, setResolution] = useState('');
  const [resolving, setResolving] = useState(false);
  const run = useRef<() => void>(() => {});
  const choose = useRef<(snapshot: SyncConflict, side: ConflictSide) => Promise<void>>(async () => {});

  useEffect(() => {
    if (!endpoint || !credential) return;
    const controller = new AbortController();
    let busy = false;
    let queued = false;

    async function request(body: object) {
      return fetch(endpoint + '/journal', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + credential, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
      });
    }

    function report(value: Status) {
      if (controller.signal.aborted) return;
      setStatus(value);
      if (value !== 'conflict') setConflict(undefined);
    }

    function finish() {
      busy = false;
      if (queued && !controller.signal.aborted) {
        queued = false;
        void synchronize();
      }
    }

    async function synchronize() {
      if (controller.signal.aborted) return;
      if (busy) {
        queued = true;
        return;
      }
      busy = true;
      try {
        if (!enabled) {
          const adopted = await adoptGuestJournal(scope);
          if (adopted && !controller.signal.aborted) onJournal(adopted);
          return report('local');
        }
        const response = await request({ action: 'read' });
        if (response.status === 401) return report('expired');
        if (!response.ok) return report('unavailable');
        const { record } = await response.json() as { record: SyncRecord | null };
        let local = await journalSyncTransaction(scope);
        if (!record && !local.baseline && !hasCompanion(local.journal) && !controller.signal.aborted) {
          const adopted = await adoptGuestJournal(scope);
          if (adopted && !controller.signal.aborted) onJournal(adopted);
          local = await journalSyncTransaction(scope);
        }
        if (controller.signal.aborted) return;
        const current = journalSnapshot(local.journal);
        const dirty = local.baseline
          ? current !== journalSnapshot(local.baseline.journal)
          : hasCompanion(local.journal);

        if (record && journalSnapshot(record.journal) === current) {
          await journalSyncTransaction(scope, { expected: current, record, replace: false });
          return report('saved');
        }
        if (record && !dirty) {
          const applied = await journalSyncTransaction(scope, { expected: current, record, replace: true });
          if (!controller.signal.aborted && applied.changed) onJournal(applied.journal);
          else if (!applied.changed && applied.baseline?.revision !== record.revision) queued = true;
          return report('saved');
        }
        if (record && local.baseline?.revision !== record.revision) {
          setConflict({ local: local.journal, remote: record });
          return report('conflict');
        }
        if (!record && local.baseline) {
          setConflict(undefined);
          return report('conflict');
        }
        if (!record && !dirty) return report('saved');

        const saved = await request({
          action: 'save', revision: record?.revision ?? 0, journal: local.journal, consent: true,
        });
        if (saved.status === 409) { queued = true; return; }
        if (saved.status === 401) return report('expired');
        if (saved.status === 400 || saved.status === 413) return report('limit');
        if (!saved.ok) return report('unavailable');
        const acknowledged = await saved.json() as SyncRecord;
        const result = await journalSyncTransaction(scope, {
          expected: current, record: acknowledged, replace: false,
        });
        queued ||= journalSnapshot(result.journal) !== current;
        report('saved');
      } catch {
        report('unavailable');
      } finally {
        finish();
      }
    }

    choose.current = async (snapshot, side) => {
      if (controller.signal.aborted) return;
      if (busy) {
        setResolution('기록을 확인 중이에요. 잠시 후 다시 선택해 주세요.');
        return;
      }
      busy = true;
      setResolving(true);
      setResolution('');
      try {
        const changed = () => {
          queued = true;
          setResolution('비교한 뒤 기록이 바뀌었어요. 최신 기록을 확인하고 다시 선택해 주세요.');
        };
        const response = await request({ action: 'read' });
        if (response.status === 401) return report('expired');
        if (!response.ok) throw new Error('서버 기록을 다시 확인하지 못했어요.');
        const { record } = await response.json() as { record: SyncRecord | null };
        if (!record || record.revision !== snapshot.remote.revision ||
            journalSnapshot(record.journal) !== journalSnapshot(snapshot.remote.journal)) return changed();
        if (controller.signal.aborted) return;
        const expected = journalSnapshot(snapshot.local);
        if (side === 'remote') {
          const applied = await journalSyncTransaction(scope, {
            expected, record, replace: true, archive: { at: Date.now(), side: 'local', journal: snapshot.local },
          });
          if (!applied.changed) return changed();
          if (!controller.signal.aborted) onJournal(applied.journal);
        } else {
          const archived = await archiveConflict(scope, expected, { at: Date.now(), side: 'remote', journal: record.journal });
          if (!archived) return changed();
          if (controller.signal.aborted) return;
          const response = await request({ action: 'save', revision: record.revision, journal: snapshot.local, consent: true });
          if (response.status === 409) return changed();
          if (response.status === 401) return report('expired');
          if (!response.ok) throw new Error('기록을 반영하지 못했어요. 현재 상태를 다시 확인해 주세요.');
          const acknowledged = await response.json() as SyncRecord;
          await journalSyncTransaction(scope, { expected, record: acknowledged, replace: false });
          queued = true;
        }
        if (!controller.signal.aborted) setResolution('선택한 기록으로 이어갑니다. 다른 기록은 이 브라우저에 보관했어요.');
        report('saved');
      } catch (reason) {
        if (!controller.signal.aborted) setResolution(reason instanceof Error ? reason.message : '기록을 적용하지 못했어요.');
      } finally {
        if (!controller.signal.aborted) setResolving(false);
        finish();
      }
    };

    const refresh = () => { void synchronize(); };
    run.current = refresh;
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
      run.current = () => {};
      choose.current = async () => {};
    };
  }, [credential, enabled, endpoint, onJournal, scope]);

  useEffect(() => {
    if (journal) run.current();
  }, [journal]);

  return {
    status, conflict, resolution, resolving, retry: () => run.current(),
    resolve: (snapshot: SyncConflict, side: ConflictSide) => choose.current(snapshot, side),
  };
}
