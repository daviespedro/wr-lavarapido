import { useState } from 'react';
import { currency, parseMoney } from '../../lib/format';
import { readPhoto } from '../../lib/marketing-media';
import { updateCatalog, useDatabase } from '../../lib/store';
import type { ServiceType } from '../../lib/types';
import { CatalogCards } from '../CatalogCards';

export function CatalogEditor({ date }: { date: Date }) {
  const { catalog, marketing } = useDatabase();
  return <>
    <p className="muted mb-4">Este é o mesmo catálogo usado na Recepção. Defina um preço para oferecer descontos.</p>
    <div className="catalog-grid">{catalog.map(service => <ServiceEditor key={service.id} service={service}/>)}</div>
    {!catalog.length && <p>Adicione serviços pelo botão Gerenciar na Recepção.</p>}
    <h2 className="mt-6 mb-4">Prévia do catálogo</h2>
    <CatalogCards catalog={catalog} promotions={marketing.promotions} date={date}/>
  </>;
}
function ServiceEditor({ service }: { service: ServiceType }) {
  const [photo, setPhoto] = useState(service.photo);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  return <form className="panel marketing-panel field-stack" onSubmit={event => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    try {
      const name = String(fields.get('name')).trim();
      const rawPrice = String(fields.get('price')).trim();
      if (!name) throw new Error('Informe o nome.');
      updateCatalog(current => current.map(item => item.id === service.id ? {
        ...item, name, description: String(fields.get('description')).trim(), photo,
        suggestedAmount: rawPrice ? parseMoney(rawPrice) : undefined,
      } : item));
      setNotice('Serviço salvo.');
    } catch (error) { setNotice((error as Error).message); }
  }}>
    <label>Nome<input name="name" defaultValue={service.name} maxLength={100} required/></label>
    <label>Descrição<textarea name="description" defaultValue={service.description} maxLength={1200}/></label>
    <label>Preço original (R$)<input name="price" inputMode="decimal" defaultValue={service.suggestedAmount === undefined ? '' : (service.suggestedAmount / 100).toFixed(2)}/></label>
    {photo && <img className="service-photo" src={photo} alt={service.name}/>}
    <label>Foto<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={async event => {
      const file = event.currentTarget.files?.[0];
      if (!file) return;
      setBusy(true);
      try { setPhoto(await readPhoto(file)); setNotice('Foto pronta. Salve o serviço para aplicar.'); }
      catch (error) { setNotice((error as Error).message); }
      finally { setBusy(false); }
    }}/></label>
    {photo && <button type="button" className="secondary" onClick={() => setPhoto(undefined)}>Remover foto</button>}
    <button className="primary" disabled={busy}>{busy ? 'Preparando foto…' : 'Salvar serviço'}</button>
    {notice && <p role="status">{notice}</p>}
  </form>;
}
