import { useState } from 'react';
import { PageHeading } from '../components/Layout';
import { DocumentActions, Field, download, fieldText, useOperation } from '../components/operations/Shared';
import { commitDatabase, useDatabase } from '../lib/store';
import { addTransaction } from '../lib/business';
import { currency, digits, localDate, parseMoney, phoneLabel } from '../lib/format';
import { operations, validateSupplier, type Purchase, type Supplier } from '../lib/operations';
import { whatsappUrl } from '../lib/whatsapp';

const fields = {
  name: 'Nome fantasia', legalName: 'Razão social', document: 'CPF ou CNPJ', stateRegistration: 'Inscrição estadual',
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
  const [category, setCategory] = useState('');
  const [active, setActive] = useState('');
  const [ascending, setAscending] = useState(true);
  const [page, setPage] = useState(1);
  const previous = op.suppliers.find(row => row.id === editing);
  const detail = op.suppliers.find(row => row.id === opened);
  const rows = op.suppliers.filter(row => (!category || row.category === category) && (!active || row.active === (active === 'yes'))
    && [row.name, row.legalName, row.contact, row.city, row.phone, row.whatsapp].some(s => s.toLowerCase().includes(query.trim().toLowerCase())))
    .sort((a, b) => (ascending ? 1 : -1) * a.name.localeCompare(b.name, 'pt-BR'));
  const pages = Math.max(1, Math.ceil(rows.length / 12));
  const currentPage = Math.min(page, pages);
  const purchases = op.purchases.filter(row => row.supplierId === detail?.id).sort((a, b) => b.date.localeCompare(a.date));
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
  return <div className="field-stack">
    <PageHeading section="COMPRAS" title="Fornecedores">Cadastro, categorias e compras</PageHeading>
    {notice && <p role="alert" className="notice error">{notice}</p>}
    <button className="primary" onClick={() => setEditing('new')}>Novo fornecedor</button>
    <details className="panel marketing-panel"><summary>Gerenciar categorias</summary>
      <form className="field-stack mt-3" onSubmit={event => {
        event.preventDefault(); const form = event.currentTarget; const name = fieldText(new FormData(form), 'name');
        save(data => {
          if (!name || data.categories.some(row => row.toLowerCase() === name.toLowerCase())) throw new Error('Informe uma categoria inédita.');
          return { ...data, categories: [...data.categories, name] };
        }, () => form.reset());
      }}><Field name="name" label="Nova categoria" required/><button className="secondary">Adicionar categoria</button></form>
      <ul className="record-list">{op.categories.map(name => <li key={name}><span>{name}</span>
        <button className="secondary" onClick={() => {
          const replacement = prompt('Novo nome da categoria', name)?.trim();
          if (replacement && replacement !== name) save(data => {
            if (data.categories.some(row => row.toLowerCase() === replacement.toLowerCase())) throw new Error('Já existe uma categoria com esse nome.');
            return { ...data, categories: data.categories.map(row => row === name ? replacement : row),
              suppliers: data.suppliers.map(row => row.category === name ? { ...row, category: replacement } : row) };
          });
        }}>Renomear</button>
        <button className="secondary" onClick={() => { if (confirm('Excluir categoria?')) save(data => {
          if (data.suppliers.some(row => row.category === name)) throw new Error('Categoria vinculada a fornecedor.');
          return { ...data, categories: data.categories.filter(row => row !== name) };
        }); }}>Excluir</button>
      </li>)}</ul>
    </details>
    {editing && <form key={editing} className="panel marketing-panel field-stack" onSubmit={event => {
      event.preventDefault(); const data = new FormData(event.currentTarget);
      const values = Object.fromEntries(Object.keys(fields).map(key => [key, fieldText(data, key)])) as Pick<Supplier, keyof typeof fields>;
      const now = new Date().toISOString();
      const row: Supplier = { ...values, document: digits(values.document), phone: digits(values.phone), whatsapp: digits(values.whatsapp),
        zip: digits(values.zip), state: values.state.toUpperCase(), id: previous?.id ?? crypto.randomUUID(), created: previous?.created ?? now,
        updated: now, active: data.has('active'), kind: fieldText(data, 'kind'), category: fieldText(data, 'category') };
      save(current => {
        validateSupplier(row);
        if (current.suppliers.some(s => s.id !== row.id && s.document === row.document)) throw new Error('CPF ou CNPJ já cadastrado.');
        return { ...current, categories: [...new Set([...current.categories, row.category])], suppliers: [...current.suppliers.filter(s => s.id !== row.id), row] };
      }, () => { setEditing(undefined); setOpened(row.id); });
    }}>
      <h2>{previous ? 'Editar fornecedor' : 'Novo fornecedor'}</h2>
      <div className="filter-grid">
        <label>Tipo de pessoa<select name="kind" defaultValue={previous?.kind ?? 'Jurídica'}><option>Jurídica</option><option>Física</option></select></label>
        <Field label="Categoria" name="category" list="supplier-categories" defaultValue={previous?.category} required/>
        <datalist id="supplier-categories">{op.categories.map(name => <option key={name} value={name}/>)}</datalist>
        {Object.entries(fields).map(([key, label]) => {
          const value = previous?.[key as keyof typeof fields];
          return <Field key={key} label={label} name={key} defaultValue={['phone', 'whatsapp'].includes(key) && value ? phoneLabel(value) : value}
            required={['name', 'document'].includes(key)} type={key === 'email' ? 'email' : ['phone', 'whatsapp'].includes(key) ? 'tel' : key === 'website' ? 'url' : 'text'}
            inputMode={['document', 'zip'].includes(key) ? 'numeric' : undefined}
            onChange={['document', 'zip', 'phone', 'whatsapp'].includes(key) ? event => {
              const input = event.currentTarget;
              const n = digits(input.value);
              input.value = key === 'zip' ? n.slice(0, 8).replace(/^(\d{5})(\d)/, '$1-$2')
                : key === 'document' ? (n.length <= 11 ? n.replace(/^(\d{3})(\d{3})(\d{3})(\d+)/, '$1.$2.$3-$4') : n.slice(0, 14).replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d+)/, '$1.$2.$3/$4-$5'))
                : phoneLabel(n);
            } : undefined}/>;
        })}
      </div>
      <label className="choice"><input name="active" type="checkbox" defaultChecked={previous?.active ?? true}/> Ativo</label>
      <div className="flex flex-wrap gap-2"><button className="primary">Salvar fornecedor</button><button type="button" className="secondary" onClick={() => setEditing(undefined)}>Cancelar</button></div>
    </form>}
    {detail && <section className="panel marketing-panel field-stack" id={detail.id}>
      <h2>{detail.name}</h2>
      <div className="filter-grid">{Object.entries(fields).map(([key, label]) => detail[key as keyof typeof fields] && <p className="break-words" key={key}><strong>{label}</strong><br/>{detail[key as keyof typeof fields]}</p>)}</div>
      <p>Cadastro em {new Date(detail.created).toLocaleDateString('pt-BR')} · {detail.active ? 'Ativo' : 'Inativo'}</p>
      <div className="flex flex-wrap gap-2">
        <button className="secondary" onClick={() => { setEditing(detail.id); window.scrollTo(0, 0); }}>Editar fornecedor</button>
        <button className="secondary" onClick={() => save(data => ({ ...data, suppliers: data.suppliers.map(row => row.id === detail.id ? { ...row, active: !row.active, updated: new Date().toISOString() } : row) }))}>{detail.active ? 'Inativar' : 'Ativar'}</button>
        {detail.whatsapp && <a className="secondary" href={whatsappUrl(detail.whatsapp)} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
        {!purchases.length && <button className="secondary danger-outline" onClick={() => { if (confirm('Excluir fornecedor?')) save(data => {
          if (data.purchases.some(row => row.supplierId === detail.id)) throw new Error('Fornecedor já tem compras vinculadas.');
          return { ...data, suppliers: data.suppliers.filter(row => row.id !== detail.id) };
        }, () => setOpened('')); }}>Excluir fornecedor</button>}
        <button className="secondary" onClick={() => setOpened('')}>Fechar ficha</button>
      </div>
      <h3>Compras</h3><p>Total adquirido {currency(purchases.reduce((sum, row) => sum + row.amount, 0))} · Última compra {purchases[0]?.date ?? '—'}</p>
      {detail.active && <form className="filter-grid" onSubmit={event => {
        event.preventDefault(); const form = event.currentTarget; const f = new FormData(form);
        const row: Purchase = { id: crypto.randomUUID(), supplierId: detail.id, date: fieldText(f, 'date'), due: fieldText(f, 'due'),
          deliveryDate: fieldText(f, 'deliveryDate'), description: fieldText(f, 'description'), amount: parseMoney(fieldText(f, 'amount')) };
        save(data => ({ ...data, purchases: [...data.purchases, row] }), () => form.reset());
      }}>
        <Field label="Produto ou compra" name="description" required/><Field label="Valor (R$)" name="amount" required inputMode="decimal"/>
        <Field label="Data da compra" name="date" type="date" defaultValue={localDate()} required/>
        <Field label="Vencimento" name="due" type="date" defaultValue={localDate()} required/>
        <Field label="Entrega prevista" name="deliveryDate" type="date"/><button className="primary">Registrar compra</button>
      </form>}
      <ul className="record-list">{purchases.map(row => <li key={row.id}>
        <div><strong>{row.description}</strong><p>{currency(row.amount)} · Vencimento {row.due} · {row.paidAt ? 'Pago em ' + row.paidAt : 'Pendente'}</p></div>
        {row.deliveryDate && <div><p>Entrega {row.receivedAt ? 'recebida em ' + row.receivedAt : 'prevista em ' + row.deliveryDate}</p>
          {!row.receivedAt && <button className="secondary" onClick={() => save(data => ({ ...data, purchases: data.purchases.map(purchase => purchase.id === row.id ? { ...purchase, receivedAt: localDate() } : purchase) }))}>Confirmar recebimento</button>}
        </div>}
        {!row.paidAt && <form className="flex flex-wrap gap-2" onSubmit={e => {
          e.preventDefault(); pay(row.id, fieldText(new FormData(e.currentTarget), 'date'));
        }}><Field label="Data do pagamento" name="date" type="date" defaultValue={localDate()} required/><button className="secondary">Baixar no Caixa</button></form>}
      </li>)}</ul>
    </section>}
    <div className="filter-grid"><Field label="Buscar fornecedor" type="search" value={query} onChange={e => { setQuery(e.target.value); setPage(1); }}/>
      <label>Categoria<select value={category} onChange={e => { setCategory(e.target.value); setPage(1); }}><option value="">Todas</option>{op.categories.map(name => <option key={name}>{name}</option>)}</select></label>
      <label>Status<select value={active} onChange={e => { setActive(e.target.value); setPage(1); }}><option value="">Todos</option><option value="yes">Ativos</option><option value="no">Inativos</option></select></label>
      <label>Ordenar<select value={ascending ? 'az' : 'za'} onChange={e => setAscending(e.target.value === 'az')}><option value="az">Nome A–Z</option><option value="za">Nome Z–A</option></select></label>
    </div>
    <div className="catalog-grid">{rows.slice((currentPage - 1) * 12, currentPage * 12).map(row => <article className="panel marketing-panel field-stack" key={row.id}>
      <h2>{row.name}</h2><p>{row.category} · {row.active ? 'Ativo' : 'Inativo'}</p><p>{row.contact} · {row.city}</p><p>{phoneLabel(row.phone)}</p>
      {row.whatsapp && <a className="secondary" href={whatsappUrl(row.whatsapp)} target="_blank" rel="noopener noreferrer">WhatsApp {phoneLabel(row.whatsapp)}</a>}
      <button className="secondary" onClick={() => { setOpened(row.id); window.scrollTo(0, 0); }}>Ver ficha</button>
    </article>)}</div>
    {!rows.length && <p className="muted">Nenhum fornecedor encontrado.</p>}
    {pages > 1 && <div className="flex flex-wrap items-center gap-2"><button className="secondary" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Anterior</button><span>{currentPage} de {pages}</span><button className="secondary" disabled={currentPage >= pages} onClick={() => setPage(currentPage + 1)}>Próxima</button></div>}
    {!!rows.length && <><button className="secondary" onClick={() => {
      const cell = (value: string) => '"' + (/^[=+\-@\t\r\n]/.test(value.trimStart()) ? "'" : '') + value.replace(/"/g, '""') + '"';
      const csv = [['Nome', 'Categoria', 'Responsável', 'Telefone', 'WhatsApp', 'Cidade', 'Status'], ...rows.map(s => [s.name, s.category, s.contact, s.phone, s.whatsapp, s.city, s.active ? 'Ativo' : 'Inativo'])].map(row => row.map(cell).join(';')).join('\r\n');
      download(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }), 'fornecedores.csv');
    }}>Baixar CSV</button>
    <DocumentActions title="Lista de fornecedores" filename="fornecedores" lines={[op.company.name, ...rows.map(row => [row.name, row.category, row.contact, row.phone, row.whatsapp, row.city, row.active ? 'Ativo' : 'Inativo'].join(' · '))]}/></>}
  </div>;
}
