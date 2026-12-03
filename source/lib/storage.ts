import { emptyJournal, type Journal } from './companion';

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

export async function journalTransaction(update?: (current: Journal) => Journal) {
  const db = await openDatabase();
  return new Promise<Journal>((resolve, reject) => {
    const transaction = db.transaction('journal', update ? 'readwrite' : 'readonly');
    const store = transaction.objectStore('journal');
    const request = store.get('current');
    let result: Journal;
    let failure: unknown;
    transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('저장에 실패했습니다.'));
    transaction.oncomplete = () => resolve(result);
    request.onsuccess = () => {
      const current = (request.result as Journal | undefined) ?? emptyJournal;
      try {
        result = update ? update(current) : current;
        if (update && result !== current) store.put(result, 'current');
      } catch (error) {
        failure = error;
        transaction.abort();
      }
    };
  });
}
