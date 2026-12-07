'use client';

import { useEffect, useRef, useState } from 'react';
import Script from 'next/script';
import {
  applyParagraphEdit, connectDrive, createGoogleDocument, DriveError, findCreatedDocument,
  selectDriveFolder, selectEditableDocument, type DriveFolder, type EditableDocument,
} from '../lib/google-documents';

const pickerKey = process.env.NEXT_PUBLIC_GOOGLE_PICKER_API_KEY;
const projectNumber = process.env.NEXT_PUBLIC_GOOGLE_CLOUD_PROJECT_NUMBER;
const root = '내 드라이브 최상위';
const operationId = /^[a-f0-9-]{36}$/;

function readRecovery(key: string) {
  const operation = localStorage.getItem(key);
  if (operation && operationId.test(operation)) return operation;
  // Keep recovery available for requests started before persistent storage was introduced.
  const previous = sessionStorage.getItem(key);
  if (!previous || !operationId.test(previous)) return '';
  localStorage.setItem(key, previous);
  sessionStorage.removeItem(key);
  return previous;
}

export default function GoogleDocument({ instruction, action, credential, scope, clientId, googleReady, draftDocument }: {
  instruction: string;
  action: 'create' | 'edit';
  credential?: string;
  scope: string;
  clientId?: string;
  googleReady: boolean;
  draftDocument: (prompt: string, excerpt?: string) => Promise<string>;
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
  const [document, setDocument] = useState<EditableDocument>();
  const [selectedParagraph, setSelectedParagraph] = useState<number>();
  const [consent, setConsent] = useState(false);
  const running = useRef(false);
  const paragraph = selectedParagraph === undefined ? undefined : document?.paragraphs[selectedParagraph];
  const editing = action === 'edit';

  useEffect(() => {
    try {
      setPending(readRecovery(recoveryKey));
    } catch {
      setError('이 브라우저에서 문서 저장 결과를 보관할 수 없어요.');
    }
  }, [recoveryKey]);

  function clearEdit() {
    setSelectedParagraph(undefined);
    setConsent(false);
    setDraft('');
    setPreview(false);
  }

  function saveEdit() {
    if (!document || !paragraph || !driveToken || !draft.trim() || !preview || saved) return;
    void perform(async () => {
      try {
        await applyParagraphEdit(driveToken, document, paragraph, draft);
        setSaved(document.id);
        clearEdit();
      } catch (reason) {
        setDocument(undefined);
        clearEdit();
        if (reason instanceof DriveError && reason.status === 400) {
          throw new Error('문서가 바뀌었거나 Google이 수정을 거부했어요. 최신 문서를 다시 선택해 주세요.');
        }
        if (!(reason instanceof DriveError) || reason.status >= 500) {
          throw new Error('수정 결과를 확인하지 못했어요. Google 문서에서 현재 내용을 확인해 주세요.');
        }
        throw reason;
      }
    });
  }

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
    localStorage.removeItem(recoveryKey);
  }

  function saveDocument() {
    if (!driveToken || !title.trim() || !draft.trim() || pending || !preview || saved) return;
    void perform(async () => {
      const previous = readRecovery(recoveryKey);
      if (previous) {
        setPending(previous);
        return;
      }
      const operation = crypto.randomUUID();
      localStorage.setItem(recoveryKey, operation);
      setPending(operation);
      try {
        complete(await createGoogleDocument(driveToken, title.trim(), draft.trim(), folder, operation));
      } catch (reason) {
        if (reason instanceof DriveError && [400, 401, 403, 404, 429].includes(reason.status)) {
          localStorage.removeItem(recoveryKey);
          setPending('');
          setPreview(false);
          throw reason;
        }
        throw new Error('저장 결과가 불확실해요. 다시 만들기 전에 저장 결과를 확인해 주세요.');
      }
    });
  }

  return <section className="chat-tool-controls" aria-label={editing ? 'Google 문서 수정' : 'Google 문서 작성'}>
    {pickerKey && projectNumber && <Script id="google-drive-picker" src="https://apis.google.com/js/api.js"
      strategy="afterInteractive" onReady={() => setPickerReady(true)}
      onError={() => setError('Drive 폴더 선택기를 불러오지 못했어요.')} />}
    <h2>{editing ? 'Google 문서 수정' : 'Google 문서 만들기'}</h2>
    {!credential || !clientId ? <p>Google로 로그인하고 AI를 연결하면 문서 작업을 할 수 있어요.</p>
      : saved ? <p role="status">{editing ? '문단을 수정했어요.' : '문서를 저장했어요.'} <a className="underline"
        href={`https://docs.google.com/document/d/${encodeURIComponent(saved)}/edit`} target="_blank" rel="noreferrer">Google 문서 열기</a></p>
      : <>
        {!driveToken && <button type="button" disabled={busy || !googleReady} onClick={() => void perform(async () => {
          setDriveToken(await connectDrive(clientId, credential));
        })}>Google Docs·Drive 연결</button>}
        {editing ? <>
          {pickerKey && projectNumber
            ? <button type="button" className="secondary" disabled={busy || !driveToken || !pickerReady}
              onClick={() => void perform(async () => {
                const picked = await selectEditableDocument(driveToken, pickerKey, projectNumber);
                if (picked) { setDocument(picked); clearEdit(); }
              })}>수정할 문서 선택</button>
            : <p className="hint">Google Picker를 설정하면 기존 문서를 선택할 수 있어요.</p>}
          {document && <>
            <p><a className="underline font-semibold" href={`https://docs.google.com/document/d/${encodeURIComponent(document.id)}/edit`}
              target="_blank" rel="noreferrer">{document.title}</a> · 첫 번째 탭</p>
            {document.paragraphs.length ? <>
              <label htmlFor="document-paragraph">수정할 문단</label>
              <select id="document-paragraph" value={selectedParagraph ?? ''} disabled={busy}
                onChange={event => {
                  clearEdit();
                  if (event.target.value) setSelectedParagraph(Number(event.target.value));
                }}>
                <option value="">문단을 골라 주세요</option>
                {document.paragraphs.map((item, index) => <option key={item.start} value={index}>
                  {index + 1}. {item.text.slice(0, 65)}{item.text.length > 65 ? '…' : ''}
                </option>)}
              </select>
            </> : <p>수정할 수 있는 일반 텍스트 문단이 없어요.</p>}
          </>}
          {paragraph && <>
            <p className="whitespace-pre-wrap break-words"><strong>원문</strong><br />{paragraph.text}</p>
            <label htmlFor="document-edit-prompt">어떻게 고칠까요?</label>
            <textarea id="document-edit-prompt" className="w-full rounded-lg border p-2" maxLength={1000}
              rows={3} value={prompt} disabled={busy} onChange={event => {
                setPrompt(event.target.value); setConsent(false); setDraft(''); setPreview(false);
              }} />
            <label>
              <input type="checkbox" checked={consent} disabled={busy} onChange={event => setConsent(event.target.checked)} />
              {' '}수정 요청과 선택한 문단을 OpenAI에 보내는 데 동의해요.
            </label>
            <button type="button" disabled={busy || !consent || !prompt.trim()} onClick={() => void perform(async () => {
              setConsent(false);
              setPreview(false);
              setDraft('');
              setDraft(await draftDocument(prompt.trim(), paragraph.text));
            })}>AI 수정안 만들기</button>
            {draft && <>
              <label htmlFor="document-revision">수정안</label>
              <textarea id="document-revision" className="w-full rounded-lg border p-2" rows={5}
                value={draft} maxLength={3000} disabled={busy} onChange={event => {
                  setDraft(event.target.value); setPreview(false);
                }} />
              <button type="button" disabled={busy || !driveToken || !draft.trim() || /[\r\n]/.test(draft)}
                onClick={() => setPreview(true)}>수정 내용 확인</button>
              {preview && <div className="restore">
                <p><strong>{document?.title}</strong>에서 위 문단을 수정안으로 바꿀까요?</p>
                <button type="button" disabled={busy || !driveToken} onClick={saveEdit}>확인하고 수정</button>
                <button type="button" className="secondary" disabled={busy} onClick={() => setPreview(false)}>취소</button>
              </div>}
            </>}
          </>}
        </> : pending ? <>
          <p>이전에 요청한 문서의 저장 결과를 확인해 주세요.</p>
          <button type="button" disabled={busy || !driveToken} onClick={() => void perform(async () => {
            const id = await findCreatedDocument(driveToken, pending);
            if (id) complete(id);
            else setError('Drive에서 아직 해당 문서를 찾지 못했어요. 잠시 후 저장 결과를 다시 확인해 주세요.');
          })}>저장 결과 확인</button>
          <button type="button" className="secondary" disabled={busy} onClick={() => {
            if (!window.confirm('Drive에서 문서가 만들어지지 않았음을 확인했나요? 확인 결과를 지우면 새로 저장할 수 있어요.')) return;
            localStorage.removeItem(recoveryKey);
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
