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
    ViewId: { FOLDERS: string };
    DocsViewMode: { LIST: string };
    Action: { PICKED: string; CANCEL: string };
  } };
};

export async function selectDriveFolder(token: string, developerKey: string, appId: string) {
  const browser = window as GooglePickerWindow;
  await new Promise<void>((resolve, reject) => {
    const fail = () => reject(new Error('Drive 폴더 선택기를 열지 못했어요.'));
    if (!browser.gapi) return fail();
    browser.gapi.load('picker', { callback: resolve, onerror: fail, ontimeout: fail, timeout: 12_000 });
  });
  const picker = browser.google?.picker;
  if (!picker) throw new Error('Drive 폴더 선택기를 열지 못했어요.');
  const id = await new Promise<string | undefined>(resolve => {
    const view = new picker.DocsView(picker.ViewId.FOLDERS).setIncludeFolders(true)
      .setSelectFolderEnabled(true).setMode(picker.DocsViewMode.LIST).setMimeTypes(folderMime);
    new picker.PickerBuilder().addView(view).setOAuthToken(token).setDeveloperKey(developerKey)
      .setAppId(appId).setOrigin(window.location.origin).setCallback(event => {
        if (event.action === picker.Action.PICKED) resolve(event.docs?.[0]?.id);
        if (event.action === picker.Action.CANCEL) resolve(undefined);
      }).build().setVisible(true);
  });
  if (!id) return;
  const folder = await authorized<DriveFolder & {
    mimeType: string; trashed?: boolean; capabilities?: { canAddChildren?: boolean };
  }>(driveUrl + '/files/' + encodeURIComponent(id) + '?fields=id,name,mimeType,trashed,capabilities(canAddChildren)', token);
  if (folder.mimeType !== folderMime || folder.trashed || !folder.capabilities?.canAddChildren) throw new DriveError(403);
  return { id: folder.id, name: folder.name };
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
