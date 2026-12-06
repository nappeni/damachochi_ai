'use client';

import { useEffect, useRef, useState } from 'react';
import { adoptGuestJournal, hasCompanion, journalSyncTransaction, type SyncRecord } from '../lib/storage';
import { journalSnapshot, type Journal } from '../lib/companion';

type Status = 'checking' | 'local' | 'saved' | 'conflict' | 'unavailable' | 'expired' | 'limit';

export function useJournalSync(
  endpoint: string | undefined,
  credential: string | undefined,
  enabled: boolean,
  scope: string,
  journal: Journal | undefined,
  onJournal: (value: Journal) => void,
) {
  const [status, setStatus] = useState<Status>('checking');
  const run = useRef<() => void>(() => {});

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
      if (!controller.signal.aborted) setStatus(value);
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
        if (record && local.baseline?.revision !== record.revision) return report('conflict');
        if (!record && local.baseline) return report('conflict');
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
        busy = false;
        if (queued && !controller.signal.aborted) {
          queued = false;
          void synchronize();
        }
      }
    }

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
    };
  }, [credential, enabled, endpoint, onJournal, scope]);

  useEffect(() => {
    if (journal) run.current();
  }, [journal]);

  return { status, retry: () => run.current() };
}
