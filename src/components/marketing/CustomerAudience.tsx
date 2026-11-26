import { useState } from 'react';
import { currency, phoneLabel } from '../../lib/format';
import { saoPauloDay, daysBetween, type CustomerRank, type LoyaltySettings } from '../../lib/marketing';
import { updateMarketing, useDatabase } from '../../lib/store';

export interface AudienceFilter { period: string; start: string; end: string; segment: string; serviceId: string; authorized: boolean; sort: string }
export const emptyAudienceFilter: AudienceFilter = { period: 'all', start: '', end: '', segment: 'all', serviceId: '', authorized: false, sort: 'visits' };
export function filterAudience(ranks: CustomerRank[], filter: AudienceFilter, settings: LoyaltySettings, consent: Record<string, { allowed: boolean }>) {
  const today = saoPauloDay();
  const rows = ranks.filter(row => {
    if (filter.authorized && !consent[row.client.phone]?.allowed) return false;
    if (filter.serviceId && !row.serviceIds.includes(filter.serviceId)) return false;
    switch (filter.segment) {
      case 'frequent': return row.visits >= settings.frequentVisits;
      case 'vip': return row.visits >= settings.vipVisits && row.spent >= settings.vipSpent;
      case 'spent': return row.spent >= settings.vipSpent;
      case 'new': return !!row.first && daysBetween(row.first, today) >= 0 && daysBetween(row.first, today) <= 30;
      case '15': case '30': case '60': case '90': return row.absent !== null && row.absent >= Number(filter.segment);
      default: return true;
    }
  });
  const metric = (row: CustomerRank) => {
    switch (filter.sort) {
      case 'spent': return row.spent;
      case 'services': return row.services;
      case 'average': return row.average;
      case 'last': return row.last ? Date.parse(row.last) : -Infinity;
      case 'absent': return row.absent ?? -1;
      default: return row.visits;
    }
  };
  return rows.sort((a, b) => metric(b) - metric(a) || a.client.name.localeCompare(b.client.name));
}

