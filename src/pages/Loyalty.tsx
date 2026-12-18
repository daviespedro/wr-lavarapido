import { CarFront, Check, Gift, Minus, Plus } from 'lucide-react';
import { PrintLogo } from '../components/PrintLogo';
import { matchesCustomer } from '../lib/customer-search';
import { clientsByPlate } from '../lib/business';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PageHeading } from '../components/Layout';
import { DocumentActions, Field, fieldText, useOperation } from '../components/operations/Shared';
import { useDatabase } from '../lib/store';
import { expandTemplate, loyaltyCard, operations, localOperator, validateProgram, type Program } from '../lib/operations';
import { currency, parseMoney, phoneLabel } from '../lib/format';

export function Loyalty() {
  const { db, catalog } = useDatabase();
  const op = operations(db);
  const { save, notice } = useOperation();
  const [memberId, setMemberId] = useState(() => location.hash.slice(1));
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const [adjusting, setAdjusting] = useState<'add' | 'remove' | 'bulk' | null>(null);
  const adjustmentDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (adjusting) adjustmentDialog.current?.showModal();
  }, [adjusting]);
  const [reward, setReward] = useState<Program['reward']>(op.program.reward);
  const members = op.members.flatMap(member => {
    const client = db.clients.find(row => row.phone === member.phone);
    return client && !member.archived ? [{ member, client, card: loyaltyCard(db, member) }] : [];
  });
  const detail = members.find(row => row.member.id === memberId);
  const ready = members.filter(row => row.card.ready).length;
  const isClose = (card: ReturnType<typeof loyaltyCard>) => !card.ready && card.balance > 0 && card.goal - card.balance <= 2;
  const close = members.filter(row => isClose(row.card)).length;
  const redeemed = members.reduce((sum, row) => sum + row.card.used.length, 0);
  const vehicles = new Map<string, typeof db.clients>();
  for (const vehicle of clientsByPlate(db).values()) {
    const rows = vehicles.get(vehicle.phone) ?? [];
    rows.push(vehicle);
    vehicles.set(vehicle.phone, rows);
  }
  const visible = members.filter(({ client, card }) => matchesCustomer(query, client, vehicles.get(client.phone) ?? [])
    && (!filter || (filter === 'ready' ? card.ready : filter === 'close' ? isClose(card)
      : filter === 'redeemed' ? card.used.length > 0 : !card.ready)));
  return <div className="field-stack">
    <PageHeading section="CLIENTES" title="Fidelidade">Programa de recompensas e cartões digitais</PageHeading>
    {notice && <p className="notice error" role="alert">{notice}</p>}
    <details className="panel marketing-panel"><summary>Configurar programa</summary>
      <form className="field-stack mt-4" onSubmit={event => {
        event.preventDefault(); const form = event.currentTarget; const f = new FormData(form);
        const program: Program = { name: fieldText(f, 'name'), enabled: f.has('enabled'), goal: Number(f.get('goal')),
          serviceIds: f.getAll('service').map(String), reward, rewardService: fieldText(f, 'rewardService'),
          points: Number(f.get('points')), notify: f.has('notify'), value: parseMoney(fieldText(f, 'value') || '0'), days: Number(f.get('days')), rules: fieldText(f, 'rules'), repeat: f.has('repeat') };
        save(data => { validateProgram(program, catalog); return { ...data, program }; }, () => form.closest('details')?.removeAttribute('open'));
      }}>
        <div className="filter-grid">
          <Field label="Créditos por lavagem" name="points" type="number" min="1" max="100" defaultValue={op.program.points ?? 1} required/>
          <Field label="Nome do programa" name="name" defaultValue={op.program.name} required/>
          <Field label="Créditos da meta" name="goal" type="number" min="1" defaultValue={op.program.goal} required/>
          <Field label="Validade em dias (0 sem vencimento)" name="days" type="number" min="0" max="3650" defaultValue={op.program.days}/>
          <label>Recompensa<select value={reward} onChange={e => setReward(e.target.value as Program['reward'])}><option value="free">Serviço gratuito</option><option value="fixed">Desconto em reais</option><option value="percent">Desconto percentual</option></select></label>
          {reward === 'free' ? <label>Serviço gratuito<select name="rewardService" defaultValue={op.program.rewardService}><option value="">Escolher serviço</option>{catalog.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label> : <Field label={reward === 'percent' ? 'Desconto (%)' : 'Desconto (R$)'} name="value" inputMode="decimal" defaultValue={op.program.value / 100}/>}
        </div>
        <fieldset><legend>Serviços que concedem crédito</legend><div className="choice-grid">{catalog.map(s => <label key={s.id} className="choice"><input type="checkbox" name="service" value={s.id} defaultChecked={op.program.serviceIds.includes(s.id)}/>{s.name}</label>)}</div></fieldset>
        <label>Regras<textarea name="rules" defaultValue={op.program.rules}/></label>
        <label className="choice"><input name="enabled" type="checkbox" defaultChecked={op.program.enabled}/> Programa ativo</label>
        <label className="choice"><input name="repeat" type="checkbox" defaultChecked={op.program.repeat}/> Permitir novo ciclo após resgate</label>
        <label className="choice"><input name="notify" type="checkbox" defaultChecked={op.program.notify !== false}/> Notificar ao completar a meta</label>
        <button className="primary">Salvar programa</button>
      </form>
    </details>
    <div className="loyalty-metrics">
      {([[members.length, 'Clientes', ''], [ready, 'Recompensas disponíveis', 'ready'], [close, 'Próximos da meta', 'close'], [redeemed, 'Resgates', 'redeemed']] as const).map(([count, label, key]) =>
        <button type="button" key={key} className="panel loyalty-metric" aria-pressed={filter === key} onClick={() => setFilter(key)}><strong>{count}</strong>{label}</button>)}
    </div>
    {detail && <section className="panel marketing-panel field-stack" id={detail.member.id}>
      <LoyaltyDocument key={detail.member.id} phone={detail.client.phone} actions={
        <div className="loyalty-stamp-actions" role="group" aria-label="Ajustes de selos">
          <button className="primary" type="button" onClick={() => setAdjusting('add')}><Plus size={18}/> Adicionar 1 selo</button>
          <button className="secondary" type="button" disabled={detail.card.balance < 1} onClick={() => setAdjusting('remove')}><Minus size={18}/> Remover 1 selo</button>
        </div>
      }/>
      <details><summary>Histórico de movimentações</summary>
        <ul className="record-list">
          {detail.card.credit.map(row => <li key={row.id}>+{row.amount} · {row.service} · {new Date(row.at).toLocaleString('pt-BR')}</li>)}
          {detail.card.adjustments.map(row => <li key={row.id}>{row.amount > 0 ? '+' : ''}{row.amount} · {row.reason} · {row.responsible} · {new Date(row.at).toLocaleString('pt-BR')}</li>)}
          {op.redemptions.filter(row => row.memberId === detail.member.id).map(row => <li key={row.id}>Resgate {row.service} · {currency(row.discount)} · {row.responsible} · {new Date(row.at).toLocaleString('pt-BR')}{!detail.card.used.some(r => r.id === row.id) && ' · Estornado'}</li>)}
        </ul>
      </details>
      <details><summary>Ações administrativas</summary><button className="secondary mt-2" onClick={() => setAdjusting('bulk')}>Ajustar créditos</button></details>
      {adjusting && <dialog ref={adjustmentDialog} className="vehicle-dialog panel" onCancel={() => setAdjusting(null)} aria-labelledby="loyalty-adjust-title">
        <h2 id="loyalty-adjust-title">{adjusting === 'add' ? 'Adicionar 1 selo' : adjusting === 'remove' ? 'Remover 1 selo' : 'Ajustar créditos'} · {detail.client.name}</h2>
        <form className="field-stack mt-3" onSubmit={event => {
          event.preventDefault();
          const f = new FormData(event.currentTarget);
          const amount = adjusting === 'add' ? 1 : adjusting === 'remove' ? -1
            : Number(f.get('quantity')) * (f.get('direction') === 'remove' ? -1 : 1);
          const reason = fieldText(f, 'reason');
          save((data, current) => {
            const active = data.members.find(row => row.id === detail.member.id && !row.archived);
            if (!active || !Number.isSafeInteger(amount) || !amount || !reason
              || (amount < 0 && loyaltyCard(current, active).balance + amount < 0)) throw new Error('Confira a quantidade, o saldo e a justificativa.');
            return { ...data, adjustments: [...data.adjustments, { id: crypto.randomUUID(), memberId: active.id, at: new Date().toISOString(), amount, reason, responsible: localOperator }] };
          }, () => setAdjusting(null));
        }}>
          {adjusting === 'bulk' && <>
          <label>Ação<select name="direction"><option value="add">Adicionar créditos</option><option value="remove">Remover créditos</option></select></label>
          <Field label="Quantidade" name="quantity" type="number" min="1" max="10000" required/>
          </>}
          <Field label="Justificativa" name="reason" required/>
          {notice && <p role="alert">{notice}</p>}
          <button className="primary">Confirmar ajuste</button>
          <button className="secondary" type="button" onClick={() => setAdjusting(null)}>Cancelar</button>
        </form>
      </dialog>}
      <button className="secondary" onClick={() => setMemberId('')}>Fechar cartão</button>
    </section>}
    <div className="filter-grid"><Field label="Buscar por nome, telefone ou placa" type="search" value={query} onChange={e => setQuery(e.target.value)}/>
      <label>Filtrar<select value={filter} onChange={e => setFilter(e.target.value)}><option value="">Todos</option><option value="progress">Em andamento</option><option value="redeemed">Com resgates</option><option value="ready">Recompensa disponível</option><option value="close">Próximo da meta</option></select></label></div>
    <div className="catalog-grid">{visible.map(({ client, card, member }) => <article className="panel marketing-panel field-stack" key={member.id}>
      <h2>{client.name}</h2><p>{phoneLabel(client.phone)}</p>
      <strong>{Math.max(0, Math.min(card.balance, card.goal))}/{card.goal} lavagens</strong>
      <progress className="w-full" max={card.goal} value={Math.max(0, Math.min(card.balance, card.goal))} aria-label="Progresso do cartão"/>
      <p>{card.ready ? 'Recompensa disponível' : 'Faltam ' + Math.max(0, card.goal - card.balance) + ' para a meta'}</p>
      <button className="secondary" onClick={() => { setMemberId(member.id); window.scrollTo(0, 0); }}>Ver detalhes</button>
    </article>)}</div>
    {!visible.length && <p className="muted">Nenhum participante encontrado.</p>}
  </div>;
}

