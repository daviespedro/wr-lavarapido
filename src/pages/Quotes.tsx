import { CustomerPicker, useCustomerVehicles } from '../components/operations/CustomerPicker';
import { SearchPicker } from '../components/operations/SearchPicker';
import { QuickQuoteRecord } from '../components/operations/QuickQuoteRecord';
import type { Client } from '../lib/types';
import { useState } from 'react';
import { PageHeading } from '../components/Layout';
import { DocumentActions, DocumentPreview, Field, fieldText, useOperation } from '../components/operations/Shared';
import { commitDatabase, useDatabase } from '../lib/store';
import { clientsByPlate, clientVehicleKey } from '../lib/business';
import { currency, digits, localDate, normalizePlate, numberLabel, parseMoney, phoneLabel } from '../lib/format';
import { expandTemplate, operations, localOperator, quoteOrder, quoteStatuses, quoteStatus, quoteTotal, transitionQuote, validateQuote, type Quote, type QuoteItem, type QuoteStatus } from '../lib/operations';

const blankItem: QuoteItem = { name: '', description: '', quantity: 1, price: NaN, discount: 0 };
const textFields = {
  name: 'Nome ou razão social', phone: 'Telefone / WhatsApp', document: 'CPF ou CNPJ', email: 'E-mail', address: 'Endereço',
  brand: 'Marca', model: 'Modelo', plate: 'Placa', color: 'Cor', year: 'Ano',
  until: 'Validade', execution: 'Previsão de execução', terms: 'Condições comerciais', notes: 'Observações',
} as const;
const payments = ['PIX', 'Dinheiro', 'Cartão de débito', 'Cartão de crédito', 'Transferência', 'A combinar', 'Outros'];
const vehicleFields = ['brand', 'model', 'plate', 'color', 'year'] as const;
const customerFields = ['name', 'phone', 'document', 'email', 'address'] as const;
type TextKey = keyof typeof textFields;

function vehicleValues(vehicle?: Client) {
  return { model: vehicle?.model ?? '', plate: vehicle?.plate ?? '', brand: vehicle?.brand ?? '', color: vehicle?.color ?? '', year: vehicle?.year ?? '' };
}
function validity(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return localDate(date);
}
function emptyQuote(days: number): Quote {
  return {
    name: '', phone: '', document: '', address: '', email: '', ...vehicleValues(),
    issued: localDate(), until: validity(days), responsible: localOperator, execution: '', terms: '', notes: '', payment: 'A combinar',
    id: crypto.randomUUID(), number: 0, items: [], history: [], status: 'Rascunho', discount: 0, percent: false, surcharge: 0,
  };
}

