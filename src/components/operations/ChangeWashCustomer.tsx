import { useState } from 'react';
import { reassignWash } from '../../lib/business';
import { operations } from '../../lib/operations';
import { useDatabase } from '../../lib/store';
import { fieldText, useOperation } from './Shared';
import { commitDatabase } from '../../lib/store';

export function ChangeWashCustomer({ serviceId }: { serviceId: string }) {
  const { db } = useDatabase();
  const { run, notice } = useOperation();
  const [open, setOpen] = useState(false);
  const service = [...db.vehicles, ...(db.completed ?? [])].find(row => row.id === serviceId);
  if (!service || service.quoteId || operations(db).redemptions.some(row => row.vehicleId === serviceId) || db.clients.length < 2) return null;
  return <div className="field-stack">
    <button type="button" className="secondary" onClick={() => setOpen(!open)}>{open ? 'Cancelar troca' : 'Trocar cliente do atendimento'}</button>
    {open && <form className="field-stack" onSubmit={event => {
      event.preventDefault();
      const phone = fieldText(new FormData(event.currentTarget), 'customer');
      run(() => {
        commitDatabase(current => reassignWash(current, serviceId, phone));
        setOpen(false);
      });
    }}>
      <label>Novo cliente<select name="customer" required><option value="">Selecione</option>{db.clients.filter(row => row.phone !== service.client.phone).map(row =>
        <option value={row.phone} key={row.phone}>{row.name} · {row.phone}</option>)}</select></label>
      <button className="primary">Confirmar troca e atualizar o cartão</button>
      {notice && <p role="alert">{notice}</p>}
    </form>}
  </div>;
}
