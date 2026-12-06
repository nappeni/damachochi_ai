import type { OAuthClient } from './google-calendar';

const docsMime = 'application/vnd.google-apps.document';
const folderMime = 'application/vnd.google-apps.folder';
const driveScope = 'https://www.googleapis.com/auth/drive.file';
const driveUrl = 'https://www.googleapis.com/drive/v3';
export type DriveFolder = { id: string; name: string };

export class DriveError extends Error {
  constructor(public status: number) {
    super(status === 401 ? 'Google 연결이 만료됐어요. 다시 연결해 주세요.'
      : status === 403 ? '이 폴더에 저장할 권한이나 Google API 설정을 확인해 주세요.'
      : 'Google Drive 요청을 완료하지 못했어요.');
  }
}

async function authorized<T>(url: string, token: string, init?: RequestInit): Promise<T> {
  const result = await fetch(url, {
    ...init, headers: { Authorization: 'Bearer ' + token, ...init?.headers },
    signal: AbortSignal.timeout(20_000), cache: 'no-store',
  });
  if (!result.ok) throw new DriveError(result.status);
  return result.json() as Promise<T>;
}

export function connectDrive(clientId: string, credential: string) {
  const identity = (window as Window & { google?: { accounts: { oauth2?: OAuthClient } } }).google?.accounts.oauth2;
  const subject: unknown = JSON.parse(atob(credential.split('.')[1].replaceAll('-', '+').replaceAll('_', '/'))).sub;
  if (!identity || typeof subject !== 'string' || !subject) throw new Error('Google 로그인 상태를 확인해 주세요.');
  return new Promise<string>((resolve, reject) => {
    const scopes = ['openid', driveScope];
    identity.initTokenClient({
      client_id: clientId, login_hint: subject, scope: scopes.join(' '), include_granted_scopes: false,
      error_callback: () => reject(new Error('Google 권한 창이 닫혔어요. 다시 연결할 수 있어요.')),
      callback: response => {
        const token = response.access_token;
        if (!token || response.error || !identity.hasGrantedAllScopes(response, ...scopes)) {
          reject(new Error('Google Drive 권한을 허용해 주세요.'));
          return;
        }
        void authorized<{ sub: string }>('https://openidconnect.googleapis.com/v1/userinfo', token)
          .then(account => {
            if (account.sub !== subject) throw new Error('달북이에 로그인한 Google 계정으로 연결해 주세요.');
            resolve(token);
          }).catch(reject);
      },
    }).requestAccessToken({ prompt: 'select_account' });
  });
}

type PickerView = {
  setIncludeFolders(value: boolean): PickerView;
  setSelectFolderEnabled(value: boolean): PickerView;
  setMimeTypes(value: string): PickerView;
  setMode(value: string): PickerView;
};
type PickerBuilder = {
  addView(view: PickerView): PickerBuilder;
  setOAuthToken(value: string): PickerBuilder;
  setDeveloperKey(value: string): PickerBuilder;
  setAppId(value: string): PickerBuilder;
  setOrigin(value: string): PickerBuilder;
  setCallback(callback: (event: { action: string; docs?: { id: string }[] }) => void): PickerBuilder;
  build(): { setVisible(value: boolean): void };
};
type GooglePickerWindow = Window & {
  gapi?: { load(name: string, options: { callback: () => void; onerror: () => void; ontimeout: () => void; timeout: number }): void };
  google?: { picker?: {
    DocsView: new (id: string) => PickerView;
    PickerBuilder: new () => PickerBuilder;
    ViewId: { FOLDERS: string; DOCUMENTS: string };
    DocsViewMode: { LIST: string };
    Action: { PICKED: string; CANCEL: string };
  } };
};

async function pickDriveItem(token: string, developerKey: string, appId: string, folder: boolean) {
  const browser = window as GooglePickerWindow;
  await new Promise<void>((resolve, reject) => {
    const fail = () => reject(new Error('Drive 폴더 선택기를 열지 못했어요.'));
    if (!browser.gapi) return fail();
    browser.gapi.load('picker', { callback: resolve, onerror: fail, ontimeout: fail, timeout: 12_000 });
  });
  const picker = browser.google?.picker;
  if (!picker) throw new Error('Drive 폴더 선택기를 열지 못했어요.');
  const id = await new Promise<string | undefined>(resolve => {
    const view = new picker.DocsView(folder ? picker.ViewId.FOLDERS : picker.ViewId.DOCUMENTS)
      .setMode(picker.DocsViewMode.LIST).setMimeTypes(folder ? folderMime : docsMime);
    if (folder) view.setIncludeFolders(true).setSelectFolderEnabled(true);
    new picker.PickerBuilder().addView(view).setOAuthToken(token).setDeveloperKey(developerKey)
      .setAppId(appId).setOrigin(window.location.origin).setCallback(event => {
        if (event.action === picker.Action.PICKED) resolve(event.docs?.[0]?.id);
        if (event.action === picker.Action.CANCEL) resolve(undefined);
      }).build().setVisible(true);
  });
  return id;
}

