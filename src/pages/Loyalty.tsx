import { useState } from 'react';
import { PageHeading } from '../components/Layout';
import { DocumentActions, DocumentPreview, Field, fieldText, useOperation } from '../components/operations/Shared';
import { useDatabase } from '../lib/store';
import { expandTemplate, loyaltyCard, operations, validateProgram, type Program } from '../lib/operations';
import { currency, parseMoney } from '../lib/format';

export function Loyalty() {
  const { db, catalog } = useDatabase();
  const op = operations(db);
  const { save, notice } = useOperation();
  const [memberId, setMemberId] = useState(() => location.hash.slice(1));
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const [reward, setReward] = useState<Program['reward']>(op.program.reward);
  const members = op.members.flatMap(member => {
    const client = db.clients.find(row => row.phone === member.phone);
    return client ? [{ member, client, card: loyaltyCard(db, member) }] : [];
  });
  const detail = members.find(row => row.member.id === memberId);
  const ready = members.filter(row => row.card.ready).length;
  const close = members.filter(row => row.card.balance === op.program.goal - 1).length;
  const visible = members.filter(row => (row.client.name + ' ' + row.client.phone).toLowerCase().includes(query.toLowerCase())
    && (!filter || (filter === 'ready' ? row.card.ready : row.card.balance === op.program.goal - 1)));
  return <div className="field-stack">
    <PageHeading section="CLIENTES" title="Fidelidade">Programa de recompensas e cartões digitais</PageHeading>
    {notice && <p className="notice error" role="alert">{notice}</p>}
    <details className="panel marketing-panel"><summary>Configurar programa</summary>
      <form className="field-stack mt-4" onSubmit={event => {
        event.preventDefault(); const form = event.currentTarget; const f = new FormData(form);
        const program: Program = { name: fieldText(f, 'name'), enabled: f.has('enabled'), goal: Number(f.get('goal')),
          serviceIds: f.getAll('service').map(String), reward, rewardService: fieldText(f, 'rewardService'),
          value: parseMoney(fieldText(f, 'value') || '0'), days: Number(f.get('days')), rules: fieldText(f, 'rules'), repeat: f.has('repeat') };
        save(data => { validateProgram(program, catalog); return { ...data, program }; }, () => form.closest('details')?.removeAttribute('open'));
      }}>
        <div className="filter-grid">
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
        <button className="primary">Salvar programa</button>
      </form>
    </details>
    <section className="panel marketing-panel field-stack">
      <p>{members.length} participantes · {ready} recompensas disponíveis · {close} clientes a um crédito da meta</p>
      <p>{members.reduce((sum, row) => sum + row.card.credit.reduce((credits, movement) => credits + movement.amount, 0), 0)} créditos de serviços · {members.reduce((sum, row) => sum + row.card.used.length, 0)} resgates ativos</p>
      <form className="filter-grid" onSubmit={event => {
        event.preventDefault(); const phone = fieldText(new FormData(event.currentTarget), 'client'); const id = crypto.randomUUID();
        save((data, current) => {
          if (!current.clients.some(client => client.phone === phone) || data.members.some(row => row.phone === phone)) throw new Error('Selecione um cliente ainda não inscrito.');
          return { ...data, members: [...data.members, { id, phone, joined: new Date().toISOString() }] };
        }, () => setMemberId(id));
      }}><label>Cliente para adesão<select name="client" required><option value="">Selecionar cliente</option>{db.clients.filter(c => !op.members.some(m => m.phone === c.phone)).map(c => <option value={c.phone} key={c.phone}>{c.name} · {c.phone}</option>)}</select></label><button className="primary">Inscrever cliente</button></form>
    </section>
    {detail && <section className="panel marketing-panel field-stack" id={detail.member.id}>
      <LoyaltyDocument key={detail.member.id} phone={detail.client.phone}/>
      <p>Identificador {detail.member.id} · Adesão {new Date(detail.member.joined).toLocaleDateString('pt-BR')}</p>
      <p>{detail.card.ready ? 'Recompensa disponível. Aplique pelo atendimento no pátio.' : 'Créditos restantes ' + Math.max(0, op.program.goal - detail.card.balance)}</p>
      <details><summary>Histórico de movimentações</summary>
        <ul className="record-list">
          {detail.card.credit.map(row => <li key={row.id}>+{row.amount} · {row.service} · {new Date(row.at).toLocaleString('pt-BR')}</li>)}
          {detail.card.adjustments.map(row => <li key={row.id}>{row.amount > 0 ? '+' : ''}{row.amount} · {row.reason} · {row.responsible} · {new Date(row.at).toLocaleString('pt-BR')}</li>)}
          {op.redemptions.filter(row => row.memberId === detail.member.id).map(row => <li key={row.id}>Resgate {row.service} · {currency(row.discount)} · {row.responsible} · {new Date(row.at).toLocaleString('pt-BR')}{!detail.card.used.some(r => r.id === row.id) && ' · Estornado'}</li>)}
        </ul>
      </details>
      <details><summary>Ajustar créditos</summary><form className="field-stack mt-3" onSubmit={event => {
        event.preventDefault(); const form = event.currentTarget; const f = new FormData(form);
        const amount = Number(f.get('amount')); const reason = fieldText(f, 'reason'); const responsible = fieldText(f, 'responsible');
        save((data, current) => {
          if (!Number.isSafeInteger(amount) || !amount || !reason || !responsible
            || (amount < 0 && loyaltyCard(current, detail.member).balance + amount < 0)) throw new Error('Confira o saldo, a quantidade, o responsável e a justificativa.');
          return { ...data, adjustments: [...data.adjustments, { id: crypto.randomUUID(), memberId: detail.member.id, at: new Date().toISOString(), amount, reason, responsible }] };
        }, () => form.reset());
      }}>
        <Field label="Créditos a adicionar ou retirar (use sinal negativo)" name="amount" type="number" required/>
        <Field label="Responsável" name="responsible" required/><Field label="Justificativa" name="reason" required/>
        <button className="primary">Registrar ajuste</button>
      </form></details>
      <button className="secondary" onClick={() => setMemberId('')}>Fechar cartão</button>
    </section>}
    <div className="filter-grid"><Field label="Buscar participante" type="search" value={query} onChange={e => setQuery(e.target.value)}/>
      <label>Filtrar<select value={filter} onChange={e => setFilter(e.target.value)}><option value="">Todos</option><option value="ready">Recompensa disponível</option><option value="close">Próximo da meta</option></select></label></div>
    <div className="catalog-grid">{visible.map(({ client, card, member }) => <article className="panel marketing-panel field-stack" key={member.id}>
      <h2>{client.name}</h2><p>{card.balance} de {op.program.goal} créditos{card.ready ? ' · Recompensa disponível' : ''}</p>
      <button className="secondary" onClick={() => { setMemberId(member.id); window.scrollTo(0, 0); }}>Ver cartão</button>
    </article>)}</div>
    {!visible.length && <p className="muted">Nenhum participante encontrado.</p>}
  </div>;
}