export function CustomerAudience({ rows, filter, onFilter, selected, onSelect, onCompose }: {
  rows: CustomerRank[]; filter: AudienceFilter; onFilter: (filter: AudienceFilter) => void;
  selected: string[]; onSelect: (phones: string[]) => void; onCompose: () => void;
}) {
  const { catalog, marketing } = useDatabase();
  const eligible = rows.filter(row => marketing.consent[row.client.phone]?.allowed);
  const all = eligible.length > 0 && eligible.every(row => selected.includes(row.client.phone));
  return <>
    <div className="panel marketing-panel field-stack">
      <div className="filter-grid">
        <label>Período<select value={filter.period} onChange={event => onFilter({ ...filter, period: event.target.value })}>
          <option value="all">Todo o histórico</option>{[7, 30, 60, 90].map(days => <option key={days} value={days}>Últimos {days} dias</option>)}<option value="custom">Personalizado</option>
        </select></label>
        {filter.period === 'custom' && <><label>De<input type="date" value={filter.start} onChange={event => onFilter({ ...filter, start: event.target.value })}/></label>
          <label>Até<input type="date" value={filter.end} onChange={event => onFilter({ ...filter, end: event.target.value })}/></label></>}
        <label>Segmento<select value={filter.segment} onChange={event => onFilter({ ...filter, segment: event.target.value })}>
          <option value="all">Todos / Seleção personalizada</option><option value="frequent">Clientes frequentes</option><option value="vip">Clientes VIP</option>
          <option value="spent">Clientes que mais gastam</option><option value="new">Novos nos últimos 30 dias</option>
          {[15, 30, 60, 90].map(days => <option key={days} value={days}>Sem retornar há {days} dias</option>)}
        </select></label>
        <label>Serviço contratado<select value={filter.serviceId} onChange={event => onFilter({ ...filter, serviceId: event.target.value })}>
          <option value="">Todos os serviços</option>{catalog.map(service => <option key={service.id} value={service.id}>{service.name}</option>)}
        </select></label>
        <label>Ordenar por<select value={filter.sort} onChange={event => onFilter({ ...filter, sort: event.target.value })}>
          <option value="visits">Mais visitas</option><option value="spent">Maior valor gasto</option><option value="services">Mais serviços</option>
          <option value="average">Maior ticket médio</option><option value="last">Atendimento mais recente</option><option value="absent">Maior tempo sem retornar</option>
        </select></label>
      </div>
      <label className="choice"><input type="checkbox" checked={filter.authorized} onChange={event => onFilter({ ...filter, authorized: event.target.checked })}/>Somente clientes autorizados</label>
      <p className="muted">Frequência e gastos consideram apenas serviços finalizados. Último atendimento e inatividade usam todo o histórico. A seleção para campanhas exige autorização.</p>
      <div className="flex flex-wrap gap-3 items-center"><label className="choice"><input type="checkbox" checked={all} onChange={event => onSelect(event.target.checked
        ? [...new Set([...selected, ...eligible.map(row => row.client.phone)])]
        : selected.filter(phone => !eligible.some(row => row.client.phone === phone)))}/>Selecionar todos os autorizados do resultado</label>
        <strong>{selected.length} selecionados</strong><button className="primary" disabled={!selected.length} onClick={onCompose}>Preparar divulgação</button>
        <button className="secondary" disabled={!selected.length} onClick={() => onSelect([])}>Limpar seleção</button>
      </div>
    </div>
    <div className="panel table-scroll mt-4"><table>
      <caption className="sr-only">Ranking e seleção de clientes</caption>
      <thead><tr><th>Selecionar</th><th>Cliente / Telefone</th><th>Veículos</th><th>Visitas</th><th>Serviços</th><th>Total gasto</th><th>Ticket médio</th><th>Mais contratado</th><th>Último atendimento</th><th>Dias sem retornar</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.client.phone}>
        <td><input type="checkbox" aria-label={`Selecionar ${row.client.name}`} disabled={!marketing.consent[row.client.phone]?.allowed}
          checked={selected.includes(row.client.phone)} onChange={event => onSelect(event.target.checked ? [...selected, row.client.phone] : selected.filter(phone => phone !== row.client.phone))}/></td>
        <th scope="row">{row.client.name}<br/>{phoneLabel(row.client.phone)}<br/><small>{marketing.consent[row.client.phone]?.allowed ? 'Autorizado' : 'Sem autorização'}</small></th>
        <td>{row.vehicles.map(vehicle => `${vehicle.model} (${vehicle.plate || 'Sem placa'})`).join(', ') || '—'}</td>
        <td className="numeric">{row.visits}</td><td className="numeric">{row.services}</td><td className="numeric">{currency(row.spent)}</td>
        <td className="numeric">{currency(row.average)}</td><td>{row.favorite}</td><td>{row.last ? row.last.split('-').reverse().join('/') : 'Nunca atendido'}</td><td>{row.absent ?? '—'}</td>
      </tr>)}</tbody>
    </table>{!rows.length && <p className="empty-ledger">Nenhum cliente neste filtro.</p>}</div>
  </>;
}

export function LoyaltyCriteria() {
  const [notice, setNotice] = useState('');
  const { marketing } = useDatabase();
  return <form className="panel marketing-panel field-stack mb-4" onSubmit={event => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    try {
      updateMarketing(data => ({ ...data, settings: {
        frequentVisits: Number(fields.get('frequent')), vipVisits: Number(fields.get('vipVisits')),
        vipSpent: Math.round(Number(fields.get('vipSpent')) * 100), inactiveDays: Number(fields.get('inactive')),
      } }));
      setNotice('Critérios salvos.');
    } catch (error) { setNotice((error as Error).message); }
  }}>
    <h2>Critérios de fidelização</h2>
    <div className="filter-grid">
      <label>Frequente · mínimo de visitas<input type="number" name="frequent" min="1" step="1" defaultValue={marketing.settings.frequentVisits} required/></label>
      <label>VIP · mínimo de visitas<input type="number" name="vipVisits" min="1" step="1" defaultValue={marketing.settings.vipVisits} required/></label>
      <label>VIP / Maior gasto · mínimo em R$<input type="number" name="vipSpent" min="0.01" step="0.01" defaultValue={marketing.settings.vipSpent / 100} required/></label>
      <label>Inativo · dias sem retornar<input type="number" name="inactive" min="1" step="1" defaultValue={marketing.settings.inactiveDays} required/></label>
    </div>
    <p className="muted">VIP exige os dois mínimos. Clientes sem atendimento concluído aparecem com frequência e gastos zerados.</p>
    <button className="primary">Salvar critérios</button><p role="status">{notice}</p>
  </form>;
}
