import { useState } from 'react';
import { savePromotion, type Promotion } from '../../lib/marketing';
import { parseMoney, currency } from '../../lib/format';
import { readCatalog, updateMarketing, useDatabase } from '../../lib/store';

export const weekdays = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const newPromotion = (): Promotion => ({
  id: crypto.randomUUID(), title: '', description: '', serviceIds: [], mode: 'price',
  value: 0, weekdays: [], start: '', end: '', active: true,
});
export function Promotions() {
  const { marketing, catalog } = useDatabase();
  const [editing, setEditing] = useState<Promotion | null>(() => marketing.promotions.length ? null : newPromotion());
  const [notice, setNotice] = useState('');
  return <>
    {!editing && <button className="primary mb-4" onClick={() => { setEditing(newPromotion()); setNotice(''); }}>+ Nova promoção</button>}
    {notice && <p className="notice" role="status">{notice}</p>}
    {editing && <form key={editing.id} className="panel marketing-panel field-stack mb-4" onSubmit={event => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      try {
        const mode = String(fields.get('mode')) as Promotion['mode'];
        const promotion: Promotion = {
          id: editing.id, title: String(fields.get('title')).trim(), description: String(fields.get('description')).trim(),
          mode, value: mode === 'price' ? parseMoney(String(fields.get('value'))) : Number(String(fields.get('value')).replace(',', '.')),
          serviceIds: fields.getAll('services').map(String), weekdays: fields.getAll('days').map(Number),
          start: String(fields.get('start')), end: String(fields.get('end')), active: fields.get('active') === 'on',
        };
        updateMarketing(data => savePromotion(data, promotion, readCatalog()));
        setEditing(null); setNotice('Promoção salva.');
      } catch (error) { setNotice((error as Error).message); }
    }}>
      <h2>{marketing.promotions.some(item => item.id === editing.id) ? 'Editar promoção' : 'Criar promoção'}</h2>
      <label>Título<input name="title" defaultValue={editing.title} maxLength={120} required/></label>
      <label>Descrição<textarea name="description" defaultValue={editing.description} maxLength={1200}/></label>
      <fieldset className="field-stack"><legend>Serviços participantes</legend>
        <label className="choice"><input type="checkbox" disabled={!catalog.length}
          checked={catalog.length > 0 && catalog.every(service => editing.serviceIds.includes(service.id))}
          ref={input => { if (input) input.indeterminate = catalog.some(service => editing.serviceIds.includes(service.id)) && !catalog.every(service => editing.serviceIds.includes(service.id)); }}
          onChange={event => {
            const checked = event.currentTarget.checked;
            setEditing(current => current && ({ ...current, serviceIds: checked ? catalog.map(service => service.id) : [] }));
          }}/><strong>Todos os serviços</strong></label>
        <p className="muted" aria-live="polite">{catalog.filter(service => editing.serviceIds.includes(service.id)).length} de {catalog.length} serviços selecionados</p>
        <div className="choice-grid">{catalog.map(service => <label key={service.id} className="choice">
          <input type="checkbox" name="services" value={service.id} checked={editing.serviceIds.includes(service.id)} onChange={event => {
            const checked = event.currentTarget.checked;
            setEditing(current => current && ({ ...current, serviceIds: checked ? [...current.serviceIds, service.id] : current.serviceIds.filter(id => id !== service.id) }));
          }}/>{service.name}
        </label>)}</div>
        {!catalog.length && <p className="muted">Adicione serviços no catálogo para selecionar os participantes.</p>}
      </fieldset>
      <label>Tipo de oferta<select name="mode" defaultValue={editing.mode}><option value="price">Preço promocional em reais</option><option value="percent">Desconto percentual</option></select></label>
      <label>Valor da oferta (R$ ou % conforme o tipo)<input name="value" inputMode="decimal" defaultValue={editing.value ? (editing.mode === 'price' ? (editing.value / 100).toFixed(2) : editing.value) : ''} required/></label>
      <fieldset><legend>Dias da semana · São Paulo</legend><div className="choice-grid">{weekdays.map((day, index) => <label className="choice" key={day}>
        <input type="checkbox" name="days" value={index} defaultChecked={editing.weekdays.includes(index)}/>{day}
      </label>)}</div></fieldset>
      <div className="filter-grid"><label>Data inicial (opcional)<input type="date" name="start" defaultValue={editing.start}/></label>
        <label>Data final (opcional)<input type="date" name="end" defaultValue={editing.end}/></label></div>
      <p className="muted">Sem data final, a oferta se repete semanalmente nos dias selecionados.</p>
      <label className="choice"><input type="checkbox" name="active" defaultChecked={editing.active}/>Promoção ativa</label>
      <div className="flex flex-wrap gap-3"><button className="primary">Salvar promoção</button><button className="secondary" type="button" onClick={() => setEditing(null)}>Cancelar</button></div>
    </form>}
    <div className="catalog-grid">{marketing.promotions.map(promotion => <article key={promotion.id} className="panel marketing-panel field-stack">
      <h2>{promotion.title}</h2><p>{promotion.description}</p>
      <p>{promotion.active ? 'Ativa' : 'Desativada'} · {promotion.mode === 'price' ? currency(promotion.value) : promotion.value + '% de desconto'}</p>
      <p>{promotion.weekdays.map(day => weekdays[day]).join(', ')}</p>
      <p className="muted">{promotion.start || 'Sem início definido'} a {promotion.end || 'sem término'}</p>
      <p>{promotion.serviceIds.map(id => catalog.find(service => service.id === id)?.name ?? 'Serviço removido').join(', ')}</p>
      <div className="flex flex-wrap gap-2">
        <button className="secondary" onClick={() => { setEditing(promotion); setNotice(''); }}>Editar</button>
        <button className="secondary" onClick={() => {
          try { updateMarketing(data => savePromotion(data, { ...promotion, active: !promotion.active }, readCatalog())); setNotice('Status atualizado.'); }
          catch (error) { setNotice((error as Error).message); }
        }}>{promotion.active ? 'Desativar' : 'Ativar'}</button>
        <button className="secondary danger-outline" onClick={() => {
          if (!confirm('Excluir esta promoção? As campanhas anteriores serão preservadas.')) return;
          try { updateMarketing(data => ({ ...data, promotions: data.promotions.filter(item => item.id !== promotion.id) })); setNotice('Promoção excluída.'); }
          catch (error) { setNotice((error as Error).message); }
        }}>Excluir</button>
      </div>
    </article>)}</div>
    {!marketing.promotions.length && <p>Nenhuma promoção cadastrada.</p>}
  </>;
}