export async function selectDriveFolder(token: string, developerKey: string, appId: string) {
  const id = await pickDriveItem(token, developerKey, appId, true);
  if (!id) return;
  const folder = await authorized<DriveFolder & {
    mimeType: string; trashed?: boolean; capabilities?: { canAddChildren?: boolean };
  }>(driveUrl + '/files/' + encodeURIComponent(id) + '?fields=id,name,mimeType,trashed,capabilities(canAddChildren)', token);
  if (folder.mimeType !== folderMime || folder.trashed || !folder.capabilities?.canAddChildren) throw new DriveError(403);
  return { id: folder.id, name: folder.name };
}

const docsUrl = 'https://docs.googleapis.com/v1/documents/';

type TextRun = { startIndex?: number; endIndex?: number; textRun?: { content?: string; textStyle?: { link?: object } } };
type DocumentBody = {
  documentId: string;
  title: string;
  revisionId?: string;
  body?: { content?: { paragraph?: { elements?: TextRun[] } }[] };
};
export type EditableParagraph = { start: number; end: number; text: string };
export type EditableDocument = { id: string; title: string; revision: string; paragraphs: EditableParagraph[] };

export async function readEditableDocument(token: string, id: string): Promise<EditableDocument> {
  const document = await authorized<DocumentBody>(docsUrl + encodeURIComponent(id) + '?suggestionsViewMode=SUGGESTIONS_INLINE', token);
  if (!document.revisionId || document.documentId !== id) throw new Error('수정 권한이 있는 문서를 골라 주세요.');
  const paragraphs = (document.body?.content ?? []).flatMap(({ paragraph }) => {
    if (paragraph?.elements?.length !== 1) return [];
    const [element] = paragraph.elements;
    const { startIndex, endIndex, textRun } = element;
    const content = textRun?.content;
    if (Object.keys(element).some(key => key.startsWith('suggested')) ||
        (textRun && Object.keys(textRun).some(key => key.startsWith('suggested'))) ||
        Object.keys(paragraph).some(key => key.startsWith('suggested')) || textRun?.textStyle?.link ||
        !content?.endsWith('\n') || startIndex === undefined || endIndex === undefined ||
        !Number.isInteger(startIndex) || startIndex < 1 || endIndex - startIndex !== content.length) return [];
    const text = content.slice(0, -1);
    return text.trim() && text.length <= 3000 && !/[\r\n]/.test(text)
      ? [{ start: startIndex, end: endIndex - 1, text }] : [];
  });
  return { id, title: document.title, revision: document.revisionId, paragraphs };
}

export async function selectEditableDocument(token: string, developerKey: string, appId: string) {
  const id = await pickDriveItem(token, developerKey, appId, false);
  return id ? readEditableDocument(token, id) : undefined;
}

export async function applyParagraphEdit(token: string, document: EditableDocument, paragraph: EditableParagraph, text: string) {
  if (!text.trim() || text.length > 3000 || /[\u0000-\u0008\u000a-\u001f\uE000-\uF8FF]/.test(text)) {
    throw new Error('줄바꿈이나 제어 문자가 없는 한 문단을 입력해 주세요.');
  }
  await authorized(docsUrl + encodeURIComponent(document.id) + ':batchUpdate', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      writeControl: { requiredRevisionId: document.revision },
      requests: [
        { insertText: { location: { index: paragraph.start }, text } },
        { deleteContentRange: { range: { startIndex: paragraph.start + text.length, endIndex: paragraph.end + text.length } } },
      ],
    }),
  });
}

export async function createGoogleDocument(token: string, title: string, text: string, folder: DriveFolder | undefined, operation: string) {
  const boundary = 'dalbuki-' + crypto.randomUUID();
  const metadata = {
    name: title, mimeType: docsMime, ...(folder ? { parents: [folder.id] } : {}),
    appProperties: { dalbukiOperation: operation },
  };
  const result = await authorized<{ id: string }>(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', token, {
      method: 'POST',
      headers: { 'Content-Type': 'multipart/related; boundary=' + boundary },
      body: [
        '--' + boundary, 'Content-Type: application/json; charset=UTF-8', '', JSON.stringify(metadata),
        '--' + boundary, 'Content-Type: text/plain; charset=UTF-8', '', text, '--' + boundary + '--', '',
      ].join('\r\n'),
    },
  );
  if (!result.id) throw new Error('문서가 생성됐는지 확인할 수 없어요.');
  return result.id;
}

export async function findCreatedDocument(token: string, operation: string) {
  const query = new URLSearchParams({
    q: "trashed = false and appProperties has { key='dalbukiOperation' and value='" + operation + "' }",
    fields: 'files(id)', pageSize: '2',
  });
  const list = await authorized<{ files?: { id: string }[] }>(driveUrl + '/files?' + query, token);
  return list.files?.length === 1 ? list.files[0].id : undefined;
}
