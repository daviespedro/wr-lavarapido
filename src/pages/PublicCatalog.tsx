import { useEffect, useState } from 'react';
import { decodeCatalog, type PublicCatalog as Catalog } from '../lib/marketing';
import { CatalogCards } from '../components/CatalogCards';
import { PrintLogo } from '../components/PrintLogo';
import { defaultServicePhotos } from '../lib/default-service-photos';

export default function PublicCatalog() {
  const [date, setDate] = useState(() => new Date());
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    document.title = 'Catálogo — WR Lava Rápido';
    const timer = window.setInterval(() => setDate(new Date()), 30000);
    const update = () => setHash(location.hash);
    window.addEventListener('hashchange', update);
    return () => { clearInterval(timer); window.removeEventListener('hashchange', update); };
  }, []);
  let catalog: Catalog | undefined, error = '';
  try { catalog = decodeCatalog(hash, defaultServicePhotos); }
  catch { error = 'Este link de catálogo está incompleto ou inválido. Solicite um novo link ao WR Lava Rápido.'; }
  return <main className="public-catalog">
    <header className="flex flex-wrap items-center gap-4 mb-6"><PrintLogo/><div><h1>WR Lava Rápido</h1><p>Estética Automotiva · Catálogo de serviços</p></div></header>
    {error && <p role="alert" className="notice error">{error}</p>}
    {catalog && <><CatalogCards catalog={catalog.services} promotions={catalog.promotions} date={date}/>
      {!catalog.services.length && <p>Nenhum serviço nesta cópia do catálogo.</p>}
      <p className="muted mt-6">Promoções conforme os dias e datas da oferta, no horário de São Paulo. Confirme disponibilidade com o estabelecimento.</p></>}
  </main>;
}
