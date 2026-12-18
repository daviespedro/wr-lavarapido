import { MessageCircle, Pencil, Plus } from 'lucide-react';
import { normalizeText } from '../lib/customer-search';
import './Suppliers.css';
import { SupplierPurchase } from '../components/operations/SupplierPurchase';
import { useState } from 'react';
import { DocumentActions, Field, download, fieldText, useOperation } from '../components/operations/Shared';
import { commitDatabase, useDatabase } from '../lib/store';
import { addTransaction } from '../lib/business';
import { currency, digits, localDate, phoneLabel } from '../lib/format';
import { operations, validateSupplier, type Supplier } from '../lib/operations';
import { whatsappUrl } from '../lib/whatsapp';

const fields = {
  name: 'Nome do fornecedor', legalName: 'Razão social', document: 'CPF ou CNPJ', stateRegistration: 'Inscrição estadual',
  contact: 'Responsável comercial', phone: 'Telefone', whatsapp: 'WhatsApp', email: 'E-mail', website: 'Site',
  zip: 'CEP', street: 'Rua', number: 'Número', complement: 'Complemento', district: 'Bairro', city: 'Cidade', state: 'UF',
  products: 'Produtos ou materiais', payments: 'Formas de pagamento aceitas', delivery: 'Prazo médio de entrega', terms: 'Condições comerciais', notes: 'Observações',
} as const;

