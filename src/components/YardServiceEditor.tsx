import { useState } from 'react';
import type { Vehicle } from '../lib/types';
import { editYardService } from '../lib/business';
import { parseMoney } from '../lib/format';
import { commitDatabase, readCatalog, useDatabase } from '../lib/store';
import { serviceName } from '../lib/data';

export function YardServiceEditor({ vehicle, incomeRecorded }: { vehicle: Vehicle; incomeRecorded: boolean }) {
  const { catalog } = useDatabase();
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  if (incomeRecorded) return <p className="muted mb-4">Para corrigir valores já pagos, use Gerenciar Lançamentos no Caixa.</p>;
  if (!editing) return <button className="secondary mb-4" type="button" onClick={() => setEditing(true)}>Editar serviço / valor</button>;
  return <form className="field-stack mb-4" onSubmit={event => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    try {
      commitDatabase(db => editYardService(db, vehicle.id, String(fields.get('serviceId')), parseMoney(String(fields.get('amount'))), readCatalog()));
      setEditing(false); setError('');
    } catch (cause) { setError((cause as Error).message); }
  }}>
    <label>Serviço<select name="serviceId" defaultValue={vehicle.serviceId}>
      {!catalog.some(item => item.id === vehicle.serviceId) && <option value={vehicle.serviceId}>{serviceName(vehicle)} (removido do catálogo)</option>}
      {catalog.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select></label>
    <label>Valor cobrado (R$)<input name="amount" inputMode="decimal" defaultValue={(vehicle.amount / 100).toFixed(2)} required/></label>
    {error && <p role="alert">{error}</p>}
    <button className="primary">Salvar atendimento</button>
    <button className="secondary" type="button" onClick={() => setEditing(false)}>Cancelar</button>
  </form>;
}
