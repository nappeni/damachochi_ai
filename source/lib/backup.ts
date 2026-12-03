import { validateJournal, type Journal } from './companion';

const encoder = new TextEncoder();
const magic = encoder.encode('TURTLE01');
const headerLength = magic.length + 16 + 12;
export const maximumBackupBytes = 32 * 1024 * 1024;

async function keyFor(password: string, salt: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 600_000, hash: 'SHA-256' },
    material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
}

export async function createBackup(journal: Journal, password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const clear = encoder.encode(JSON.stringify(journal));
  if (clear.byteLength + headerLength + 16 > maximumBackupBytes) throw new Error('백업 크기 한도를 초과했습니다.');
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFor(password, salt), clear);
  return new Blob([magic, salt, iv, encrypted], { type: 'application/octet-stream' });
}

export async function readBackup(file: File, password: string) {
  if (file.size < headerLength + 16 || file.size > maximumBackupBytes) throw new Error('백업 크기가 올바르지 않습니다.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!magic.every((byte, index) => bytes[index] === byte)) throw new Error('지원하지 않는 백업 파일입니다.');
  const salt = bytes.slice(magic.length, magic.length + 16);
  const iv = bytes.slice(magic.length + 16, headerLength);
  let clear: ArrayBuffer;
  try {
    clear = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv }, await keyFor(password, salt), bytes.slice(headerLength),
    );
  } catch {
    throw new Error('암호가 틀렸거나 백업이 손상되었습니다.');
  }
  return validateJournal(JSON.parse(new TextDecoder().decode(clear)));
}