export function Quotes() {
  const { db, catalog, error } = useDatabase();
  const op = operations(db);
  const defaultDays = op.quoteValidityDays ?? 7;
  const { run, save, notice } = useOperation();
  const [draft, setDraft] = useState<Quote | undefined>(() => location.search === '?novo' ? emptyQuote(defaultDays) : undefined);
  const [opened, setOpened] = useState(() => location.hash.slice(1));
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [sort, setSort] = useState('recent');
  const detail = op.quotes.find(row => row.id === opened);
  const term = query.trim().toLocaleLowerCase('pt-BR');
  const rows = op.quotes.filter(q => (!start || q.issued >= start) && (!end || q.issued <= end)
    && (!status || quoteStatus(q) === status) && (!term || [q.name, q.phone, q.plate, String(q.number)].some(value => value.toLowerCase().includes(term))
      || (/^[+\d ().-]+$/.test(term) && !!digits(term) && q.phone.includes(digits(term))))).sort((a, b) => sort === 'total' ? quoteTotal(b).total - quoteTotal(a).total
        : sort === 'older' ? a.number - b.number : b.number - a.number);
  const approved = rows.filter(row => ['Aprovado', 'Convertido em ordem de serviço'].includes(row.status));
  const converted = approved.filter(row => row.orderId).length;
  const vehicleIndex = useCustomerVehicles(db);
  const [selectedPhone, setSelectedPhone] = useState('');
  const [pickedVehicle, setPickedVehicle] = useState('');
  const [quick, setQuick] = useState<'customer' | 'vehicle' | 'update' | 'update-vehicle'>();
  const [adding, setAdding] = useState(false);
  const [savingError, setSavingError] = useState('');
  const [shareId, setShareId] = useState('');
  const linkedPhone = selectedPhone || (draft?.number ? draft.phone : '');
  const registered = db.clients.find(row => row.phone === linkedPhone);
  const vehicles = vehicleIndex.get(linkedPhone) ?? [];
  function selectCustomer(client: Client, cars: Client[]) {
    setSelectedPhone(client.phone);
    const car = cars.length === 1 ? cars[0] : undefined;
    setPickedVehicle(car ? clientVehicleKey(car) : '');
    setDraft(current => current && ({ ...current, ...vehicleValues(car), name: client.name, phone: client.phone,
      document: client.document ?? '', email: client.email ?? '', address: client.address ?? '' }));
  }
  function editQuote(quote: Quote) {
    setSelectedPhone(quote.phone);
    const match = vehicleIndex.get(quote.phone)?.find(row => row.plate ? row.plate === quote.plate : !quote.plate && row.model === quote.model);
    setPickedVehicle(match ? clientVehicleKey(match) : '');
    setAdding(false); setSavingError(''); setDraft(quote);
  }
  let amounts: ReturnType<typeof quoteTotal> | undefined;
  try { if (draft) amounts = quoteTotal(draft); } catch { /* Incomplete form. */ }
  function change(field: TextKey, value: string) {
    setDraft(current => current && ({ ...current, [field]: value }));
  }
  function item(index: number, fields: Partial<QuoteItem>) {
    setDraft(current => current && ({ ...current, items: current.items.map((row, i) => i === index ? { ...row, ...fields } : row) }));
  }
  function saveDraft(action: string) {
    if (!draft) return;
    setSavingError('');
    try {
      const next = { ...draft, name: draft.name.trim(), phone: digits(draft.phone), plate: normalizePlate(draft.plate) };
      validateQuote(next);
      if (next.plate && !/^[A-Z]{3}\d[A-Z\d]\d{2}$/.test(next.plate)) throw new Error('Informe uma placa válida.');
      let saved: Quote | undefined;
      commitDatabase(current => {
        const data = operations(current);
        const previous = data.quotes.find(row => row.id === next.id);
        if (previous && ['Convertido em ordem de serviço', 'Cancelado'].includes(previous.status)) throw new Error('Orçamento encerrado.');
        const at = new Date().toISOString();
        const needsReview = previous && ['Aprovado', 'Recusado', 'Enviado'].includes(previous.status);
        const currentQuote = needsReview ? transitionQuote(previous, 'Pendente', at) : previous;
        const quote = { ...next, number: previous?.number ?? data.sequence + 1, status: currentQuote?.status ?? next.status,
          history: currentQuote?.history ?? [{ status: next.status, at }] };
        saved = quote;
        return { ...current, operations: { ...data, sequence: Math.max(data.sequence, quote.number), quotes: [...data.quotes.filter(row => row.id !== quote.id), quote] } };
      });
      setOpened(next.id); setDraft(undefined); window.scrollTo(0, 0);
      setShareId(action === 'share' ? next.id : '');
      if (action === 'pdf' && saved) {
        const tab = window.open('', '_blank');
        if (!tab) throw new Error('Orçamento salvo. Permita a abertura de janelas para visualizar o PDF.');
        tab.opener = null;
        const { title, lines, table } = quoteDocumentData(saved, op.company);
        void import('../lib/documents').then(async ({ buildDocument }) => {
          tab.location.href = URL.createObjectURL((await buildDocument(title, lines, table)).blob);
        }).catch(() => { tab.close(); setSavingError('Orçamento salvo. Não foi possível abrir o PDF.'); });
      }
    } catch (cause) { setSavingError((cause as Error).message); }
  }
  function setStatusOf(id: string, next: QuoteStatus) {
    if (next === 'Cancelado' && !confirm('Cancelar este orçamento?')) return;
    save(data => ({ ...data, quotes: data.quotes.map(row => row.id === id ? transitionQuote(row, next, new Date().toISOString()) : row) }));
  }
  function convert(id: string) {
    run(() => commitDatabase(current => {
      const data = operations(current);
      const quote = data.quotes.find(row => row.id === id);
      if (!quote) throw new Error('Orçamento não encontrado.');
      if (quote.plate && current.vehicles.some(row => normalizePlate(row.client.plate) === quote.plate)) throw new Error('Veículo já está no pátio.');
      const owner = quote.plate ? clientsByPlate(current).get(quote.plate) : undefined;
      if (owner && owner.phone !== quote.phone) throw new Error('Placa vinculada a outro cliente.');
      const at = new Date().toISOString();
      const { client, vehicle } = quoteOrder(current, quote, at);
      const existing = current.clients.find(row => row.phone === client.phone);
      const record = existing ? { ...existing, visits: client.visits } : client;
      const converted = { ...transitionQuote(quote, 'Convertido em ordem de serviço', at), orderId: vehicle.id };
      return { ...current, clients: [...current.clients.filter(row => row.phone !== client.phone), record], vehicles: [...current.vehicles, vehicle],
        operations: { ...data, quotes: data.quotes.map(row => row.id === id ? converted : row) } };
    }));
  }
  return <div className="field-stack">
    <PageHeading section="COMERCIAL" title="Orçamentos">Propostas e ordens de serviço</PageHeading>
    {notice && <p className="notice error" role="alert">{notice}</p>}
    <div className="flex flex-wrap items-start gap-2">
      <button className="primary" disabled={!!error} onClick={() => { setOpened(''); editQuote(emptyQuote(defaultDays)); }}>Novo orçamento</button>
      <details className="panel marketing-panel"><summary>Configurar validade</summary>
        <form className="field-stack mt-2" onSubmit={event => {
          event.preventDefault(); const form = event.currentTarget; const days = Number(fieldText(new FormData(form), 'days'));
          save(data => ({ ...data, quoteValidityDays: days }), () => form.closest('details')?.removeAttribute('open'));
        }}><Field label="Validade padrão em dias" name="days" type="number" min="1" max="365" required defaultValue={defaultDays}/><button className="secondary">Salvar validade</button></form>
      </details>
    </div>
    {draft && <form className="quote-flow" onSubmit={event => { event.preventDefault(); saveDraft((event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') ?? 'save'); }}>
      <div className="field-stack">
        <section className="panel marketing-panel field-stack">
          <h2>Cliente e veículo</h2>
          <CustomerPicker clients={db.clients} vehicles={vehicleIndex} onSelect={selectCustomer}/>
          <div className="quote-customer">
            <div><strong>{draft.name || 'Nenhum cliente selecionado'}</strong>{draft.phone && <p>{phoneLabel(draft.phone)}</p>}
              {draft.model && <p>{draft.model}{draft.plate ? ' · ' + draft.plate : ''}</p>}</div>
            <button className="secondary" type="button" onClick={() => setQuick('customer')}>Novo cliente</button>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            {!!vehicles.length && <label>Veículo<select value={pickedVehicle} onChange={event => {
              const key = event.target.value; setPickedVehicle(key);
              setDraft({ ...draft, ...vehicleValues(vehicles.find(row => clientVehicleKey(row) === key)) });
            }}><option value="">Sem veículo vinculado</option>{vehicles.map(row => <option key={clientVehicleKey(row)} value={clientVehicleKey(row)}>{row.model} · {row.plate || 'Sem placa'}</option>)}</select></label>}
            {registered && <button type="button" className="secondary" onClick={() => setQuick('vehicle')}>Cadastrar veículo</button>}
            {registered && pickedVehicle && <button type="button" className="secondary" onClick={() => setQuick('update-vehicle')}>Atualizar cadastro do veículo</button>}
            {draft.model && <button type="button" className="secondary" onClick={() => { setPickedVehicle(''); setDraft({ ...draft, ...vehicleValues() }); }}>Remover veículo do orçamento</button>}
          </div>
          <details><summary>Dados nesta proposta</summary><div className="filter-grid mt-3">
            {[...customerFields.slice(0, 2), ...vehicleFields].map(key => {
              const field = key as TextKey;
              return <Field key={field} label={textFields[field]} type={field === 'phone' ? 'tel' : 'text'} value={draft[field]} onChange={e => change(field, e.target.value)}/>;
            })}
          </div></details>
        </section>
        <section className="panel marketing-panel field-stack">
          <h2>Serviços</h2>
          <button className="primary" type="button" onClick={() => setAdding(!adding)} aria-expanded={adding}>+ Adicionar serviço</button>
          {adding && <div className="field-stack">
            <SearchPicker label="Buscar serviço" placeholder="Nome, categoria ou descrição" browse rows={catalog}
              keyOf={row => row.id} title={row => row.name} description={row => [row.category, row.suggestedAmount ? currency(row.suggestedAmount) : 'Preço a informar', row.description].filter(Boolean).join(' · ')}
              onSelect={row => setDraft(current => current && ({ ...current, items: [...current.items, { ...blankItem, serviceId: row.id,
                name: row.name, description: row.description ?? '', category: row.category, estimatedMinutes: row.estimatedMinutes, price: row.suggestedAmount ?? NaN }] }))}/>
            <button className="secondary" type="button" onClick={() => setDraft({ ...draft, items: [...draft.items, { ...blankItem }] })}>Serviço personalizado</button>
          </div>}
          {!draft.items.length && <p className="muted">Adicione os serviços que vão entrar no orçamento.</p>}
          {draft.items.map((row, index) => <fieldset className="quote-item field-stack" key={index}>
            <legend>{row.name || 'Serviço personalizado'}</legend>
            <div className="quote-item-main">
              <Field label="Quantidade" type="number" required min="1" value={row.quantity || ''} onChange={event => item(index, { quantity: Number(event.target.value) })}/>
              <Field label="Valor unitário (R$)" type="number" required min="0" step="0.01" value={Number.isFinite(row.price) ? row.price / 100 : ''} onChange={event => item(index, { price: parseMoney(event.target.value) })}/>
              <p>Subtotal<br/><strong>{Number.isFinite(row.price) ? currency(row.quantity * row.price - row.discount) : 'A informar'}</strong></p>
            </div>
            {(row.category || row.estimatedMinutes) && <p className="muted">{[row.category, row.estimatedMinutes && row.estimatedMinutes + ' min'].filter(Boolean).join(' · ')}</p>}
            {row.description && <p className="quote-item-description muted">{row.description}</p>}
            {!row.serviceId && <Field label="Nome do serviço" required value={row.name} onChange={event => item(index, { name: event.target.value })}/>}
            <details><summary>Editar descrição ou desconto</summary><div className="field-stack mt-3">
              <label>Descrição<textarea rows={2} value={row.description} onChange={event => item(index, { description: event.target.value })}/></label>
              <Field label="Desconto do item (R$)" type="number" min="0" step="0.01" value={row.discount / 100} onChange={event => item(index, { discount: parseMoney(event.target.value || '0') })}/>
              <button className="secondary" type="button" onClick={() => setDraft({ ...draft, items: [...draft.items, { ...row }] })}>Duplicar item</button>
            </div></details>
            <button className="secondary" type="button" onClick={() => setDraft({ ...draft, items: draft.items.filter((_, i) => i !== index) })}>Remover item</button>
          </fieldset>)}
        </section>
        <section className="panel marketing-panel field-stack">
          <h2>Pagamento e validade</h2>
          <div className="filter-grid">
            <label>Forma de pagamento<select value={draft.payment} onChange={e => setDraft({ ...draft, payment: e.target.value })}>
              {([...new Set([...payments, draft.payment])]).map(value => <option value={value} key={value}>{value || 'A combinar'}</option>)}
            </select></label>
            <Field label="Validade" type="date" min={draft.issued} required value={draft.until} onChange={e => change('until', e.target.value)}/>
            <label>Desconto geral<select value={draft.percent ? 'percent' : 'money'} onChange={e => setDraft({ ...draft, percent: e.target.value === 'percent', discount: 0 })}><option value="money">Reais</option><option value="percent">Porcentagem</option></select></label>
            <Field label={draft.percent ? 'Desconto (%)' : 'Desconto (R$)'} type="number" min="0" step="0.01" value={draft.discount / 100} onChange={e => setDraft({ ...draft, discount: parseMoney(e.target.value || '0') })}/>
          </div>
          <label>Observações<textarea rows={2} value={draft.notes} onChange={e => change('notes', e.target.value)}/></label>
          <details><summary>Informações adicionais</summary><div className="filter-grid mt-3">
            {(['document', 'address', 'email', 'execution', 'terms'] as const).map(field => <Field key={field} label={textFields[field]}
              type={field === 'execution' ? 'date' : field === 'email' ? 'email' : 'text'} value={draft[field]} onChange={e => change(field, e.target.value)}/>)}
            <Field label="Acréscimos (R$)" type="number" min="0" step="0.01" value={draft.surcharge / 100} onChange={e => setDraft({ ...draft, surcharge: parseMoney(e.target.value || '0') })}/>
          </div>
            {registered && <button className="secondary mt-3" type="button" onClick={() => setQuick('update')}>Atualizar cadastro do cliente</button>}
          </details>
        </section>
      </div>
      <aside className="panel marketing-panel field-stack quote-summary" aria-label="Resumo financeiro">
        <h2>Resumo financeiro</h2><p>{draft.items.length} {draft.items.length === 1 ? 'serviço' : 'serviços'}</p>
        {amounts ? <><p>Subtotal {currency(amounts.gross)}</p><p>Descontos {currency(amounts.itemDiscount + amounts.discount)}</p>
          {!!draft.surcharge && <p>Acréscimos {currency(draft.surcharge)}</p>}<strong className="quote-total">Total {currency(amounts.total)}</strong></>
          : <p className="muted">Confira os valores dos serviços.</p>}
        {savingError && <p className="notice error" role="alert">{savingError}</p>}
        <button className="primary">Salvar orçamento</button>
        <button className="secondary" value="pdf">Salvar e visualizar PDF</button>
        <button className="secondary" value="share">Salvar e compartilhar</button>
        <button type="button" className="secondary" onClick={() => setDraft(undefined)}>Cancelar edição</button>
      </aside>
    </form>}
    {quick && draft && <QuickQuoteRecord mode={quick} originalVehicle={vehicles.find(row => clientVehicleKey(row) === pickedVehicle)} client={{
      ...draft, phone: quick === 'customer' ? '' : linkedPhone, visits: 0,
      ...(quick === 'customer' ? { name: '', document: '', email: '', address: '' } : {}),
    }} onClose={() => setQuick(undefined)} onSave={row => {
      if (quick === 'vehicle' || quick === 'update-vehicle') {
        setPickedVehicle(clientVehicleKey(row)); setDraft({ ...draft, ...vehicleValues(row) });
      } else if (quick === 'update') {
        setDraft({ ...draft, name: row.name, document: row.document ?? '', email: row.email ?? '', address: row.address ?? '' });
      } else selectCustomer(row, []);
      setQuick(undefined);
    }}/>}
    {detail && !draft && <section className="panel marketing-panel field-stack" id={detail.id}>
      {savingError && <p role="alert" className="notice error">{savingError}</p>}
      <QuoteDocument quote={detail} startSharing={shareId === detail.id}/>
      <label>Status<select disabled={['Convertido em ordem de serviço', 'Cancelado'].includes(detail.status)} value={quoteStatus(detail)} onChange={event => setStatusOf(detail.id, event.target.value as QuoteStatus)}>
        {quoteStatuses.filter(s => s !== 'Convertido em ordem de serviço' || detail.orderId).map(s => <option key={s}>{s}</option>)}
      </select></label>
      <div className="flex flex-wrap gap-2">
        {!['Cancelado', 'Convertido em ordem de serviço'].includes(detail.status) && <button className="secondary" onClick={() => editQuote(detail)}>Editar</button>}
        <button className="secondary" onClick={() => editQuote({ ...detail, id: crypto.randomUUID(), number: 0, status: 'Rascunho', history: [], orderId: undefined, issued: localDate(), until: validity(defaultDays), responsible: localOperator })}>Duplicar orçamento</button>
        {!['Aprovado', 'Cancelado', 'Convertido em ordem de serviço'].includes(detail.status) && <button className="secondary" onClick={() => setStatusOf(detail.id, 'Aprovado')}>Aprovar orçamento</button>}
        {detail.status === 'Aprovado' && <button className="primary" onClick={() => convert(detail.id)}>Converter e enviar ao pátio</button>}
        {detail.orderId && <a href="/#yard-title">Ver pátio</a>}
        {detail.status === 'Rascunho' && <button className="secondary danger-outline" onClick={() => { if (confirm('Excluir este rascunho?')) save(data => ({ ...data, quotes: data.quotes.filter(row => row.id !== detail.id || row.status !== 'Rascunho') }), () => setOpened('')); }}>Excluir rascunho</button>}
        <button className="secondary" onClick={() => setOpened('')}>Fechar detalhe</button>
      </div>
      <details><summary>Histórico de status</summary><ol>{detail.history.map((entry, i) => <li key={i}>{entry.status} · {new Date(entry.at).toLocaleString('pt-BR')}</li>)}</ol></details>
    </section>}
    <div className="filter-grid">
      <Field label="Buscar cliente, telefone, placa ou número" type="search" value={query} onChange={e => setQuery(e.target.value)}/>
      <Field label="Emissão a partir de" type="date" value={start} onChange={e => setStart(e.target.value)}/>
      <Field label="Emissão até" type="date" value={end} onChange={e => setEnd(e.target.value)}/>
      <label>Status<select value={status} onChange={e => setStatus(e.target.value)}><option value="">Todos</option>{quoteStatuses.map(s => <option key={s}>{s}</option>)}</select></label>
      <label>Ordenar<select value={sort} onChange={e => setSort(e.target.value)}><option value="recent">Mais recentes</option><option value="older">Mais antigos</option><option value="total">Maior valor</option></select></label>
    </div>
    <div className="panel marketing-panel"><p>Total {rows.length} · Pendentes {rows.filter(row => ['Pendente', 'Enviado'].includes(quoteStatus(row))).length} · Aprovados {approved.length} · Recusados {rows.filter(row => row.status === 'Recusado').length}</p>
      <p>Orçado {currency(rows.reduce((sum, row) => sum + quoteTotal(row).total, 0))} · Aprovado {currency(approved.reduce((sum, row) => sum + quoteTotal(row).total, 0))} · Convertidos {rows.length ? numberLabel(Math.round(10000 * converted / rows.length)) : '0'}%</p></div>
    <div className="catalog-grid">{rows.map(row => <article className="panel marketing-panel field-stack" key={row.id}>
      <h2>#{row.number} · {row.name}</h2><p>{row.model || 'Sem veículo'} {row.plate}</p>
      <p>{row.issued} · Validade {row.until}</p><strong>{currency(quoteTotal(row).total)} · <span className="client-plate-tag">{quoteStatus(row)}</span></strong>
      <button className="secondary" onClick={() => { setOpened(row.id); setDraft(undefined); window.scrollTo(0, 0); }}>Visualizar orçamento</button>
    </article>)}</div>
    {!rows.length && <p className="muted">Nenhum orçamento para os filtros atuais.</p>}
  </div>;
}

function quoteDocumentData(quote: Quote, company: ReturnType<typeof operations>['company']) {
  const values = quoteTotal(quote);
  const title = 'Orçamento de Serviços';
  const lines = [company.name, [company.document && 'CNPJ ' + company.document, company.address, company.contact].filter(Boolean).join(' · '),
    'Nº ' + quote.number + ' · Emissão ' + quote.issued + ' · Validade ' + quote.until,
    [quote.name, quote.document, quote.phone, quote.email, quote.address].filter(Boolean).join(' · '),
    [quote.brand, quote.model, quote.plate, quote.color, quote.year].filter(Boolean).join(' · '),
    'SERVIÇOS',
    'Subtotal ' + currency(values.gross) + ' · Descontos ' + currency(values.itemDiscount + values.discount) + ' · Acréscimos ' + currency(quote.surcharge),
    'TOTAL ' + currency(values.total), [quote.payment, quote.terms].filter(Boolean).join(' · '),
    quote.execution && 'Execução prevista ' + quote.execution, quote.responsible && 'Responsável ' + quote.responsible, quote.notes,
    '', '________________________________________', 'Assinatura ou aceite do cliente'];
  const table = { after: 5, headers: ['Serviço', 'Qtd.', 'Unitário', 'Desconto', 'Subtotal'], widths: [72, 14, 30, 30, 32],
    rows: quote.items.map(row => [[row.name, row.description].filter(Boolean).join('\n'), String(row.quantity), currency(row.price),
      currency(row.discount), currency(row.quantity * row.price - row.discount)]) };
  return { title, lines, table };
}

function QuoteDocument({ quote, startSharing }: { quote: Quote; startSharing: boolean }) {
  const { company, templates } = operations(useDatabase().db);
  const { title, lines, table } = quoteDocumentData(quote, company);
  const message = expandTemplate(templates.quote, { nome_cliente: quote.name, numero_orcamento: String(quote.number),
    valor_total: currency(quoteTotal(quote).total), data_validade: quote.until });
  return <><DocumentPreview title={title} lines={lines.slice(0, 6)}/>
    <div className="field-stack">{quote.items.map((row, i) => <div key={i} className="panel marketing-panel">
      <strong>{row.name}</strong><p className="whitespace-pre-wrap break-words">{row.description}</p>
      <p>{row.quantity} × {currency(row.price)} · Desconto {currency(row.discount)} · Subtotal {currency(row.quantity * row.price - row.discount)}</p>
    </div>)}</div>
    {lines.slice(6).filter(Boolean).map((line, i) => <p className="whitespace-pre-wrap break-words" key={i}>{line}</p>)}
    <DocumentActions preview startSharing={startSharing} table={table} key={quote.id} title={title} lines={lines} filename={'orcamento-' + quote.number} phone={quote.phone} message={message}/></>;
}