export function LoyaltyDocument({ phone, actions }: { phone: string; actions?: ReactNode }) {
  const { db, catalog } = useDatabase();
  const op = operations(db);
  const client = db.clients.find(row => row.phone === phone);
  const member = op.members.find(row => !row.archived && row.phone === phone);
  if (!client || !member) return null;
  const card = loyaltyCard(db, member);
  const { program, company } = op;
  const reward = member.reward ?? program;
  const filled = Math.max(0, Math.min(card.balance, card.goal));
  const remaining = Math.max(0, card.goal - card.balance);
  const benefit = reward.reward === 'free' ? (catalog.find(row => row.id === reward.rewardService)?.name ?? 'Lavagem') + ' grátis'
    : reward.reward === 'fixed' ? 'Desconto de ' + currency(reward.value) : 'Desconto de ' + reward.value / 100 + '%';
  const status = card.ready ? 'Recompensa disponível' : remaining === 0 ? 'Meta concluída' : 'Faltam ' + remaining + ' para a meta';
  const lines = [company.name, [company.address, company.contact].filter(Boolean).join(' · '), client.name,
    filled + ' de ' + card.goal + ' lavagens', status, benefit, program.rules];
  const message = expandTemplate(op.templates[card.ready ? 'reward' : 'loyalty'], { nome_cliente: client.name,
    creditos: String(filled), meta: String(card.goal), restantes: String(remaining) });
  return <><div className="loyalty-stamp-layout"><div className={`loyalty-stamp-card ${card.ready ? 'is-ready' : ''}`}>
    <PrintLogo/><h2>Cartão fidelidade</h2><p className="loyalty-name">{client.name}</p>
    <strong>{filled}/{card.goal} lavagens</strong>
    <div className="loyalty-stamps" aria-hidden="true">{Array.from({ length: card.goal }, (_, i) =>
      <span className={i < filled ? 'is-filled' : ''} key={i}>{i < filled ? <Check/> : <CarFront/>}</span>)}</div>
    <p className="loyalty-stamp-status">{card.ready && <Gift size={20}/>} {status} · {benefit}</p>
  </div>{actions}</div>
    <DocumentActions title="Cartão fidelidade" lines={lines} filename="cartao-fidelidade-wr" image compact phone={phone} message={message}/>
  </>;
}