export function Suppliers() {
  const { db } = useDatabase();
  const op = operations(db);
  const { save, run, notice } = useOperation();
  const [editing, setEditing] = useState<string | undefined>(() => location.search === '?novo' ? 'new' : undefined);
  const [opened, setOpened] = useState(() => location.hash.slice(1));
  const [query, setQuery] = useState('');
  const [active, setActive] = useState('');
  const [ascending, setAscending] = useState(true);
  const [page, setPage] = useState(1);
  const previous = op.suppliers.find(row => row.id === editing);
  const detail = op.suppliers.find(row => row.id === opened);
  const term = normalizeText(query);
  const phoneTerm = /^[+\d\s().-]+$/.test(term) ? digits(term) : '';
  const purchaseMatches = new Set(term ? op.purchases.filter(row => normalizeText(row.description).includes(term)).map(row => row.supplierId) : []);
  const rows = op.suppliers.filter(row => (!active || row.active === (active === 'yes')) && (
    !term || [row.name, row.legalName, row.contact, row.products].some(value => normalizeText(value ?? '').includes(term))
    || (!!phoneTerm && [row.phone, row.whatsapp].some(value => digits(value ?? '').includes(phoneTerm)))
    || purchaseMatches.has(row.id)
  )).sort((a, b) => (ascending ? 1 : -1) * a.name.localeCompare(b.name, 'pt-BR'));
  const pages = Math.max(1, Math.ceil(rows.length / 12));
  const currentPage = Math.min(page, pages);
  const purchases = op.purchases.filter(row => row.supplierId === detail?.id).reverse().sort((a, b) => b.date.localeCompare(a.date));
  function pay(id: string, paidDate: string) {
    run(() => commitDatabase(current => {
      const data = operations(current);
      const purchase = data.purchases.find(row => row.id === id);
      const supplier = data.suppliers.find(s => s.id === purchase?.supplierId);
      if (!supplier || !purchase || purchase.paidAt) throw new Error('Compra já baixada ou indisponível.');
      const next = addTransaction(current, { id: 'purchase-' + id, type: 'saida', amount: purchase.amount, date: paidDate,
        createdAt: new Date().toISOString(), description: supplier.name + ' · ' + purchase.description });
      return { ...next, operations: { ...data, purchases: data.purchases.map(row => row.id === id ? { ...row, paidAt: paidDate } : row) } };
    }));
  }
  function openDetails(id: string) {
    setOpened(id);
    window.scrollTo(0, 0);
  }
  function closeView() {
    setEditing(undefined);
    setOpened('');
    if (location.search || location.hash) history.replaceState(null, '', location.pathname);
    window.scrollTo(0, 0);
  }
  function edit(id: string) {
    setEditing(id);
    window.scrollTo(0, 0);
  }
  function supplierActions(row: Supplier) {
    const phone = row.whatsapp || row.phone;
    return <div className="supplier-actions">
      {phone && <a className="secondary" href={whatsappUrl(phone)} target="_blank" rel="noopener noreferrer"><MessageCircle size={17}/> WhatsApp</a>}
      <button className="secondary" onClick={() => edit(row.id)}><Pencil size={17}/> Editar</button>
      {detail?.id !== row.id && <button className="secondary" onClick={() => openDetails(row.id)}>Ver detalhes</button>}
    </div>;
  }
  const additional = ['document', 'legalName', 'email', 'street', 'number', 'complement', 'district', 'city', 'state', 'zip', 'payments', 'terms', 'delivery', 'website'] as const;
  return <div className="supplier-page field-stack">
    <header className="page-heading"><h1>{editing ? previous ? 'Editar fornecedor' : 'Novo fornecedor' : detail ? detail.name : 'Fornecedores'}</h1></header>
    {notice && <p role="alert" className="notice error">{notice}</p>}
    {editing && <form key={editing} className="panel marketing-panel field-stack supplier-form" onInvalid={event => {
      const section = (event.target as HTMLElement).closest('details');
      if (section) section.open = true;
    }} onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const values = Object.fromEntries(additional.map(key => [key, fieldText(data, key)])) as Pick<Supplier, typeof additional[number]>;
      const contactNumber = digits(fieldText(data, 'contactNumber'));
      const document = digits(values.document);
      const now = new Date().toISOString();
      const id = previous?.id ?? crypto.randomUUID();
      save(current => {
        const existing = current.suppliers.find(row => row.id === id);
        if (previous && !existing) throw new Error('Este fornecedor foi removido.');
        const row: Supplier = {
          category: '', stateRegistration: '', ...existing, ...values, id, created: existing?.created ?? now, updated: now,
          active: existing?.active ?? true, kind: document ? document.length === 11 ? 'Física' : 'Jurídica' : existing?.kind ?? '',
          name: fieldText(data, 'name'), document, zip: digits(values.zip), state: values.state.toUpperCase(),
          phone: existing?.whatsapp ? existing.phone : contactNumber, whatsapp: existing?.whatsapp ? contactNumber : '',
          contact: fieldText(data, 'contact'), products: fieldText(data, 'products'), notes: fieldText(data, 'notes'),
        };
        validateSupplier(row);
        if (document && current.suppliers.some(s => s.id !== id && s.document === document)) throw new Error('CPF ou CNPJ já cadastrado.');
        return { ...current, suppliers: [...current.suppliers.filter(s => s.id !== id), row] };
      }, () => { setEditing(undefined); setOpened(''); if (location.search || location.hash) history.replaceState(null, '', location.pathname); });
    }}>
      <Field label="Nome do fornecedor" name="name" defaultValue={previous?.name} required autoFocus/>
      <Field label="Telefone / WhatsApp" name="contactNumber" type="tel" defaultValue={phoneLabel(previous?.whatsapp || previous?.phone || '')}/>
      <Field label="Nome do responsável" name="contact" defaultValue={previous?.contact}/>
      <label>Produtos que fornece<textarea name="products" rows={2} defaultValue={previous?.products}/></label>
      <label>Observações<textarea name="notes" rows={2} defaultValue={previous?.notes}/></label>
      <details><summary>Informações adicionais</summary><div className="filter-grid mt-3">
        {additional.map(key => <Field key={key} label={fields[key]} name={key} defaultValue={previous?.[key]}
          type={key === 'email' ? 'email' : key === 'website' ? 'url' : 'text'}/>)}
      </div></details>
      <div className="supplier-actions"><button className="primary">Salvar fornecedor</button>
        <button type="button" className="secondary" onClick={() => detail ? setEditing(undefined) : closeView()}>Cancelar</button></div>
    </form>}
    {detail && !editing && <section className="panel marketing-panel field-stack" id={detail.id}>

      <div className="filter-grid">{Object.entries(fields).map(([key, label]) => detail[key as keyof typeof fields] && <p className="break-words" key={key}><strong>{label}</strong><br/>{detail[key as keyof typeof fields]}</p>)}</div>
      <p>Cadastro em {new Date(detail.created).toLocaleDateString('pt-BR')} · {detail.active ? 'Ativo' : 'Inativo'}</p>
      {supplierActions(detail)}
      <details><summary>Mais ações</summary><div className="supplier-actions mt-2">
        <button className="secondary" onClick={() => {
          if (!confirm(detail.active ? 'Inativar este fornecedor?' : 'Ativar este fornecedor?')) return;
          save(data => ({ ...data, suppliers: data.suppliers.map(row => row.id === detail.id ? { ...row, active: !detail.active, updated: new Date().toISOString() } : row) }));
        }}>{detail.active ? 'Inativar' : 'Ativar'}</button>
        {!purchases.length && <button className="secondary danger-outline" onClick={() => { if (confirm('Excluir fornecedor?')) save(data => {
          if (data.purchases.some(row => row.supplierId === detail.id)) throw new Error('Fornecedor já tem compras vinculadas.');
          return { ...data, suppliers: data.suppliers.filter(row => row.id !== detail.id) };
        }, closeView); }}>Excluir fornecedor</button>}
      </div></details>
      <div><button className="secondary" onClick={closeView}>Voltar aos fornecedores</button></div>
      <h3>Compras</h3><p>Total adquirido {currency(purchases.reduce((sum, row) => sum + row.amount, 0))} · Última compra {purchases[0]?.date ?? '—'}</p>
      {detail.active && <SupplierPurchase key={detail.id} supplier={detail} previous={purchases}/>}
      <ul className="record-list">{purchases.map(row => <li key={row.id}>
        <div><strong>{row.description}</strong>{row.quantity && row.unitPrice !== undefined && <p>{row.quantity} {row.unit} × {currency(row.unitPrice)}</p>}<p>{currency(row.amount)} · Vencimento {row.due} · {row.paidAt ? 'Pago em ' + row.paidAt : 'Pendente'}</p></div>
        {row.deliveryDate && <div><p>Entrega {row.receivedAt ? 'recebida em ' + row.receivedAt : 'prevista em ' + row.deliveryDate}</p>
          {!row.receivedAt && <button className="secondary" onClick={() => save(data => ({ ...data, purchases: data.purchases.map(purchase => purchase.id === row.id ? { ...purchase, receivedAt: localDate() } : purchase) }))}>Confirmar recebimento</button>}
        </div>}
        {!row.paidAt && <form className="flex flex-wrap gap-2" onSubmit={e => {
          e.preventDefault(); pay(row.id, fieldText(new FormData(e.currentTarget), 'date'));
        }}><Field label="Data do pagamento" name="date" type="date" defaultValue={localDate()} required/><button className="secondary">Baixar no Caixa</button></form>}
      </li>)}</ul>
    </section>}
    {!editing && !detail && <>
      <div><button className="primary" onClick={() => edit('new')}><Plus size={20}/> Novo fornecedor</button></div>
      <Field label="Buscar fornecedor" placeholder="Nome, telefone, responsável ou produto" type="search" value={query}
        onChange={e => { setQuery(e.target.value); setPage(1); }}/>
      <details><summary>Mais opções</summary><div className="field-stack mt-3">
        <div className="filter-grid">
          <label>Status<select value={active} onChange={e => { setActive(e.target.value); setPage(1); }}><option value="">Todos</option><option value="yes">Ativos</option><option value="no">Inativos</option></select></label>
          <label>Ordenar<select value={ascending ? 'az' : 'za'} onChange={e => { setAscending(e.target.value === 'az'); setPage(1); }}><option value="az">Nome A–Z</option><option value="za">Nome Z–A</option></select></label>
        </div>
        {!!rows.length && <>
          <div><button className="secondary" onClick={() => {
            const cell = (value: string) => '"' + (/^[=+\-@\t\r\n]/.test(value.trimStart()) ? "'" : '') + value.replace(/"/g, '""') + '"';
            const csv = [['Nome', 'Responsável', 'Telefone', 'WhatsApp', 'Produtos', 'Status'], ...rows.map(s => [s.name, s.contact, s.phone, s.whatsapp, s.products, s.active ? 'Ativo' : 'Inativo'])].map(row => row.map(cell).join(';')).join('\r\n');
            download(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }), 'fornecedores.csv');
          }}>Baixar CSV</button></div>
          <DocumentActions title="Lista de fornecedores" filename="fornecedores" lines={[op.company.name, ...rows.map(row => [row.name, row.contact, row.phone, row.whatsapp, row.products, row.active ? 'Ativo' : 'Inativo'].filter(Boolean).join(' · '))]}/>
        </>}
      </div></details>
      <div className="catalog-grid">{rows.slice((currentPage - 1) * 12, currentPage * 12).map(row => <article className="panel marketing-panel field-stack supplier-card" key={row.id}>
        <h2>{row.name}</h2>
        {!row.active && <p className="muted">Inativo</p>}
        {row.contact && <p>{row.contact}</p>}
        {(row.phone || row.whatsapp) && <p>{phoneLabel(row.phone || row.whatsapp)}</p>}
        {row.products && <p className="whitespace-pre-wrap">{row.products}</p>}
        {supplierActions(row)}
      </article>)}</div>
      {!rows.length && <p className="muted">Nenhum fornecedor encontrado.</p>}
      {pages > 1 && <div className="supplier-actions items-center"><button className="secondary" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Anterior</button><span>{currentPage} de {pages}</span><button className="secondary" disabled={currentPage >= pages} onClick={() => setPage(currentPage + 1)}>Próxima</button></div>}
    </>}
  </div>;
}
