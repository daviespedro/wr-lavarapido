import { useState } from 'react';
import { currency, localDate, numberLabel, parseMoney } from '../../lib/format';
import { purchaseTotal, type Purchase, type Supplier } from '../../lib/operations';
import { normalizeText } from '../../lib/customer-search';
import { SearchPicker } from './SearchPicker';
import { Field, fieldText, useOperation } from './Shared';

export function SupplierPurchase({ supplier, previous }: { supplier: Supplier; previous: Purchase[] }) {
  const { save, notice } = useOperation();
  const [description, setDescription] = useState('');
  const [unit, setUnit] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [price, setPrice] = useState('');
  const productRows = new Map<string, { name: string; unit?: string; price?: number }>();
  for (const purchase of previous) {
    const key = normalizeText(purchase.description);
    if (!productRows.has(key)) productRows.set(key, { name: purchase.description, unit: purchase.unit,
      price: purchase.unitPrice });
  }
  for (const name of supplier.products.split(/[;\n,]+/).map(value => value.trim()).filter(Boolean)) {
    if (!productRows.has(normalizeText(name))) productRows.set(normalizeText(name), { name });
  }
  const total = purchaseTotal(Number(quantity), parseMoney(price));
  return <form className="field-stack quote-item" onSubmit={event => {
    event.preventDefault(); const form = event.currentTarget; const f = new FormData(form);
    const row: Purchase = { id: crypto.randomUUID(), supplierId: supplier.id, date: fieldText(f, 'date'), due: fieldText(f, 'due'),
      deliveryDate: fieldText(f, 'deliveryDate'), description: description.trim(), quantity: Number(quantity), unit: unit.trim(),
      unitPrice: parseMoney(price), amount: total };
    save(data => {
      if (!data.suppliers.some(item => item.id === supplier.id && item.active)) throw new Error('Fornecedor indisponível.');
      return { ...data, purchases: [...data.purchases, row] };
    }, () => { setDescription(''); setUnit(''); setQuantity('1'); setPrice(''); form.reset(); });
  }}>
    <SearchPicker label="Buscar produto do fornecedor" placeholder="Produto ou compra anterior" rows={[...productRows.values()]}
      keyOf={row => row.name} title={row => row.name} description={row => [row.unit, row.price && currency(row.price)].filter(Boolean).join(' · ')}
      onSelect={row => { setDescription(row.name); setUnit(row.unit ?? ''); setPrice(row.price ? numberLabel(row.price) : ''); setQuantity('1'); }}/>
    <div className="filter-grid">
      <Field label="Produto ou compra" value={description} onChange={e => setDescription(e.target.value)} required/>
      <Field label="Unidade de medida" value={unit} onChange={e => setUnit(e.target.value)} placeholder="Ex.: un, litro, kg" required/>
      <Field label="Quantidade" type="number" min="0.001" step="0.001" value={quantity} onChange={e => setQuantity(e.target.value)} required/>
      <Field label="Preço unitário (R$)" inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} required/>
      <Field label="Data da compra" name="date" type="date" defaultValue={localDate()} required/>
      <Field label="Vencimento" name="due" type="date" defaultValue={localDate()} required/>
      <Field label="Entrega prevista" name="deliveryDate" type="date"/>
    </div>
    <strong>Total {Number.isFinite(total) ? currency(total) : 'A informar'}</strong>
    {notice && <p className="notice error" role="alert">{notice}</p>}
    <button className="primary">Registrar compra</button>
  </form>;
}
