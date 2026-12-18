import { useEffect, useRef, useState } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { currency, parseMoney } from '../../lib/format';
import { readPhoto } from '../../lib/marketing-media';
import { updateCatalog, useDatabase } from '../../lib/store';
import type { ServiceType } from '../../lib/types';
import { CatalogCards } from '../CatalogCards';

export function CatalogEditor({ date }: { date: Date }) {
  const { catalog, marketing } = useDatabase();
  const [editing, setEditing] = useState<ServiceType | 'new' | null>(null);
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState('');
  const rows = catalog.filter(service => service.name.toLocaleLowerCase('pt-BR').includes(query.trim().toLocaleLowerCase('pt-BR')));
  const visible = catalog.filter(service => service.publicVisible !== false);
  return <>
    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
      <p className="muted">Gerencie os serviços usados na Recepção e no catálogo público.</p>
      <button className="primary" type="button" onClick={() => setEditing('new')}><Plus size={17}/> Novo serviço</button>
    </div>
    {notice && <p className="notice" role="status">{notice}</p>}
    <div className="field mb-4"><label htmlFor="catalog-search">Buscar serviço</label><input id="catalog-search" type="search" className="w-full" placeholder="Nome do serviço" value={query} onChange={event => setQuery(event.target.value)}/></div>
    <div className="catalog-grid">{rows.map(service => <article key={service.id} className="panel marketing-panel field-stack">
      {service.photo && <img className="service-photo" src={service.photo} alt={service.name}/>}
      <h2>{service.name}</h2>
      {service.description && <p>{service.description}</p>}
      <p>{service.suggestedAmount === undefined ? 'Preço a consultar' : currency(service.suggestedAmount)}</p>
      <p className="muted">{service.publicVisible === false ? 'Oculto no catálogo público' : 'Visível no catálogo público'}</p>
      <div className="flex flex-wrap gap-2">
        <button className="secondary" type="button" onClick={() => setEditing(service)}><Pencil size={16}/> Editar</button>
        <button className="secondary" type="button" onClick={() => {
          try {
            updateCatalog(current => current.map(item => item.id === service.id ? { ...item, publicVisible: item.publicVisible === false } : item));
            setNotice('Visibilidade atualizada. Compartilhe um novo link para divulgar esta versão.');
          } catch (error) { setNotice((error as Error).message); }
        }}>{service.publicVisible === false ? 'Mostrar no catálogo' : 'Ocultar do catálogo'}</button>
        <button className="secondary danger-outline" type="button" onClick={() => {
          if (!confirm('Remover este tipo de serviço? Os atendimentos, pagamentos e recibos já registrados serão preservados.')) return;
          try {
            updateCatalog(current => current.filter(item => item.id !== service.id));
            setNotice('Tipo de serviço removido. Compartilhe um novo link para divulgar esta versão.');
          } catch (error) { setNotice((error as Error).message); }
        }}><Trash2 size={16}/> Remover</button>
      </div>
    </article>)}</div>
    {!rows.length && <p className="muted">{catalog.length ? 'Nenhum serviço encontrado para esta busca.' : 'Nenhum serviço cadastrado. Adicione o primeiro serviço acima.'}</p>}
    {editing && <ServiceEditor service={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} onSaved={() => {
      setEditing(null); setQuery(''); setNotice('Serviço salvo. A Recepção já foi atualizada. Compartilhe um novo link para divulgar esta versão.');
    }}/>}
    <h2 className="mt-6 mb-4">Prévia do catálogo público</h2>
    <CatalogCards catalog={visible} promotions={marketing.promotions} date={date}/>
    {!visible.length && <p className="muted">Nenhum serviço visível no catálogo público.</p>}
  </>;
}

function ServiceEditor({ service, onClose, onSaved }: { service?: ServiceType; onClose: () => void; onSaved: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [photo, setPhoto] = useState(service?.photo);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} className="vehicle-dialog panel" aria-labelledby="service-editor-title" onCancel={onClose}>
    <div className="flex items-center justify-between gap-3"><h2 id="service-editor-title">{service ? 'Editar serviço' : 'Novo serviço'}</h2><button type="button" onClick={onClose} aria-label="Fechar edição de serviço"><X size={20}/></button></div>
    <form className="field-stack mt-4" onSubmit={event => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      try {
        const rawPrice = String(fields.get('price')).trim();
        const next: ServiceType = {
          id: service?.id ?? crypto.randomUUID(),
          name: String(fields.get('name')).trim(),
          description: String(fields.get('description')).trim(), photo,
          category: String(fields.get('category') ?? '').trim() || undefined,
          estimatedMinutes: fields.get('minutes') ? Number(fields.get('minutes')) : undefined,
          suggestedAmount: rawPrice ? parseMoney(rawPrice) : undefined,
          publicVisible: fields.get('visible') === 'on',
        };
        updateCatalog(current => {
          if (service && !current.some(item => item.id === service.id)) throw new Error('Este serviço foi removido em outra aba. Feche e confira o catálogo.');
          return service ? current.map(item => item.id === service.id ? next : item) : [...current, next];
        });
        onSaved();
      } catch (error) { setNotice((error as Error).message); }
    }}>
      <label>Nome do serviço<input name="name" defaultValue={service?.name} maxLength={100} required/></label>
      <label>Categoria<input name="category" maxLength={80} defaultValue={service?.category}/></label>
      <label>Tempo estimado em minutos<input name="minutes" type="number" min="1" max="1440" defaultValue={service?.estimatedMinutes}/></label>
      <label>Descrição<textarea name="description" defaultValue={service?.description} maxLength={1200}/></label>
      <label>Preço original / sugerido (R$)<input name="price" inputMode="decimal" defaultValue={service?.suggestedAmount === undefined ? '' : (service.suggestedAmount / 100).toFixed(2)}/></label>
      <p className="muted">Sem preço, o catálogo mostra “Consulte o valor”. Defina um preço original para criar promoções.</p>
      {photo && <img className="service-photo" src={photo} alt="Foto do serviço"/>}
      <label>Foto<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={async event => {
        const file = event.currentTarget.files?.[0];
        if (!file) return;
        setBusy(true);
        try { setPhoto(await readPhoto(file)); setNotice('Foto pronta para salvar.'); }
        catch (error) { setNotice((error as Error).message); }
        finally { setBusy(false); }
      }}/></label>
      {photo && <button type="button" className="secondary" onClick={() => setPhoto(undefined)}>Remover foto</button>}
      <label className="choice"><input type="checkbox" name="visible" defaultChecked={service?.publicVisible !== false}/>Exibir no catálogo público</label>
      {notice && <p role="alert" className="notice error">{notice}</p>}
      <button className="primary" disabled={busy}>{busy ? 'Preparando foto…' : 'Salvar serviço'}</button>
      <button className="secondary" type="button" onClick={onClose}>Cancelar</button>
    </form>
  </dialog>;
}
