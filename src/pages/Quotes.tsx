import { useState } from 'react';
import { PageHeading } from '../components/Layout';
import { DocumentActions, DocumentPreview, Field, fieldText, useOperation } from '../components/operations/Shared';
import { commitDatabase, useDatabase } from '../lib/store';
import { clientsByPlate, registerClient } from '../lib/business';
import { currency, digits, localDate, normalizePlate, numberLabel, parseMoney } from '../lib/format';
import { expandTemplate, operations, quoteOrder, quoteStatuses, quoteStatus, quoteTotal, transitionQuote, validateQuote, type Quote, type QuoteItem, type QuoteStatus } from '../lib/operations';

const blankItem: QuoteItem = { name: '', description: '', quantity: 1, price: 0, discount: 0 };
const textFields = {
  name: 'Nome ou razão social', phone: 'Telefone / WhatsApp', document: 'CPF ou CNPJ', email: 'E-mail', address: 'Endereço',
  brand: 'Marca', model: 'Modelo', plate: 'Placa', color: 'Cor', year: 'Ano',
  issued: 'Emissão', until: 'Validade', execution: 'Previsão de execução', responsible: 'Responsável',
  payment: 'Forma de pagamento', terms: 'Condições de pagamento', notes: 'Observações',
} as const;
type TextKey = keyof typeof textFields;
function emptyQuote(): Quote {
  const blank = Object.fromEntries(Object.keys(textFields).map(key => [key, ''])) as Record<TextKey, string>;
  return { ...blank, issued: localDate(), until: localDate(), id: crypto.randomUUID(), number: 0,
    items: [{ ...blankItem }], history: [], status: 'Rascunho', discount: 0, percent: false, surcharge: 0 };
}

