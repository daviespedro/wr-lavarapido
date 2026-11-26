import { currency } from '../lib/format';
import { servicePrice, type Promotion } from '../lib/marketing';
import type { ServiceType } from '../lib/types';

export function CatalogCards({ catalog, promotions, date }: { catalog: ServiceType[]; promotions: Promotion[]; date: Date }) {
  return <div className="catalog-grid">{catalog.map(service => {
    const { price, original, promotion } = servicePrice(service, promotions, date);
    return <article key={service.id} className="panel catalog-card">
      {service.photo && <img src={service.photo} alt={service.name}/>}
      <div><h2>{service.name}</h2>{service.description && <p>{service.description}</p>}
        {promotion && <p className="income">{promotion.title}</p>}
        <p className="catalog-price">{promotion && <del>{currency(original!)}</del>} {price === undefined ? 'Consulte o valor' : currency(price)}</p>
      </div>
    </article>;
  })}</div>;
}
