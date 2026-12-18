import { useState, type InputHTMLAttributes } from 'react';
import { commitDatabase } from '../../lib/store';
import { operations, type Operations } from '../../lib/operations';
import type { Database } from '../../lib/types';
import { whatsappUrl } from '../../lib/whatsapp';
import type { DocumentTable } from '../../lib/documents';
import { PrintLogo } from '../PrintLogo';

export function useOperation() {
  const [notice, setNotice] = useState('');
  function run(action: () => void) {
    try { action(); setNotice(''); } catch (error) { setNotice((error as Error).message); }
  }
  function save(update: (op: Operations, db: Database) => Operations, done?: () => void) {
    run(() => { commitDatabase(db => ({ ...db, operations: update(operations(db), db) })); done?.(); });
  }
  return { run, save, notice };
}
export function Field({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return <label>{label}<input {...props}/></label>;
}
export const fieldText = (form: FormData, name: string) => String(form.get(name) ?? '').trim();

export function sendFile(file: File) {
  const share = { files: [file] };
  if (navigator.canShare?.(share)) return navigator.share(share);
  download(file, file.name);
}
export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function DocumentActions({ title, lines, filename, phone, message, image, table, compact, preview, startSharing }: {
  title: string; lines: string[]; filename: string; phone?: string; message?: string; image?: boolean; table?: DocumentTable; compact?: boolean; preview?: boolean; startSharing?: boolean;
}) {
  const [draft, setDraft] = useState<string | undefined>(startSharing ? message ?? '' : undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function action(kind: 'download' | 'share' | 'print' | 'image' | 'preview') {
    const tab = (kind === 'print' || kind === 'preview') ? window.open('', '_blank') : null;
    setBusy(true); setError('');
    try {
      if ((kind === 'print' || kind === 'preview') && !tab) throw new Error('Permita a abertura da janela de impressão.');
      const { buildDocument } = await import('../../lib/documents');
      const pdf = await buildDocument(title, lines, table);
      if (kind === 'image') download(await pdf.image(), filename + '.png');
      else {
        const file = new File([pdf.blob], filename + '.pdf', { type: 'application/pdf' });
        if (tab) {
          tab.opener = null;
          tab.location.href = URL.createObjectURL(file);
        } else if (kind === 'share') await sendFile(file);
        else download(file, file.name);
      }
    } catch (cause) {
      tab?.close();
      if ((cause as Error).name !== 'AbortError') setError((cause as Error).message);
    } finally { setBusy(false); }
  }
  const buttons = <div className="flex flex-wrap gap-2">
      {preview && <button className="secondary" disabled={busy} onClick={() => void action('preview')}>Visualizar PDF</button>}
      <button className="secondary" disabled={busy} onClick={() => void action('download')}>Baixar PDF</button>
      <button className="secondary" disabled={busy} onClick={() => void action('print')}>{compact ? 'Imprimir' : 'Abrir PDF para imprimir'}</button>
      {!compact && <button className="secondary" disabled={busy} onClick={() => void action('share')}>Compartilhar PDF</button>}
      {image && <button className="secondary" disabled={busy} onClick={() => void action('image')}>Baixar imagem</button>}
      {phone && <button className="secondary" onClick={() => setDraft(draft === undefined ? message ?? '' : undefined)}>{compact ? 'Enviar pelo WhatsApp' : 'Compartilhar pelo WhatsApp'}</button>}
    </div>;
  return <>
    {compact ? <details><summary className="primary">Compartilhar cartão</summary><div className="mt-3">{buttons}</div></details> : buttons}
    {draft !== undefined && phone && <div className="field-stack">
      <label>Revisar mensagem<textarea value={draft} onChange={event => setDraft(event.target.value)}/></label>
      <a className="secondary" href={whatsappUrl(phone, draft)} target="_blank" rel="noopener noreferrer">Abrir WhatsApp e anexar o arquivo baixado</a>
    </div>}
    {busy && <p role="status">Gerando documento…</p>}{error && <p role="alert">{error}</p>}
  </>;
}

export function DocumentPreview({ title, lines }: { title: string; lines: string[] }) {
  return <div className="field-stack"><PrintLogo/><h2>{title}</h2>{lines.filter(Boolean).map((line, i) => <p className="whitespace-pre-wrap break-words" key={i}>{line}</p>)}</div>;
}
