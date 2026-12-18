import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { clientsByPlate, clientVehicleKey, registerClient, updateClientVehicle } from '../../lib/business';
import { digits, normalizePlate } from '../../lib/format';
import { validDocument, validPhone } from '../../lib/operations';
import { commitDatabase } from '../../lib/store';
import type { Client } from '../../lib/types';
import { Field, fieldText } from './Shared';

export function QuickQuoteRecord({ mode, client, originalVehicle, onSave, onClose }: {
  mode: 'customer' | 'vehicle' | 'update' | 'update-vehicle'; client: Client; originalVehicle?: Client; onSave: (row: Client) => void; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState('');
  useEffect(() => { const dialog = ref.current!; dialog.showModal(); return () => dialog.close(); }, []);
  const vehicle = mode === 'vehicle' || mode === 'update-vehicle';
  const title = vehicle ? mode === 'update-vehicle' ? 'Atualizar cadastro do veículo' : 'Cadastrar veículo' : mode === 'update' ? 'Atualizar cadastro do cliente' : 'Novo cliente';
  return createPortal(<dialog ref={ref} className="vehicle-dialog panel" onCancel={onClose} aria-labelledby="quick-quote-title">
    <h2 id="quick-quote-title">{title}</h2>
    <form className="field-stack mt-4" onSubmit={event => {
      event.preventDefault();
      const f = new FormData(event.currentTarget);
      try {
        let saved = client;
        commitDatabase(db => {
          if (vehicle) {
            const owner = db.clients.find(row => row.phone === client.phone);
            if (!owner) throw new Error('Cadastre o cliente primeiro.');
            saved = { ...owner, model: fieldText(f, 'model'), plate: normalizePlate(fieldText(f, 'plate')),
              brand: fieldText(f, 'brand'), color: fieldText(f, 'color'), year: fieldText(f, 'year') };
            if (saved.year && !/^\d{4}$/.test(saved.year)) throw new Error('Informe o ano com quatro dígitos.');
            const original = mode === 'update-vehicle' && originalVehicle
              ? clientsByPlate(db).get(clientVehicleKey(originalVehicle)) : undefined;
            if (mode === 'update-vehicle' && original?.phone !== owner.phone) throw new Error('Veículo não encontrado no cadastro deste cliente.');
            const next = original ? updateClientVehicle(db, original, saved.model, saved.plate) : registerClient(db, saved, true);
            const key = clientVehicleKey(saved);
            if (!clientsByPlate(next).has(key)) throw new Error('Não foi possível vincular o veículo.');
            return { ...next, clientVehicles: next.clientVehicles?.map(row => clientVehicleKey(row) === key ? saved : row),
              clients: next.clients.map(row => row.phone === saved.phone && clientVehicleKey(row) === key ? saved : row) };
          }
          const phone = mode === 'update' ? client.phone : digits(fieldText(f, 'phone'));
          const existing = db.clients.find(row => row.phone === phone);
          const document = digits(fieldText(f, 'document'));
          if (!validPhone(phone) || (document && !validDocument(document))) throw new Error('Confira telefone e CPF/CNPJ.');
          if (mode === 'customer' && existing) throw new Error('Telefone já cadastrado. Use a busca para selecionar o cliente.');
          if (mode === 'update' && !existing) throw new Error('Cliente não encontrado.');
          if (document && db.clients.some(row => row.phone !== phone && digits(row.document ?? '') === document)) throw new Error('CPF/CNPJ já cadastrado.');
          saved = { model: '', plate: '', visits: 0, ...existing, phone, name: fieldText(f, 'name'), document,
            email: fieldText(f, 'email'), address: fieldText(f, 'address') };
          if (!saved.name) throw new Error('Informe o nome do cliente.');
          return { ...db, clients: [...db.clients.filter(row => row.phone !== phone), saved] };
        });
        onSave(saved);
      } catch (cause) { setError((cause as Error).message); }
    }}>
      {vehicle ? <>
        <p>{client.name}</p>
        <Field label="Modelo" name="model" defaultValue={mode === 'update-vehicle' ? client.model : undefined} required/>
        <Field label="Placa" name="plate" defaultValue={mode === 'update-vehicle' ? client.plate : undefined} maxLength={8}/>
        <Field label="Marca" name="brand" defaultValue={mode === 'update-vehicle' ? client.brand : undefined}/>
        <Field label="Cor" name="color" defaultValue={mode === 'update-vehicle' ? client.color : undefined}/>
        <Field label="Ano" name="year" defaultValue={mode === 'update-vehicle' ? client.year : undefined} inputMode="numeric" maxLength={4}/>
      </> : <>
        <Field label="Nome" name="name" defaultValue={client.name} required/>
        <Field label="Telefone / WhatsApp" name="phone" type="tel" defaultValue={client.phone} readOnly={mode === 'update'} required/>
        <details><summary>Informações adicionais</summary><div className="field-stack mt-3">
          <Field label="CPF ou CNPJ" name="document" defaultValue={client.document}/><Field label="E-mail" name="email" type="email" defaultValue={client.email}/><Field label="Endereço" name="address" defaultValue={client.address}/>
        </div></details>
      </>}
      {error && <p role="alert" className="notice error">{error}</p>}
      <button className="primary">Confirmar cadastro</button>
      <button className="secondary" type="button" onClick={onClose}>Cancelar</button>
    </form>
  </dialog>, document.body);
}
