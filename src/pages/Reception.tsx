import { CustomerPicker, useCustomerVehicles } from '../components/operations/CustomerPicker';
import { SearchPicker } from '../components/operations/SearchPicker';
import { currency } from '../lib/format';
import { applyReward, localOperator, operations, loyaltyCard, rewardApplies, rewardDiscount } from '../lib/operations';
import { useState } from 'react';
import { Yard } from '../components/Yard';
import { Phone, UserRound, Car, Hash, Sparkles, Plus, Settings, Wallet } from 'lucide-react';
import { PageHeading, Notice } from '../components/Layout';
import { ServiceCatalogDialog } from '../components/ServiceCatalogDialog';
import { digits, normalizePlate, numberLabel, parseMoney, phoneLabel } from '../lib/format';
import { commitDatabase, readCatalog, useDatabase } from '../lib/store';
import { clientsByPlate, registerVehicle } from '../lib/business';
import type { ReceptionInput } from '../lib/types';
const emptyForm: ReceptionForm = { phone: '', name: '', model: '', plate: '', serviceId: 'lavagem' };
type ReceptionForm = Omit<ReceptionInput, 'amount'>;
export function Reception() {
  const { db, catalog, error: storageError } = useDatabase();
  const [form, setForm] = useState<ReceptionForm>(emptyForm);
  const [rewardChoice, setRewardChoice] = useState('');
  const [managing, setManaging] = useState(false);
  const service = catalog.find(item => item.id === form.serviceId) ?? catalog[0];
  const serviceId = service?.id ?? '';
  const member = operations(db).members.find(row => !row.archived && row.phone === form.phone);
  const hasReward = !!member && loyaltyCard(db, member).ready;
  const canUseReward = hasReward && rewardApplies(db, form.phone, serviceId);
  const rewardKey = form.phone + ':' + serviceId;
  const [customPrice, setCustomPrice] = useState<{ serviceId: string; value: string } | null>(null);
  const suggestedPrice = service?.suggestedAmount === undefined ? '' : numberLabel(service.suggestedAmount);
  const amount = customPrice?.serviceId === serviceId ? customPrice.value : suggestedPrice;
  const gross = parseMoney(amount);
  const total = canUseReward && rewardChoice === rewardKey ? gross - rewardDiscount(gross, member?.reward ?? operations(db).program) : gross;
  const [notice, setNotice] = useState<{ message: string; error?: boolean } | null>(null);
  const vehicleIndex = useCustomerVehicles(db);
  const knownVehicles = vehicleIndex.get(form.phone) ?? [];
  const customer = db.clients.find(row => row.phone === form.phone);
  function selectService(id: string) {
    setForm(current => ({ ...current, serviceId: id }));
    setCustomPrice(null);
    setRewardChoice('');
  }
  function changePlate(value: string) {
    const plate = normalizePlate(value);
    const client = clientsByPlate(db).get(plate);
    setForm(current => ({ ...current, ...(client ? { phone: client.phone, name: db.clients.find(entry => entry.phone === client.phone)?.name ?? client.name, model: client.model } : {}), plate }));
  }
  function changePhone(value: string) {
    const phone = digits(value).slice(0, 11);
    const client = db.clients.find(c => c.phone === phone);
    const vehicles = vehicleIndex.get(phone) ?? [];
    setForm(current => ({ ...current, phone, ...(client ? {
      name: client.name,
      model: vehicles.length === 1 ? vehicles[0].model : '',
      plate: vehicles.length === 1 ? vehicles[0].plate : '',
    } : {}) }));
  }
  const update = (key: keyof ReceptionForm, value: string) => setForm(current => ({ ...current, [key]: value }));
  function submit(event: React.FormEvent) {
    event.preventDefault();
    try {
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      commitDatabase(current => {
        const registered = registerVehicle(current, { ...form, serviceId, amount: parseMoney(amount) }, id, now, readCatalog());
        return canUseReward && rewardChoice === rewardKey ? applyReward(registered, id, localOperator, now) : registered;
      });
      setRewardChoice('');
      setForm(emptyForm); setCustomPrice(null); setNotice({ message: 'Entrada registrada no pátio. O pagamento será lançado no fechamento.' });
    } catch (error) { setNotice({ message: (error as Error).message, error: true }); }
  }
  return <>
    <PageHeading section="RECEPÇÃO" title="Entrada de veículos">Registre um veículo para iniciar um atendimento.</PageHeading>
    {notice && <Notice {...notice} onClose={() => setNotice(null)}/>}
    <section className="panel marketing-panel mb-4">
      <CustomerPicker clients={db.clients} vehicles={vehicleIndex} onSelect={(client, vehicles) => {
        const vehicle = vehicles.length === 1 ? vehicles[0] : undefined;
        setForm(current => ({ ...current, name: client.name, phone: client.phone, model: vehicle?.model ?? '', plate: vehicle?.plate ?? '' }));
        setRewardChoice('');
      }}/>
      {customer && <p className="muted mt-2">{customer.name} · {phoneLabel(customer.phone)}{form.model && ' · ' + form.model}</p>}
    </section>
    <form className="reception-form panel grid grid-cols-1 md:grid-cols-2" onSubmit={submit}>
      <div className="field"><label htmlFor="phone"><Phone size={15}/> TELEFONE</label><input id="phone" name="phone" type="tel" autoComplete="tel" placeholder="(11) 98765-4321" value={phoneLabel(form.phone)} onChange={e => changePhone(e.target.value)} required/></div>
      <div className="field"><label htmlFor="name"><UserRound size={15}/> NOME DO CLIENTE</label><input id="name" name="name" autoComplete="name" placeholder="Nome do cliente" maxLength={100} value={form.name} onChange={e => update('name', e.target.value)} required/></div>
      <div className="field"><label htmlFor="model"><Car size={15}/> MODELO DO VEÍCULO</label><input id="model" placeholder="Ex.: VW Saveiro G1" maxLength={80} value={form.model} onChange={e => update('model', e.target.value)} required/>
        {knownVehicles.length > 1 && <div className="flex flex-wrap gap-2 mt-2" role="group" aria-label="Veículos cadastrados">
          {knownVehicles.map(vehicle => <button key={vehicle.plate || vehicle.model} className="secondary" type="button"
            onClick={() => setForm(current => ({ ...current, model: vehicle.model, plate: vehicle.plate }))}>
            {vehicle.model} ({vehicle.plate || 'Sem placa'})
          </button>)}
        </div>}
      </div>
      <div className="field"><label htmlFor="plate"><Hash size={15}/> PLACA (OPCIONAL)</label><input id="plate" className="plate-input" placeholder="ABC1D23" maxLength={8} value={form.plate} onChange={e => changePlate(e.target.value)}/></div>
      <div className="field">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <label htmlFor="service"><Sparkles size={15}/> SERVIÇO REALIZADO</label>
          <button className="secondary" type="button" disabled={!!storageError} onClick={() => setManaging(true)}><Settings size={15}/> Gerenciar</button>
        </div>
        <select id="service" value={serviceId} onChange={event => selectService(event.target.value)}>
          {!catalog.length && <option value="">Nenhum serviço cadastrado</option>}
          {catalog.map(service => <option value={service.id} key={service.id}>{service.name}</option>)}
        </select>
        <SearchPicker label="Buscar no catálogo" placeholder="Nome, categoria ou descrição" rows={catalog}
          keyOf={row => row.id} title={row => row.name} description={row => [row.category, row.description].filter(Boolean).join(' · ')} onSelect={row => selectService(row.id)}/>
        {service?.description && <p className="muted">{service.description}</p>}
        {service?.estimatedMinutes && <p className="muted">Tempo estimado {service.estimatedMinutes} min</p>}
      </div>
      <div className="field"><label htmlFor="amount"><Wallet size={15}/> VALOR (R$)</label><input id="amount" name="amount" inputMode="decimal" placeholder="0,00" value={amount} onChange={e => setCustomPrice({ serviceId, value: e.target.value })} required/>{Number.isFinite(total) && <p className="muted">Total {currency(total)}</p>}</div>
      <div className="field md:col-span-2"><label htmlFor="visit-id">AGRUPAR NA MESMA VISITA (OPCIONAL)</label><input id="visit-id" placeholder="Ex.: Ana-26nov — use a mesma referência nos serviços desta visita"
        value={form.visitId ?? ''} onChange={event => update('visitId', event.target.value)}/></div>
      {hasReward && <fieldset className="loyalty-reward md:col-span-2 field-stack">
        <legend>Recompensa disponível</legend>
        {canUseReward ? <>
          <p>{(member?.reward ?? operations(db).program).reward === 'free' ? 'Este cliente possui uma lavagem gratuita disponível. Deseja utilizar a recompensa?' : 'Este cliente possui uma recompensa disponível. Deseja utilizar?'}</p>
          <label className="choice"><input type="radio" name="loyalty-reward" checked={rewardChoice === rewardKey} onChange={() => setRewardChoice(rewardKey)}/>Utilizar recompensa</label>
          <label className="choice"><input type="radio" name="loyalty-reward" checked={rewardChoice !== rewardKey} onChange={() => setRewardChoice('')}/>Continuar sem utilizar</label>
        </> : <p>Selecione o serviço da recompensa para poder utilizá-la.</p>}
      </fieldset>}
      <div className="flex items-end md:col-span-2"><button className="primary w-full" disabled={!!storageError || !serviceId}><Plus size={19}/> REGISTRAR ENTRADA</button></div>
    </form>
    {managing && <ServiceCatalogDialog onClose={() => setManaging(false)}/> }
    <Yard/>
  </>;
}
