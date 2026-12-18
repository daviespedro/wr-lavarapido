import { useState } from 'react';
import { PageHeading } from '../components/Layout';
import { Field, fieldText, useOperation } from '../components/operations/Shared';
import { useDatabase } from '../lib/store';
import { notificationTypes, operations, templateDefaults, type Alert, type NotificationType } from '../lib/operations';

const templateLabels = { quote: 'Orçamento', ready: 'Veículo pronto', loyalty: 'Progresso de fidelidade', reward: 'Recompensa disponível', appointment: 'Lembrete de agendamento' };
const inArchive = (alert: Alert) => !!(alert.read || alert.archived);

export function Notifications() {
  const { db } = useDatabase();
  const op = operations(db);
  const { save, notice } = useOperation();
  const [category, setCategory] = useState('');
  const [view, setView] = useState('unread');
  const rows = op.alerts.filter(row => (!category || row.type === category)
    && (view === 'all' || (view === 'archived' ? inArchive(row) : !inArchive(row)))).sort((a, b) => Number(b.priority) - Number(a.priority) || b.at.localeCompare(a.at));
  function markRead(id?: string) {
    save(data => ({ ...data, alerts: data.alerts.map(row => id === undefined || row.id === id
      ? { ...row, read: true, archived: true } : row) }));
  }
  return <div className="field-stack">
    <PageHeading section="OPERAÇÃO" title="Notificações">Alertas e histórico da operação</PageHeading>
    {notice && <p className="notice error" role="alert">{notice}</p>}
    <div className="filter-grid">
      <label>Categoria<select value={category} onChange={e => setCategory(e.target.value)}><option value="">Todas</option>{notificationTypes.map(type => <option key={type}>{type}</option>)}</select></label>
      <label>Exibir<select value={view} onChange={e => setView(e.target.value)}><option value="unread">Não lidas</option><option value="archived">Arquivadas</option><option value="all">Histórico</option></select></label>
      <button className="secondary" disabled={!op.alerts.some(row => !inArchive(row))} onClick={() => markRead()}>Marcar todas como lidas</button>
    </div>
    <div className="catalog-grid">{rows.map(row => <article className="panel marketing-panel field-stack" key={row.id}>
      <p>{row.type} · {row.priority ? 'Prioritária' : 'Normal'} · {row.read ? 'Lida' : 'Não lida'}</p>
      <h2>{row.title}</h2><p>{row.description}</p><p className="muted">{new Date(row.at).toLocaleString('pt-BR')}</p>
      <div className="flex flex-wrap gap-2">
        <a className="secondary" href={row.href} onClick={() => { if (!inArchive(row)) markRead(row.id); }}>Abrir registro</a>
        {inArchive(row)
          ? <button className="secondary" onClick={() => save(data => ({ ...data, alerts: data.alerts.map(item => item.id === row.id ? { ...item, archived: false, read: false } : item) }))}>Marcar como não lida</button>
          : <button className="secondary" onClick={() => markRead(row.id)}>Marcar como lida</button>}
      </div>
    </article>)}</div>
    {!rows.length && <p className="muted">Nenhuma notificação nesta visualização.</p>}
    <details className="panel marketing-panel"><summary>Configurações de notificações, mensagens e empresa</summary>
      <form className="field-stack mt-4" onSubmit={event => {
        event.preventDefault(); const form = event.currentTarget; const f = new FormData(form);
        save(data => {
          const days = Number(f.get('days'));
          if (!Number.isInteger(days) || days < 0 || days > 30) throw new Error('Informe antecedência de 0 a 30 dias.');
          const templates = Object.fromEntries(Object.keys(templateDefaults).map(key => [key, fieldText(f, key) || templateDefaults[key as keyof typeof templateDefaults]])) as typeof templateDefaults;
          return { ...data, preferences: { days, enabled: f.getAll('enabled') as NotificationType[], priority: f.getAll('priority') as NotificationType[] },
            templates, company: { name: fieldText(f, 'company'), document: fieldText(f, 'document'), address: fieldText(f, 'address'), contact: fieldText(f, 'contact') } };
        }, () => form.closest('details')?.removeAttribute('open'));
      }}>
        <Field label="Antecedência dos alertas em dias" name="days" type="number" min="0" max="30" defaultValue={op.preferences.days} required/>
        <fieldset><legend>Categorias habilitadas</legend><div className="choice-grid">{notificationTypes.map(type => <label className="choice" key={type}><input type="checkbox" name="enabled" value={type} defaultChecked={op.preferences.enabled.includes(type)}/>{type}</label>)}</div></fieldset>
        <fieldset><legend>Categorias prioritárias</legend><div className="choice-grid">{notificationTypes.map(type => <label className="choice" key={type}><input type="checkbox" name="priority" value={type} defaultChecked={op.preferences.priority.includes(type)}/>{type}</label>)}</div></fieldset>
        <h3>Modelos de WhatsApp</h3>
        {Object.entries(templateLabels).map(([key, label]) => <label key={key}>{label}<textarea name={key} defaultValue={op.templates[key as keyof typeof templateDefaults]}/></label>)}
        <h3>Dados nos documentos</h3>
        <div className="filter-grid"><Field label="Nome da empresa" name="company" defaultValue={op.company.name} required/>
          <Field label="CNPJ" name="document" defaultValue={op.company.document}/><Field label="Endereço" name="address" defaultValue={op.company.address}/><Field label="Contatos" name="contact" defaultValue={op.company.contact}/></div>
        <button className="primary">Salvar configurações</button>
      </form>
    </details>
  </div>;
}
