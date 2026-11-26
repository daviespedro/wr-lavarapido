import { useState, type Dispatch, type SetStateAction } from 'react';
import { currency } from '../../lib/format';
import type { Campaign } from '../../lib/marketing';
import { copyText, downloadPromotionArt, servicesPerArtPage } from '../../lib/marketing-media';
import { updateMarketing, useDatabase } from '../../lib/store';
import { whatsappUrl } from '../../lib/whatsapp';

export function Mailing({ link, selected, messageSeed, onCreated, onMessageChange, onCreatePromotion, onSelectAudience, onEditCatalog }: {
  onMessageChange: Dispatch<SetStateAction<string>>;
  link: string; selected: string[]; messageSeed: string; onCreated: (id: string) => void;
  onCreatePromotion: () => void; onSelectAudience: () => void; onEditCatalog: () => void;
}) {
  const { db, catalog, marketing } = useDatabase();
  const [promotionId, setPromotionId] = useState('');
  const message = messageSeed;
  const setMessage = onMessageChange;
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [artPage, setArtPage] = useState(1);
  const promotion = marketing.promotions.find(item => item.id === promotionId);
  const participants = catalog.filter(service => promotion?.serviceIds.includes(service.id));
  const pages = Math.ceil(participants.length / servicesPerArtPage);
  const selectedPage = Math.min(artPage, pages);
  const audience = db.clients.filter(client => selected.includes(client.phone) && marketing.consent[client.phone]?.allowed);
  function generate() {
    if (!promotion) { setNotice('Selecione uma promoção.'); return; }
    const weekdays = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
    const offer = participants.map(service => {
      const price = promotion.mode === 'price' ? promotion.value : Math.round((service.suggestedAmount ?? 0) * (1 - promotion.value / 100));
      return `${service.name}: de ${currency(service.suggestedAmount ?? 0)} por ${currency(price)}`;
    }).join('\n');
    setMessage(`Olá! ${promotion.title}\n${promotion.description}\n\n${offer}\nVálida às ${promotion.weekdays.map(day => weekdays[day]).join(', ')}.${promotion.start ? '\nA partir de ' + promotion.start.split('-').reverse().join('/') : ''}${promotion.end ? '\nAté ' + promotion.end.split('-').reverse().join('/') : ''}\n\nConfira o catálogo do WR Lava Rápido:\n${link}\n\nSe preferir não receber ofertas, avise por aqui.`);
    setNotice('Mensagem gerada. Revise antes de compartilhar.');
  }
  if (!marketing.promotions.length) return <section className="panel marketing-panel field-stack" aria-label="Preparar divulgação">
    <h2>Cadastre a primeira promoção</h2>
    <p className="muted">Para gerar uma mensagem e uma arte, crie uma promoção com os serviços que deseja divulgar.</p>
    <div className="flex flex-wrap gap-3">
      <button type="button" className="primary" onClick={onCreatePromotion}>+ Criar primeira promoção</button>
      <button type="button" className="secondary" onClick={onEditCatalog}>Definir preços dos serviços</button>
    </div>
  </section>;
  return <div className="panel marketing-panel field-stack">
    <h2>Preparar mala direta</h2>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p>{audience.length} clientes autorizados selecionados</p>
      <button type="button" className="secondary" onClick={onSelectAudience}>Selecionar clientes</button>
    </div>
    <p className="muted">Selecione o público no Ranking ou na Segmentação. Copie a mensagem para listas de transmissão do WhatsApp Business ou abra um contato por vez.</p>
    <fieldset className="promotion-picker">
      <legend>Promoção</legend>
      <div className="choice-grid">
        {marketing.promotions.map(item => <label key={item.id} className={`promotion-option ${promotionId === item.id ? 'selected' : ''}`}>
          <input type="radio" name="mailing-promotion" value={item.id} checked={promotionId === item.id}
            onChange={() => { setPromotionId(item.id); setArtPage(1); }}/>
          <span>{item.title}{!item.active && <small className="muted"> · Desativada</small>}</span>
        </label>)}
      </div>
    </fieldset>
    {pages > 1 && <label>Página da arte<select value={selectedPage} onChange={event => setArtPage(Number(event.target.value))}>
      {Array.from({ length: pages }, (_, index) => <option key={index} value={index + 1}>
        {index + 1} de {pages} · {participants[index * servicesPerArtPage].name}
      </option>)}
    </select></label>}
    <div className="flex flex-wrap gap-3">
      <button className="secondary" onClick={generate} disabled={!promotion}>Gerar mensagem</button>
      <button className="secondary" disabled={busy || !pages} onClick={async () => {
        setBusy(true);
        try { await downloadPromotionArt(promotion!, participants, selectedPage); setNotice('Download da arte PNG iniciado.'); }
        catch (error) { setNotice((error as Error).message); }
        finally { setBusy(false); }
      }}>{busy ? 'Gerando arte…' : pages > 1 ? `Baixar página ${selectedPage} de ${pages} em PNG` : 'Baixar arte PNG'}</button>
    </div>
    <label>Mensagem personalizável<textarea rows={10} value={message} onChange={event => setMessage(event.target.value)}/></label>
    <button className="secondary" disabled={!message.trim() || message.includes(link)} onClick={() => {
      setMessage(current => current + '\n' + link); setNotice('Link adicionado.');
    }}>Incluir link do catálogo</button>
    <details><summary>Prévia da mensagem</summary><p className="message-preview">{message || 'Gere ou escreva uma mensagem.'}</p></details>
    <div className="flex flex-wrap gap-3">
      <button className="secondary" disabled={!message.trim()} onClick={async () => {
        try { await copyText(message); setNotice('Mensagem copiada.'); } catch (error) { setNotice((error as Error).message); }
      }}>Copiar mensagem</button>
      {message.trim() && <a className="secondary whatsapp-link" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">Compartilhar no WhatsApp</a>}
    </div>
    <form className="field-stack" onSubmit={event => {
      event.preventDefault();
      try {
        if (!promotion || !message.trim() || !audience.length) throw new Error('Selecione uma promoção, uma mensagem e clientes autorizados.');
        const campaign: Campaign = {
          id: crypto.randomUUID(), name: String(new FormData(event.currentTarget).get('name')).trim(),
          promotionId: promotion.id, promotionTitle: promotion.title, createdAt: new Date().toISOString(), message,
          audience: audience.map(client => ({ name: client.name, phone: client.phone })),
        };
        if (!campaign.name) throw new Error('Informe o nome da campanha.');
        updateMarketing(current => {
          if (campaign.audience.some(contact => !current.consent[contact.phone]?.allowed)) throw new Error('A autorização de um contato mudou. Revise a seleção.');
          return { ...current, campaigns: [...current.campaigns, campaign] };
        });
        onCreated(campaign.id);
      } catch (error) { setNotice((error as Error).message); }
    }}>
      <label>Nome da campanha<input name="name" maxLength={120} required/></label>
      <button className="primary" disabled={!audience.length || !promotion || !message.trim()}>Criar campanha e abrir contatos</button>
    </form>
    {notice && <p role="status" className="notice">{notice}</p>}
  </div>;
}

export function CampaignHistory({ selectedId, onSelect, onReuse }: { selectedId: string; onSelect: (id: string) => void; onReuse: (message: string) => void }) {
  const { marketing, db } = useDatabase();
  const [notice, setNotice] = useState('');
  const campaign = marketing.campaigns.find(item => item.id === selectedId);
  return <>
    {notice && <p role="status" className="notice">{notice}</p>}
    <div className="panel table-scroll"><table><caption className="sr-only">Histórico de campanhas</caption>
      <thead><tr><th>Campanha</th><th>Promoção / Data</th><th>Selecionados</th><th>Marcados como enviados</th><th>Pendentes</th><th>Ações</th></tr></thead>
      <tbody>{[...marketing.campaigns].reverse().map(item => {
        const sent = item.audience.filter(contact => contact.sentAt).length;
        return <tr key={item.id}><th scope="row">{item.name}</th><td>{item.promotionTitle}<br/>{new Date(item.createdAt).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</td>
          <td>{item.audience.length}</td><td>{sent}</td><td>{item.audience.length - sent}</td>
          <td><button className="secondary" onClick={() => onSelect(item.id)}>Abrir campanha</button><button className="secondary" onClick={() => onReuse(item.message)}>Reutilizar mensagem</button></td></tr>;
      })}</tbody>
    </table>{!marketing.campaigns.length && <p className="empty-ledger">Nenhuma campanha realizada.</p>}</div>
    {campaign && <section className="panel marketing-panel mt-4 field-stack" aria-label="Contatos da campanha">
      <h2>{campaign.name}</h2><p className="message-preview">{campaign.message}</p>
      <button className="secondary" onClick={async () => {
        try { await copyText(campaign.message); setNotice('Mensagem copiada.'); } catch (error) { setNotice((error as Error).message); }
      }}>Copiar mensagem da campanha</button>
      <p className="muted">Abra um contato, confirme o envio no WhatsApp e só depois marque como enviado. Esta marcação é um controle manual.</p>
      <ul className="record-list">{campaign.audience.map(contact => {
        const allowed = !!marketing.consent[contact.phone]?.allowed && db.clients.some(client => client.phone === contact.phone);
        return <li key={contact.phone}><span>{contact.name} · {contact.phone}<br/>{contact.sentAt ? 'Marcado manualmente como enviado' : 'Pendente'}{!allowed && ' · Sem autorização atual'}</span>
          <div className="flex flex-wrap gap-2">
            {allowed && <a className="secondary whatsapp-link" href={whatsappUrl(contact.phone, campaign.message)} target="_blank" rel="noopener noreferrer">Abrir WhatsApp</a>}
            <button className="secondary" disabled={!allowed && !contact.sentAt} onClick={() => {
              try {
                updateMarketing(current => {
                  if (!contact.sentAt && !current.consent[contact.phone]?.allowed) throw new Error('Contato sem autorização atual.');
                  return { ...current, campaigns: current.campaigns.map(item => item.id === campaign.id ? {
                    ...item, audience: item.audience.map(entry => entry.phone === contact.phone ? {
                      ...entry, sentAt: entry.sentAt ? undefined : new Date().toISOString(),
                    } : entry),
                  } : item) };
                });
                setNotice('Marcação manual atualizada.');
              } catch (error) { setNotice((error as Error).message); }
            }}>{contact.sentAt ? 'Desfazer marcação' : 'Marcar como enviado'}</button>
          </div>
        </li>;
      })}</ul>
    </section>}
  </>;
}
