import { useEffect, useMemo, useState } from 'react';
import { PageHeading, Notice } from '../components/Layout';
import { CatalogEditor } from '../components/marketing/CatalogEditor';
import { Promotions } from '../components/marketing/Promotions';
import { CustomerAudience, LoyaltyCriteria, emptyAudienceFilter, filterAudience } from '../components/marketing/CustomerAudience';
import { Mailing, CampaignHistory } from '../components/marketing/Mailing';
import { catalogLink, customerRanking, promotionValid, saoPauloDay } from '../lib/marketing';
import { copyText } from '../lib/marketing-media';
import { defaultServicePhotos } from '../lib/default-service-photos';
import { updateCatalog, useDatabase } from '../lib/store';

const sections = ['Visão geral', 'Catálogo de serviços', 'Promoções', 'Mala direta', 'Ranking de clientes', 'Segmentação de clientes', 'Histórico de campanhas'] as const;
export function Marketing() {
  const { db, catalog, marketing, error } = useDatabase();
  const [section, setSection] = useState<typeof sections[number]>('Visão geral');
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [filter, setFilter] = useState(emptyAudienceFilter);
  const [campaignId, setCampaignId] = useState('');
  const [messageSeed, setMessageSeed] = useState('');
  const [includeCustomPhotos, setIncludeCustomPhotos] = useState(true);
  const [date, setDate] = useState(() => new Date());
  useEffect(() => { const timer = setInterval(() => setDate(new Date()), 30000); return () => clearInterval(timer); }, []);
  useEffect(() => {
    const key = 'wr_catalog_photos_seeded:v1';
    try {
      if (localStorage.getItem(key)) return;
      updateCatalog(current => current.map(service => service.photo || !defaultServicePhotos[service.id]
        ? service : { ...service, photo: defaultServicePhotos[service.id] }));
      localStorage.setItem(key, 'true');
    } catch (cause) { setNotice('Não foi possível salvar as fotos ilustrativas: ' + (cause as Error).message); }
  }, []);
  const today = saoPauloDay(date);
  let start = '', end = '', periodError = '';
  if (filter.period === 'custom') {
    start = filter.start; end = filter.end;
    if (!start || !end || start > end) periodError = 'Selecione um período personalizado válido.';
  } else if (filter.period !== 'all') {
    const first = new Date(today + 'T12:00:00Z');
    first.setUTCDate(first.getUTCDate() - Number(filter.period) + 1);
    start = first.toISOString().slice(0, 10); end = today;
  }
  const ranks = customerRanking(db, start, end, today, catalog);
  const allRanks = customerRanking(db, '', '', today, catalog);
  const audience = periodError ? [] : filterAudience(ranks, filter, marketing.settings, marketing.consent);
  const selectedAllowed = selected.filter(phone => marketing.consent[phone]?.allowed && db.clients.some(client => client.phone === phone));
  const link = useMemo(() => catalogLink(catalog, marketing.promotions, defaultServicePhotos, includeCustomPhotos),
    [catalog, marketing.promotions, includeCustomPhotos]);
  const hasCustomPhotos = catalog.some(service => service.publicVisible !== false && service.photo && service.photo !== defaultServicePhotos[service.id]);
  const counts = [
    ['Total de clientes', db.clients.length],
    ['Clientes frequentes', allRanks.filter(row => row.visits >= marketing.settings.frequentVisits).length],
    ['Clientes VIP', allRanks.filter(row => row.visits >= marketing.settings.vipVisits && row.spent >= marketing.settings.vipSpent).length],
    ['Clientes inativos', allRanks.filter(row => row.absent !== null && row.absent >= marketing.settings.inactiveDays).length],
    ['Promoções válidas hoje', marketing.promotions.filter(item => promotionValid(item, date)).length],
    ['Campanhas realizadas', marketing.campaigns.length],
  ];
  return <>
    <PageHeading section="MARKETING" title="Marketing e Fidelização">Catálogo, promoções e relacionamento com clientes.</PageHeading>
    <nav className="marketing-tabs" aria-label="Seções de Marketing">{sections.map(item => <button key={item} type="button" className={section === item ? 'primary' : 'secondary'} aria-pressed={section === item} onClick={() => setSection(item)}>{item}</button>)}</nav>
    {notice && <Notice message={notice} onClose={() => setNotice('')}/>}
    {error ? <p role="alert" className="notice error">{error}</p> : <>
      {section === 'Visão geral' && <>
        <div className="summary-grid grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3">{counts.map(([label, count]) => <section key={label} className="panel summary-card"><h2>{label}</h2><p className="summary-value">{count}</p></section>)}</div>
        <p className="muted">Critérios de frequentes, VIP e inativos podem ser ajustados na Segmentação. Uma campanha conta como realizada quando seu público e mensagem são registrados.</p>
      </>}
      {(section === 'Visão geral' || section === 'Catálogo de serviços') && <section className="panel marketing-panel field-stack mb-4">
        <h2>Compartilhar catálogo público</h2>
        <p className="muted">O link contém uma cópia do catálogo, sem dados de clientes. Gere e compartilhe um novo link após alterar preços, fotos ou promoções.</p>
        <label>Link público<textarea readOnly rows={2} value={link}/></label>
        {hasCustomPhotos && <label className="choice"><input type="checkbox" checked={includeCustomPhotos} onChange={event => setIncludeCustomPhotos(event.target.checked)}/>Incluir fotos personalizadas no link</label>}
        {link.length > 8000 && <p className="notice">{hasCustomPhotos && includeCustomPhotos ? 'Desmarque as fotos personalizadas para encurtar o link.' : 'Este catálogo gera um link longo. Confira a abertura no aplicativo em que será compartilhado.'}</p>}
        <div className="flex flex-wrap gap-3">
          <button className="secondary" onClick={async () => { try { await copyText(link); setNotice('Link copiado.'); } catch (cause) { setNotice((cause as Error).message); } }}>Copiar link</button>
          <a className="secondary" href={link} target="_blank" rel="noopener noreferrer">Abrir catálogo público</a>
          <a className="secondary whatsapp-link" href={`https://wa.me/?text=${encodeURIComponent('Confira o catálogo do WR Lava Rápido: ' + link)}`} target="_blank" rel="noopener noreferrer">Compartilhar pelo WhatsApp</a>
        </div>
      </section>}
      {section === 'Catálogo de serviços' && <CatalogEditor date={date}/>}
      {section === 'Promoções' && <Promotions/>}
      {section === 'Mala direta' && <Mailing link={link} onMessageChange={setMessageSeed} onCreatePromotion={() => setSection('Promoções')}
        onEditCatalog={() => setSection('Catálogo de serviços')}
        onSelectAudience={() => setSection('Ranking de clientes')} selected={selectedAllowed} messageSeed={messageSeed} onCreated={id => { setCampaignId(id); setSection('Histórico de campanhas'); }}/>}
      {(section === 'Ranking de clientes' || section === 'Segmentação de clientes') && <>
        {section === 'Segmentação de clientes' && <LoyaltyCriteria/>}
        {periodError && <p role="alert">{periodError}</p>}
        <CustomerAudience rows={audience} filter={filter} onFilter={setFilter} selected={selectedAllowed} onSelect={setSelected} onCompose={() => setSection('Mala direta')}/>
      </>}
      {section === 'Histórico de campanhas' && <CampaignHistory selectedId={campaignId} onSelect={setCampaignId} onReuse={message => { setMessageSeed(message); setSection('Mala direta'); }}/>}
    </>}
  </>;
}