export function LoyaltyDocument({ phone }: { phone: string }) {
  const { db, catalog } = useDatabase();
  const op = operations(db);
  const client = db.clients.find(row => row.phone === phone);
  const member = op.members.find(row => row.phone === phone);
  if (!client || !member) return null;
  const card = loyaltyCard(db, member);
  const { program, company } = op;
  const remaining = Math.max(0, program.goal - card.balance);
  const benefit = program.reward === 'free' ? (catalog.find(row => row.id === program.rewardService)?.name ?? 'Serviço') + ' gratuito'
    : program.reward === 'fixed' ? 'Desconto de ' + currency(program.value) : 'Desconto de ' + program.value / 100 + '%';
  const lines = [company.name, [company.address, company.contact].filter(Boolean).join(' · '), client.name,
    card.balance + ' de ' + program.goal + ' créditos', card.ready ? 'Recompensa disponível' : remaining + ' créditos para a meta',
    benefit, program.rules, program.days ? 'Créditos válidos por ' + program.days + ' dias' : ''];
  const message = expandTemplate(op.templates[card.ready ? 'reward' : 'loyalty'], { nome_cliente: client.name,
    creditos: String(card.balance), meta: String(program.goal), restantes: String(remaining) });
  return <><DocumentPreview title={program.name} lines={lines}/>
    <progress className="w-full" value={Math.max(0, Math.min(card.balance, program.goal))} max={program.goal} aria-label="Progresso da fidelidade"/>
    <p className="break-words" aria-hidden="true">{Array.from({ length: Math.min(24, program.goal) }, (_, i) => i < card.balance ? '● ' : '○ ').join('')}</p>
    <DocumentActions title={program.name} lines={lines} filename="cartao-fidelidade-wr" image phone={phone} message={message}/>
  </>;
}
