import { emptyJournal, journalSnapshot, type Journal } from './companion';

let database: Promise<IDBDatabase> | undefined;
function openDatabase() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('local-turtle-companion', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('journal');
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close();
        database = undefined;
      };
      resolve(request.result);
    };
    request.onerror = () => {
      database = undefined;
      reject(request.error);
    };
  });
  return database;
}

export async function journalTransaction(update?: (current: Journal) => Journal, scope = 'current') {
  const db = await openDatabase();
  return new Promise<Journal>((resolve, reject) => {
    const transaction = db.transaction('journal', update ? 'readwrite' : 'readonly');
    const store = transaction.objectStore('journal');
    const request = store.get(scope);
    let result: Journal;
    let failure: unknown;
    transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('저장에 실패했습니다.'));
    transaction.oncomplete = () => resolve(result);
    request.onsuccess = () => {
      const current = (request.result as Journal | undefined) ?? emptyJournal;
      try {
        result = update ? update(current) : current;
        if (update && result !== current) store.put(result, scope);
      } catch (error) {
        failure = error;
        transaction.abort();
      }
    };
  });
}

export function hasCompanion(journal: Journal) {
  return journal.metAt !== undefined || journal.companionName !== undefined || journal.appearance !== undefined || journal.entries.length > 0;
}

export type SyncRecord = { revision: number; journal: Journal };
export type ConflictArchive = { at: number; side: 'local' | 'remote' | 'previous'; journal: Journal };
export type StoredConflictArchive = ConflictArchive & { key: string };

export async function journalSyncTransaction(
  scope: string,
  change?: { expected: string; record: SyncRecord; replace: boolean; archive?: ConflictArchive },
) {
  const db = await openDatabase();
  return new Promise<{ journal: Journal; baseline?: SyncRecord; changed: boolean }>((resolve, reject) => {
    const transaction = db.transaction('journal', change ? 'readwrite' : 'readonly');
    const store = transaction.objectStore('journal');
    const local = store.get(scope);
    const metadata = store.get(scope + ':sync');
    let result: { journal: Journal; baseline?: SyncRecord; changed: boolean };
    transaction.onabort = () => reject(transaction.error ?? new Error('기록 동기화에 실패했어요.'));
    transaction.oncomplete = () => resolve(result);
    metadata.onsuccess = () => {
      const journal = (local.result as Journal | undefined) ?? emptyJournal;
      const baseline = metadata.result as SyncRecord | undefined;
      result = { journal, baseline, changed: false };
      if (!change || (baseline && baseline.revision >= change.record.revision)) return;
      if (change.replace && journalSnapshot(journal) !== change.expected) return;
      if (change.archive) writeConflictArchive(store, scope, change.archive);
      store.put(change.record, scope + ':sync');
      if (change.replace) store.put(change.record.journal, scope);
      result = { journal: change.replace ? change.record.journal : journal, baseline: change.record, changed: true };
    };
  });
}

function writeConflictArchive(store: IDBObjectStore, scope: string, archive: ConflictArchive) {
  const key = scope + ':conflict:' + archive.at + ':' + crypto.randomUUID();
  store.put(archive, key);
  store.put(key, scope + ':latest-conflict');
}

export async function archiveConflict(scope: string, expected: string, archive: ConflictArchive) {
  const db = await openDatabase();
  return new Promise<boolean>((resolve, reject) => {
    const transaction = db.transaction('journal', 'readwrite');
    const store = transaction.objectStore('journal');
    const current = store.get(scope);
    let archived = false;
    transaction.onabort = () => reject(transaction.error ?? new Error('기록을 보관하지 못했어요.'));
    transaction.oncomplete = () => resolve(archived);
    current.onsuccess = () => {
      if (journalSnapshot((current.result as Journal | undefined) ?? emptyJournal) !== expected) return;
      writeConflictArchive(store, scope, archive);
      archived = true;
    };
  });
}

export async function latestConflictArchive(scope: string) {
  const db = await openDatabase();
  return new Promise<StoredConflictArchive | undefined>((resolve, reject) => {
    const store = db.transaction('journal', 'readonly').objectStore('journal');
    const latest = store.get(scope + ':latest-conflict');
    latest.onerror = () => reject(latest.error);
    latest.onsuccess = () => {
      const key = latest.result;
      if (typeof key !== 'string') return resolve(undefined);
      const archive = store.get(key);
      archive.onerror = () => reject(archive.error);
      archive.onsuccess = () => resolve(archive.result && { ...archive.result as ConflictArchive, key });
    };
  });
}

export async function restoreConflictArchive(scope: string, key: string, expected: string) {
  const db = await openDatabase();
  return new Promise<Journal | undefined>((resolve, reject) => {
    const transaction = db.transaction('journal', 'readwrite');
    const store = transaction.objectStore('journal');
    const current = store.get(scope);
    const latest = store.get(scope + ':latest-conflict');
    let restored: Journal | undefined;
    transaction.onabort = () => reject(transaction.error ?? new Error('보관 기록을 복원하지 못했어요.'));
    transaction.oncomplete = () => resolve(restored);
    latest.onsuccess = () => {
      const existing = (current.result as Journal | undefined) ?? emptyJournal;
      if (latest.result !== key || journalSnapshot(existing) !== expected) return;
      const archive = store.get(key);
      archive.onsuccess = () => {
        const value = archive.result as ConflictArchive | undefined;
        if (!value) return;
        writeConflictArchive(store, scope, { at: Date.now(), side: 'previous', journal: existing });
        store.put(value.journal, scope);
        restored = value.journal;
      };
    };
  });
}

export async function adoptGuestJournal(scope: string) {
  if (scope === 'current') throw new Error('Google 계정으로 먼저 로그인해 주세요.');
  const db = await openDatabase();
  return new Promise<Journal | undefined>((resolve, reject) => {
    const transaction = db.transaction('journal', 'readwrite');
    const store = transaction.objectStore('journal');
    const guest = store.get('current');
    const account = store.get(scope);
    let result: Journal | undefined;
    transaction.onabort = () => reject(transaction.error ?? new Error('기록을 옮기지 못했어요.'));
    transaction.oncomplete = () => resolve(result);
    account.onsuccess = () => {
      const previous = guest.result as Journal | undefined;
      const existing = account.result as Journal | undefined;
      if ((existing && hasCompanion(existing)) || !previous || !hasCompanion(previous)) return;
      result = previous;
      store.put(previous, scope);
      store.delete('current');
    };
  });
}