export function Quotes() {
  const { db, catalog, error } = useDatabase();
  const op = operations(db);
  const { run, save, notice } = useOperation();
  const [draft, setDraft] = useState<Quote | undefined>(() => location.search === '?novo' ? emptyQuote() : undefined);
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
  const vehicles = draft ? [...clientsByPlate(db).values()].filter(row => row.phone === digits(draft.phone)) : [];
  let amounts: ReturnType<typeof quoteTotal> | undefined;
  try { if (draft) amounts = quoteTotal(draft); } catch { /* Incomplete form. */ }
  function change(field: TextKey, value: string) {
    setDraft(current => current && ({ ...current, [field]: value }));
  }
  function item(index: number, fields: Partial<QuoteItem>) {
    setDraft(current => current && ({ ...current, items: current.items.map((row, i) => i === index ? { ...row, ...fields } : row) }));
  }
  function saveDraft(form: HTMLFormElement) {
    if (!draft) return;
    const fields = new FormData(form);
    run(() => {
      const next = { ...draft, name: draft.name.trim(), phone: digits(draft.phone), plate: normalizePlate(draft.plate) };
      validateQuote(next);
      if (next.plate && !/^[A-Z]{3}\d[A-Z\d]\d{2}$/.test(next.plate)) throw new Error('Informe uma placa válida.');
      commitDatabase(current => {
        const data = operations(current);
        const previous = data.quotes.find(row => row.id === next.id);
        if (previous && ['Convertido em ordem de serviço', 'Cancelado'].includes(previous.status)) throw new Error('Orçamento encerrado.');
        const at = new Date().toISOString();
        const needsReview = previous && ['Aprovado', 'Recusado', 'Enviado'].includes(previous.status);
        const currentQuote = needsReview ? transitionQuote(previous, 'Pendente', at) : previous;
        const quote = { ...next, number: previous?.number ?? data.sequence + 1, status: currentQuote?.status ?? next.status,
          history: currentQuote?.history ?? [{ status: next.status, at }] };
        let merged = current;
        if (fields.has('register')) {
          if (!next.model.trim()) throw new Error('Informe o modelo para vincular o veículo.');
          const known = [...clientsByPlate(current).values()].find(row => next.plate ? row.plate === next.plate
            : row.phone === next.phone && !row.plate && row.model.toLowerCase() === next.model.trim().toLowerCase());
          if (known && known.phone !== next.phone) throw new Error('Placa vinculada a outro cliente.');
          if (!known) merged = registerClient(current, { name: next.name, phone: next.phone, model: next.model, plate: next.plate }, true);
        }
        if (fields.has('register-client') && !merged.clients.some(row => row.phone === next.phone)) {
          merged = { ...merged, clients: [...merged.clients, { name: next.name, phone: next.phone, model: '', plate: '', visits: 0 }] };
        }
        return { ...merged, operations: { ...data, sequence: Math.max(data.sequence, quote.number), quotes: [...data.quotes.filter(row => row.id !== quote.id), quote] } };
      });
      setOpened(next.id); setDraft(undefined);
    });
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
      const converted = { ...transitionQuote(quote, 'Convertido em ordem de serviço', at), orderId: vehicle.id };
      return { ...current, clients: [...current.clients.filter(row => row.phone !== client.phone), client], vehicles: [...current.vehicles, vehicle],
        operations: { ...data, quotes: data.quotes.map(row => row.id === id ? converted : row) } };
    }));
  }
  return <div className="field-stack">
    <PageHeading section="COMERCIAL" title="Orçamentos">Propostas e ordens de serviço</PageHeading>
    {notice && <p className="notice error" role="alert">{notice}</p>}
    <div className="flex flex-wrap gap-2"><button className="primary" disabled={!!error} onClick={() => { setOpened(''); setDraft(emptyQuote()); }}>Novo orçamento</button></div>
    {draft && <form className="panel marketing-panel field-stack" onSubmit={event => { event.preventDefault(); saveDraft(event.currentTarget); }}>
      <h2>{draft.number ? 'Editar orçamento nº ' + draft.number : 'Novo orçamento'}</h2>
      <div className="filter-grid"><label>Cliente cadastrado<select value={db.clients.some(c => c.phone === digits(draft.phone)) ? digits(draft.phone) : ''} onChange={event => {
        const client = db.clients.find(row => row.phone === event.target.value);
        if (client) setDraft({ ...draft, name: client.name, phone: client.phone, model: '', plate: '', brand: '', color: '', year: '', document: '', email: '', address: '' });
      }}><option value="">Preencher manualmente</option>{db.clients.map(row => <option key={row.phone} value={row.phone}>{row.name} · {row.phone}</option>)}</select></label>
      <label>Veículo vinculado<select value="" onChange={event => {
        const row = vehicles[Number(event.target.value)];
        if (event.target.value !== '' && row) setDraft({ ...draft, model: row.model, plate: row.plate });
      }}><option value="">Escolher veículo ou deixar sem vínculo</option>{vehicles.map((row, i) => <option key={i} value={i}>{row.model} · {row.plate || 'Sem placa'}</option>)}</select></label></div>
      <div className="filter-grid">{Object.entries(textFields).map(([key, label]) => {
        const field = key as TextKey;
        return ['notes', 'terms'].includes(key) ? <label key={key}>{label}<textarea value={draft[field]} onChange={event => change(field, event.target.value)}/></label>
          : <Field key={key} label={label} required={['name', 'phone', 'issued', 'until'].includes(key)}
            type={['issued', 'until', 'execution'].includes(key) ? 'date' : key === 'email' ? 'email' : key === 'phone' ? 'tel' : 'text'}
            value={draft[field]} onChange={event => change(field, field === 'plate' ? event.target.value.toUpperCase() : event.target.value)}/>;
      })}</div>
      <label className="choice"><input type="checkbox" name="register-client"/> Cadastrar cliente</label>
      <label className="choice"><input type="checkbox" name="register"/> Cadastrar ou vincular o veículo preenchido ao cliente</label>
      {draft.items.map((row, index) => <fieldset key={index} className="panel marketing-panel field-stack">
        <legend>Serviço {index + 1}</legend>
        <label>Catálogo<select value={row.serviceId ?? ''} onChange={event => {
          const svc = catalog.find(entry => entry.id === event.target.value);
          item(index, svc ? { serviceId: svc.id, name: svc.name, price: svc.suggestedAmount ?? 0, description: svc.description ?? '' } : { serviceId: undefined });
        }}><option value="">Serviço personalizado</option>{catalog.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <Field label="Nome do serviço" required value={row.name} onChange={event => item(index, { name: event.target.value })}/>
        <label>Descrição<textarea value={row.description} onChange={event => item(index, { description: event.target.value })}/></label>
        <div className="filter-grid">
          <Field label="Quantidade" type="number" required min="1" value={row.quantity || ''} onChange={event => item(index, { quantity: Number(event.target.value) })}/>
          <Field label="Valor unitário (R$)" type="number" required min="0" step="0.01" value={Number.isFinite(row.price) ? row.price / 100 : ''} onChange={event => item(index, { price: parseMoney(event.target.value) })}/>
          <Field label="Desconto do item (R$)" type="number" min="0" step="0.01" value={row.discount / 100} onChange={event => item(index, { discount: parseMoney(event.target.value || '0') })}/>
        </div>
        <p>Subtotal {currency(row.quantity * row.price - row.discount)}</p>
        <div className="flex flex-wrap gap-2"><button className="secondary" type="button" onClick={() => setDraft({ ...draft, items: [...draft.items, { ...row }] })}>Duplicar item</button>
        <button className="secondary" type="button" disabled={draft.items.length === 1} onClick={() => setDraft({ ...draft, items: draft.items.filter((_, i) => i !== index) })}>Remover item</button></div>
      </fieldset>)}
      <button className="secondary" type="button" onClick={() => setDraft({ ...draft, items: [...draft.items, { ...blankItem }] })}>Adicionar serviço</button>
      <div className="filter-grid">
        <label>Tipo de desconto geral<select value={draft.percent ? 'percent' : 'money'} onChange={event => setDraft({ ...draft, percent: event.target.value === 'percent', discount: 0 })}><option value="money">Reais</option><option value="percent">Porcentagem</option></select></label>
        <Field label="Desconto geral" type="number" min="0" step="0.01" value={draft.discount / 100} onChange={event => setDraft({ ...draft, discount: parseMoney(event.target.value || '0') })}/>
        <Field label="Acréscimos (R$)" type="number" min="0" step="0.01" value={draft.surcharge / 100} onChange={event => setDraft({ ...draft, surcharge: parseMoney(event.target.value || '0') })}/>
      </div>
      {amounts && <p>Subtotal {currency(amounts.gross)} · Descontos {currency(amounts.itemDiscount + amounts.discount)} · <strong>Total {currency(amounts.total)}</strong></p>}
      <div className="flex flex-wrap gap-2"><button className="primary">Salvar orçamento</button><button type="button" className="secondary" onClick={() => setDraft(undefined)}>Cancelar edição</button></div>
    </form>}
    {detail && !draft && <section className="panel marketing-panel field-stack" id={detail.id}>
      <QuoteDocument quote={detail}/>
      <label>Status<select disabled={['Convertido em ordem de serviço', 'Cancelado'].includes(detail.status)} value={quoteStatus(detail)} onChange={event => setStatusOf(detail.id, event.target.value as QuoteStatus)}>
        {quoteStatuses.filter(s => s !== 'Convertido em ordem de serviço' || detail.orderId).map(s => <option key={s}>{s}</option>)}
      </select></label>
      <div className="flex flex-wrap gap-2">
        {!['Cancelado', 'Convertido em ordem de serviço'].includes(detail.status) && <button className="secondary" onClick={() => setDraft(detail)}>Editar</button>}
        <button className="secondary" onClick={() => setDraft({ ...detail, id: crypto.randomUUID(), number: 0, status: 'Rascunho', history: [], orderId: undefined, issued: localDate(), until: localDate() })}>Duplicar orçamento</button>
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

function QuoteDocument({ quote }: { quote: Quote }) {
  const { company, templates } = operations(useDatabase().db);
  const values = quoteTotal(quote);
  const title = 'Orçamento de Serviços';
  const lines = [company.name, [company.document && 'CNPJ ' + company.document, company.address, company.contact].filter(Boolean).join(' · '),
    'Nº ' + quote.number + ' · Emissão ' + quote.issued + ' · Validade ' + quote.until,
    [quote.name, quote.document, quote.phone, quote.email, quote.address].filter(Boolean).join(' · '),
    [quote.brand, quote.model, quote.plate, quote.color, quote.year].filter(Boolean).join(' · '),
    'SERVIÇOS',
    'Subtotal ' + currency(values.gross) + ' · Descontos ' + currency(values.itemDiscount + values.discount) + ' · Acréscimos ' + currency(quote.surcharge),
    'TOTAL ' + currency(values.total), 'Pagamento ' + [quote.payment, quote.terms].filter(Boolean).join(' · '),
    quote.execution && 'Execução prevista ' + quote.execution, quote.responsible && 'Responsável ' + quote.responsible, quote.notes,
    '', '________________________________________', 'Assinatura ou aceite do cliente'];
  const message = expandTemplate(templates.quote, { nome_cliente: quote.name, numero_orcamento: String(quote.number),
    valor_total: currency(values.total), data_validade: quote.until });
  const table = { after: 5, headers: ['Serviço', 'Qtd.', 'Unitário', 'Desconto', 'Subtotal'], widths: [72, 14, 30, 30, 32],
    rows: quote.items.map(row => [[row.name, row.description].filter(Boolean).join('\n'), String(row.quantity), currency(row.price),
      currency(row.discount), currency(row.quantity * row.price - row.discount)]) };
  return <><DocumentPreview title={title} lines={lines.slice(0, 6)}/>
    <div className="field-stack">{quote.items.map((row, i) => <div key={i} className="panel marketing-panel">
      <strong>{row.name}</strong><p className="whitespace-pre-wrap break-words">{row.description}</p>
      <p>{row.quantity} × {currency(row.price)} · Desconto {currency(row.discount)} · Subtotal {currency(row.quantity * row.price - row.discount)}</p>
    </div>)}</div>
    {lines.slice(6).filter(Boolean).map((line, i) => <p className="whitespace-pre-wrap break-words" key={i}>{line}</p>)}
    <DocumentActions table={table} key={quote.id} title={title} lines={lines} filename={'orcamento-' + quote.number} phone={quote.phone} message={message}/></>;
}
