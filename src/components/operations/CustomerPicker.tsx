import { useMemo } from 'react';
import { clientsByPlate } from '../../lib/business';
import { matchesCustomer } from '../../lib/customer-search';
import { phoneLabel } from '../../lib/format';
import type { Client, Database } from '../../lib/types';
import { SearchPicker } from './SearchPicker';

export function useCustomerVehicles(db: Database) {
  return useMemo(() => {
    const byPhone = new Map<string, Client[]>();
    for (const vehicle of clientsByPlate(db).values()) {
      const rows = byPhone.get(vehicle.phone) ?? [];
      rows.push(vehicle);
      byPhone.set(vehicle.phone, rows);
    }
    return byPhone;
  }, [db]);
}
export function CustomerPicker({ clients, vehicles, onSelect }: {
  clients: Client[]; vehicles: Map<string, Client[]>; onSelect: (client: Client, cars: Client[]) => void;
}) {
  return <SearchPicker label="Buscar cliente" placeholder="Nome, telefone, CPF/CNPJ, placa ou modelo" rows={clients}
    keyOf={row => row.phone} title={row => row.name} description={row =>
      [phoneLabel(row.phone), ...(vehicles.get(row.phone) ?? []).map(car => car.model + (car.plate ? ' · ' + car.plate : ''))].join(' · ')}
    matches={(query, row) => matchesCustomer(query, row, vehicles.get(row.phone) ?? [])}
    onSelect={row => onSelect(row, vehicles.get(row.phone) ?? [])}/>;
}
