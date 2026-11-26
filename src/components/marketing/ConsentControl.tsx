import { useState } from 'react';
import { updateMarketing, useDatabase } from '../../lib/store';

export function ConsentControl({ phone }: { phone: string }) {
  const { marketing } = useDatabase();
  const [error, setError] = useState('');
  const consent = marketing.consent[phone];
  return <div className="my-4">
    <label className="choice"><input type="checkbox" checked={consent?.allowed ?? false} onChange={event => {
      const allowed = event.target.checked;
      try {
        updateMarketing(data => ({ ...data, consent: { ...data.consent, [phone]: { allowed, updatedAt: new Date().toISOString() } } }));
        setError('');
      } catch (cause) { setError((cause as Error).message); }
    }}/>Cliente autorizou receber mensagens promocionais pelo WhatsApp</label>
    {consent && <small className="muted">Autorização {consent.allowed ? 'registrada' : 'revogada'} em {new Date(consent.updatedAt).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</small>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
