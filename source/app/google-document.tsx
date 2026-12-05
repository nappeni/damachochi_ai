'use client';

import { useEffect, useRef, useState } from 'react';
import Script from 'next/script';
import {
  connectDrive, createGoogleDocument, DriveError, findCreatedDocument, selectDriveFolder, type DriveFolder,
} from '../lib/google-documents';

const pickerKey = process.env.NEXT_PUBLIC_GOOGLE_PICKER_API_KEY;
const projectNumber = process.env.NEXT_PUBLIC_GOOGLE_CLOUD_PROJECT_NUMBER;
const root = '내 드라이브 최상위';

export default function GoogleDocument({ instruction, credential, scope, clientId, googleReady, draftDocument }: {
  instruction: string;
  credential?: string;
  scope: string;
  clientId?: string;
  googleReady: boolean;
  draftDocument: (prompt: string) => Promise<string>;
}) {
  const recoveryKey = 'dalbuki-document-operation:' + scope;
  const [prompt, setPrompt] = useState(instruction);
  const [title, setTitle] = useState('');
  const [draft, setDraft] = useState('');
  const [folder, setFolder] = useState<DriveFolder>();
  const [driveToken, setDriveToken] = useState('');
  const [pickerReady, setPickerReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(false);
  const [saved, setSaved] = useState('');
  const [pending, setPending] = useState('');
  const running = useRef(false);

  useEffect(() => {
    try {
      const operation = sessionStorage.getItem(recoveryKey);
      if (operation && /^[a-f0-9-]{36}$/.test(operation)) setPending(operation);
    } catch { /* The first write will check that recovery storage is available. */ }
  }, [recoveryKey]);

  async function perform(action: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (reason) {
      if (reason instanceof DriveError && reason.status === 401) setDriveToken('');
      setError(reason instanceof Error ? reason.message : '작업을 완료하지 못했어요.');
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  function complete(id: string) {
    setSaved(id);
    setPending('');
    setPreview(false);
    sessionStorage.removeItem(recoveryKey);
  }

  function saveDocument() {
    if (!driveToken || !title.trim() || !draft.trim() || pending || !preview || saved) return;
    void perform(async () => {
      const operation = crypto.randomUUID();
      sessionStorage.setItem(recoveryKey, operation);
      setPending(operation);
      try {
        complete(await createGoogleDocument(driveToken, title.trim(), draft.trim(), folder, operation));
      } catch (reason) {
        if (reason instanceof DriveError && [400, 401, 403, 404, 429].includes(reason.status)) {
          sessionStorage.removeItem(recoveryKey);
          setPending('');
          setPreview(false);
          throw reason;
        }
        throw new Error('저장 결과가 불확실해요. 다시 만들기 전에 저장 결과를 확인해 주세요.');
      }
    });
  }

  return <section className="chat-tool-controls" aria-label="Google 문서 작성">
    {pickerKey && projectNumber && <Script id="google-drive-picker" src="https://apis.google.com/js/api.js"
      strategy="afterInteractive" onReady={() => setPickerReady(true)}
      onError={() => setError('Drive 폴더 선택기를 불러오지 못했어요.')} />}
    <h2>Google 문서 만들기</h2>
    {!credential || !clientId ? <p>Google로 로그인하고 AI를 연결하면 새 문서를 만들 수 있어요.</p>
      : saved ? <p role="status">문서를 저장했어요. <a className="underline"
        href={`https://docs.google.com/document/d/${encodeURIComponent(saved)}/edit`} target="_blank" rel="noreferrer">Google 문서 열기</a></p>
      : <>
        {!driveToken && <button type="button" disabled={busy || !googleReady} onClick={() => void perform(async () => {
          setDriveToken(await connectDrive(clientId, credential));
        })}>Google Docs·Drive 연결</button>}
        {pending ? <>
          <p>이전에 요청한 문서의 저장 결과를 확인해 주세요.</p>
          <button type="button" disabled={busy || !driveToken} onClick={() => void perform(async () => {
            const id = await findCreatedDocument(driveToken, pending);
            if (id) complete(id);
            else setError('Drive에서 아직 해당 문서를 찾지 못했어요. 잠시 후 저장 결과를 다시 확인해 주세요.');
          })}>저장 결과 확인</button>
          <button type="button" className="secondary" disabled={busy} onClick={() => {
            if (!window.confirm('Drive에서 문서가 만들어지지 않았음을 확인했나요? 확인 결과를 지우면 새로 저장할 수 있어요.')) return;
            sessionStorage.removeItem(recoveryKey);
            setPending('');
            setPreview(false);
            setError('');
          }}>Drive 확인 후 새로 시도</button>
        </> : <>
          <label htmlFor="document-prompt">어떤 문서를 쓸까요?</label>
          <textarea id="document-prompt" className="w-full rounded-lg border p-2" maxLength={1000}
            rows={3} value={prompt} disabled={busy}
            onChange={event => { setPrompt(event.target.value); setPreview(false); }} />
          <p className="hint">초안을 만들 때 위에 입력한 요청을 OpenAI에 보내요.</p>
          <button type="button" disabled={busy || !prompt.trim()} onClick={() => void perform(async () => {
            const text = await draftDocument(prompt.trim());
            setDraft(text);
            setPreview(false);
          })}>AI로 초안 만들기</button>
          {draft && <>
            <label htmlFor="document-title">문서 제목</label>
            <input id="document-title" maxLength={150} value={title} disabled={busy}
              onChange={event => { setTitle(event.target.value); setPreview(false); }} />
            <label htmlFor="document-draft">문서 초안</label>
            <textarea id="document-draft" className="w-full rounded-lg border p-2" maxLength={6000}
              rows={8} value={draft} disabled={busy}
              onChange={event => { setDraft(event.target.value); setPreview(false); }} />
            <p>어디에 저장할까요? <strong>{folder?.name ?? root}</strong></p>
            <div className="row wrap">
              {folder && <button type="button" className="secondary" disabled={busy}
                onClick={() => { setFolder(undefined); setPreview(false); }}>{root}에 저장</button>}
              {pickerKey && projectNumber && <button type="button" className="secondary" disabled={busy || !driveToken || !pickerReady}
                onClick={() => void perform(async () => {
                  const picked = await selectDriveFolder(driveToken, pickerKey, projectNumber);
                  if (picked) { setFolder(picked); setPreview(false); }
                })}>다른 폴더 선택</button>}
            </div>
            {(!pickerKey || !projectNumber) && <p className="hint">폴더 선택기를 연결하면 다른 폴더에도 저장할 수 있어요.</p>}
            <button type="button" disabled={busy || !driveToken || !title.trim() || !draft.trim()}
              onClick={() => setPreview(true)}>저장 내용 확인</button>
            {preview && <div className="restore">
              <p><strong>{title.trim()}</strong> 문서를 <strong>{folder?.name ?? root}</strong>에 저장할까요?</p>
              <button type="button" disabled={busy || !driveToken} onClick={saveDocument}>확인하고 저장</button>
              <button type="button" className="secondary" disabled={busy} onClick={() => setPreview(false)}>취소</button>
            </div>}
          </>}
        </>}
      </>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
