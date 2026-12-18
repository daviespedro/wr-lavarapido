import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer } from 'lucide-react';
import { serviceName } from '../lib/data';
import { currency, localDate, phoneLabel } from '../lib/format';
import { useDatabase } from '../lib/store';
import type { Client } from '../lib/types';
import { PrintLogo } from './PrintLogo';

export function ReceiptButton({ serviceId, client }: { serviceId: string; client: Client }) {
  const { db } = useDatabase();
  const [open, setOpen] = useState(false);
  const vehicle = [...db.vehicles, ...(db.completed ?? [])].find(entry => entry.id === serviceId);
  const transaction = db.transactions.find(entry => entry.vehicleId === serviceId && entry.type === 'entrada');
  if (!vehicle && !transaction) return null;
  return <>
    <button className="secondary" type="button" onClick={() => setOpen(true)}><Printer size={16}/> Imprimir {transaction ? 'recibo' : 'comprovante'}</button>
    {open && <ReceiptPreview client={vehicle?.client ?? transaction?.serviceClient ?? client}
      description={vehicle ? serviceName(vehicle) : transaction!.description}
      amount={transaction?.amount ?? vehicle!.amount} date={transaction?.date ?? localDate(new Date(vehicle!.arrivedAt))}
      payment={transaction?.paymentParts?.map(part => `${part.method}: ${currency(part.amount)}`).join(' + ') ?? transaction?.payment} paid={!!transaction || !!vehicle?.complimentary} onClose={() => setOpen(false)}/>}
  </>;
}

function ReceiptPreview({ client, description, amount, date, payment, paid, onClose }: {
  client: Client; description: string; amount: number; date: string; payment?: string; paid: boolean; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => { dialog.close(); document.body.classList.remove('printing-receipt'); };
  }, []);
  function print() {
    document.body.classList.add('printing-receipt');
    try { window.print(); }
    finally { document.body.classList.remove('printing-receipt'); }
  }
  return createPortal(<dialog ref={ref} className="receipt-dialog panel" onCancel={onClose} aria-labelledby="receipt-title">
    <article className="receipt-document">
      <header className="receipt-header"><div><h1>WR Lava Rápido</h1><p>Estética Automotiva</p>
        <h2 id="receipt-title">{paid ? 'Recibo de pagamento' : 'Comprovante de atendimento'}</h2></div><PrintLogo/></header>
      <p>Data do {paid ? 'pagamento' : 'atendimento'} · {date.split('-').reverse().join('/')}</p>
      <dl>
        <div><dt>Cliente</dt><dd>{client.name}</dd></div>
        <div><dt>Telefone</dt><dd>{phoneLabel(client.phone)}</dd></div>
        <div><dt>Veículo</dt><dd>{client.model}</dd></div>
        <div><dt>Placa</dt><dd>{client.plate || 'Sem placa'}</dd></div>
      </dl>
      <table><thead><tr><th>Serviço</th><th className="numeric">Valor</th></tr></thead>
        <tbody><tr><td>{description}</td><td className="numeric">{currency(amount)}</td></tr></tbody>
        <tfoot><tr><th>Total</th><td className="numeric">{currency(amount)}</td></tr></tfoot></table>
      <p>{paid ? `Recebemos de ${client.name} o valor de ${currency(amount)} pelo serviço descrito acima.` : 'Pagamento pendente de registro.'}</p>
      {paid && <p>Forma de pagamento · {payment ?? 'Não informada no registro'}</p>}
      <p className="receipt-signature">WR Lava Rápido</p>
      <small>Comprovante de serviço · Sem valor fiscal</small>
    </article>
    <div className="receipt-actions no-print"><button className="primary" type="button" onClick={print}><Printer size={16}/> Imprimir / Salvar PDF</button>
      <button className="secondary" type="button" onClick={onClose}>Fechar</button></div>
  </dialog>, document.body);
}
