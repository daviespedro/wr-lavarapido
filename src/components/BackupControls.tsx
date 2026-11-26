import { useEffect, useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { backupCounts, parseBackup, restoreBackup, useDatabase } from '../lib/store';
import { downloadBackup } from '../lib/backup';
import { Notice } from './Layout';

export function BackupControls() {
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const { db, error: storageError } = useDatabase();
  const [preview, setPreview] = useState<{
    name: string; date: string; entries: ReturnType<typeof parseBackup>; counts: ReturnType<typeof backupCounts>;
  } | null>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!preview || !element) return;
    element.showModal();
    return () => element.close();
  }, [preview]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ message: string; error?: boolean } | null>(null);
  function download() {
    try {
      downloadBackup();
      setNotice({ message: 'Download do backup iniciado. Guarde o arquivo em um local seguro.' });
    } catch (error) { setNotice({ message: (error as Error).message, error: true }); }
  }
  async function upload(file?: File) {
    if (!file) return;
    setBusy(true);
    try {
      let value: unknown;
      try { value = JSON.parse(await file.text()); }
      catch { throw new Error('Não foi possível ler o arquivo. Selecione um backup JSON válido.'); }
      let entries;
      try { entries = parseBackup(value); }
      catch { throw new Error('Backup incompatível ou inválido. Use um arquivo exportado por esta versão do sistema. Seus dados atuais foram preservados.'); }
      const timestamp = value && typeof value === 'object' && 'exportedAt' in value && typeof value.exportedAt === 'string'
        ? Date.parse(value.exportedAt) : NaN;
      setNotice(null);
      setPreview({ name: file.name, date: Number.isFinite(timestamp) ? new Date(timestamp).toLocaleString('pt-BR') : '',
        entries, counts: backupCounts(entries) });
    } catch (error) { setNotice({ message: (error as Error).message, error: true }); }
    finally { setBusy(false); if (input.current) input.current.value = ''; }
  }
  function confirmRestore() {
    if (!preview) return;
    try {
      restoreBackup(preview.entries);
      setNotice({ message: 'Backup restaurado. Os dados já estão disponíveis no sistema.' });
    } catch (error) { setNotice({ message: (error as Error).message, error: true }); }
    setPreview(null);
  }
  return <section className="backup-footer no-print" aria-labelledby="backup-title">
    <h2 id="backup-title">Configurações / Segurança</h2>
    {notice && <Notice {...notice} onClose={() => setNotice(null)}/>}
    <div className="backup-bar"><p>Seus dados ficam neste navegador. Faça backups regularmente.</p><div className="backup-actions">
      <button className="secondary" type="button" onClick={download} disabled={busy}><Download size={16}/> Exportar Backup</button>
      <button className="secondary" type="button" onClick={() => input.current?.click()} disabled={busy}><Upload size={16}/> {busy ? 'Importando…' : 'Importar Backup'}</button>
      <input ref={input} className="hidden" type="file" accept=".json,application/json" aria-label="Arquivo de backup" onChange={event => { void upload(event.target.files?.[0]); }}/>
    </div></div>
    {preview && <dialog ref={dialog} className="vehicle-dialog panel" aria-labelledby="restore-title" onCancel={() => setPreview(null)}>
      <h2 id="restore-title">Conferir backup</h2>
      <p className="mt-4 break-all">{preview.name}</p>
      {preview.date && <p className="muted">Exportado em {preview.date}</p>}
      <table className="my-4 w-full"><caption className="sr-only">Comparação antes da restauração</caption>
        <thead><tr><th scope="col">Registros</th><th scope="col" className="numeric">No navegador</th><th scope="col" className="numeric">No arquivo</th></tr></thead>
        <tbody>{[
          ['Clientes', db.clients.length, preview.counts.clients],
          ['No pátio', db.vehicles.length, preview.counts.yard],
          ['Lançamentos', db.transactions.length, preview.counts.transactions],
        ].map(([label, current, saved]) => <tr key={label}><th scope="row">{label}</th><td className="numeric">{storageError ? '—' : current}</td><td className="numeric">{saved}</td></tr>)}</tbody>
      </table>
      <p>Restaurar este arquivo substituirá todos os dados atuais deste navegador, inclusive registros mais recentes.</p>
      <div className="flex flex-wrap justify-end gap-2 mt-4">
        <button type="button" autoFocus className="secondary" onClick={() => setPreview(null)}>Cancelar</button>
        <button type="button" className="primary" onClick={confirmRestore}>Restaurar backup</button>
      </div>
    </dialog>}
  </section>;
}
