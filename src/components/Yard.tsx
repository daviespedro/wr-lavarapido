import { useState } from 'react';
import { Notice } from './Layout';
import { VehicleCard } from './VehicleCard';
import { VehicleDialog } from './VehicleDialog';
import { completionUrl } from '../lib/whatsapp';
import { localDate } from '../lib/format';
import { matchesCustomer } from '../lib/customer-search';
import { commitDatabase, useDatabase } from '../lib/store';
import { finishVehicle, hasVehicleIncome, loyaltyCompletion } from '../lib/business';
import type { PaymentPart, VehicleStatus } from '../lib/types';

const groups: { status: VehicleStatus; label: string }[] = [
  { status: 'Aguardando', label: 'Em espera' },
  { status: 'Em lavagem', label: 'Em lavagem' },
  { status: 'Finalizado', label: 'Finalizados' },
];

export function Yard() {
  const { db } = useDatabase();
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const matches = db.vehicles.filter(vehicle => matchesCustomer(query, vehicle.client, [vehicle.client]));
  const [notice, setNotice] = useState<{ message: string; error?: boolean } | null>(null);
  const selectedVehicle = db.vehicles.find(vehicle => vehicle.id === selected);
  function updateStatus(status: VehicleStatus) {
    if (!selectedVehicle) return;
    let changed = false;
    try {
      commitDatabase(current => ({ ...current, vehicles: current.vehicles.map(vehicle => {
        if (vehicle.id !== selectedVehicle.id || vehicle.status === status) return vehicle;
        changed = true;
        const now = new Date().toISOString();
        return { ...vehicle, status, finalizedAt: status === 'Finalizado' ? now : undefined,
          ...(status === 'Finalizado' ? loyaltyCompletion(current, vehicle, now) : {}) };
      }) }));
      if (changed && status === 'Finalizado') window.open(completionUrl(selectedVehicle.client), '_blank', 'noopener,noreferrer');
    } catch (error) { setSelected(null); setNotice({ message: (error as Error).message, error: true }); }
  }
  function finish(payment: PaymentPart[]) {
    try {
      commitDatabase(current => finishVehicle(current, selected!, crypto.randomUUID(), new Date().toISOString(), localDate(), payment));
      setSelected(null); setNotice({ message: 'Atendimento concluído. O veículo saiu do pátio.' });
    } catch (error) { setSelected(null); setNotice({ message: (error as Error).message, error: true }); }
  }
  return <>
    {notice && <Notice {...notice} onClose={() => setNotice(null)}/>}
    <section className="yard" aria-labelledby="yard-title"><h2 id="yard-title">Veículos no pátio</h2><p className="muted yard-count">{db.vehicles.length} {db.vehicles.length === 1 ? 'carro em atendimento' : 'carros em atendimento'}</p>
      {(db.vehicles.length > 0 || query) && <div className="field my-4"><label htmlFor="yard-search">Buscar no pátio</label>
        <input id="yard-search" type="search" placeholder="Nome, telefone, placa ou modelo" value={query} onChange={e => setQuery(e.target.value)}/></div>}
      {query && !matches.length && <p role="status">Nenhum veículo encontrado para esta busca.</p>}
      {groups.map(({ status, label }, index) => {
        const vehicles = matches.filter(vehicle => vehicle.status === status);
        if (query && !vehicles.length) return null;
        const headingId = `yard-group-${index}`;
        return <section className="yard-group" key={status} aria-labelledby={headingId}>
          <h3 id={headingId}>{label} <span className="muted">({vehicles.length})</span></h3>
          {vehicles.length > 0
            ? <div className="vehicle-grid grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
                {vehicles.map(vehicle => <VehicleCard key={vehicle.id} vehicle={vehicle} onSelect={() => setSelected(vehicle.id)}/>)}
              </div>
            : <p className="muted">Nenhum veículo nesta etapa.</p>}
        </section>;
      })}
    </section>
    {selectedVehicle && <VehicleDialog vehicle={selectedVehicle} incomeRecorded={hasVehicleIncome(db, selectedVehicle.id)} onClose={() => setSelected(null)} onStatus={updateStatus} onFinish={finish}/>}
  </>;
}
