import type { Promotion } from './marketing';
import type { ServiceType } from './types';
import { currency } from './format';

export async function readPhoto(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 8000000) throw new Error('Selecione uma foto PNG, JPG ou WebP de até 8 MB.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 360 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/webp', 0.65);
  } finally { URL.revokeObjectURL(url); }
}
export async function copyText(text: string) {
  if (navigator.clipboard?.writeText) {
    try { await navigator.clipboard.writeText(text); return; } catch { /* Use selectable text on older browsers. */ }
  }
  const field = document.createElement('textarea');
  field.value = text;
  document.body.append(field);
  field.select();
  try { if (!document.execCommand('copy')) throw new Error('Selecione e copie o texto manualmente.'); }
  finally { field.remove(); }
}
export async function downloadPromotionArt(promotion: Promotion, catalog: ServiceType[]) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080; canvas.height = 1350;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#101012'; ctx.fillRect(0, 0, 1080, 1350);
  ctx.fillStyle = '#f51d37'; ctx.fillRect(0, 0, 1080, 24);
  const logo = new Image();
  logo.src = '/brand-reference.png';
  await logo.decode();
  // Same crop as the existing sidebar, kept on-device.
  ctx.drawImage(logo, 77 * logo.width / 1952, 173 * logo.height / 1270, 228 * logo.width / 1952, 94 * logo.height / 1270, 60, 60, 342, 141);
  const wrap = (text: string, y: number, size: number, color: string, maxLines: number) => {
    ctx.font = `bold ${size}px Arial`; ctx.fillStyle = color;
    let line = '', lines = 0;
    const words = text.split(/\s+/);
    for (const word of words) {
      if (ctx.measureText(line + word).width > 950 && line) {
        ctx.fillText(line.trim(), 60, y, 950); y += size * 1.3; lines++; line = '';
        if (lines >= maxLines) return y;
      }
      line += word + ' ';
    }
    if (line && lines < maxLines) { ctx.fillText(line.trim(), 60, y, 950); y += size * 1.3; }
    return y;
  };
  let y = wrap(promotion.title, 295, 62, '#ffffff', 2);
  y = wrap(promotion.description, y + 30, 30, '#ccccd0', 2);
  for (const service of catalog.filter(item => promotion.serviceIds.includes(item.id)).slice(0, 4)) {
    y = wrap(service.name, y + 50, 36, '#ffffff', 1);
    const price = promotion.mode === 'price' ? promotion.value : Math.round((service.suggestedAmount ?? 0) * (1 - promotion.value / 100));
    y = wrap(`De ${currency(service.suggestedAmount ?? 0)} por ${currency(price)}`, y + 5, 36, '#ff3a50', 1);
  }
  const days = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  wrap('Válida: ' + promotion.weekdays.map(day => days[day]).join(', '), 1190, 28, '#ffffff', 1);
  wrap(`${promotion.start || 'Sem data inicial'} a ${promotion.end || 'sem data final'}`, 1235, 24, '#ccccd0', 1);
  wrap('WR Lava Rápido · Estética Automotiva', 1300, 28, '#ffffff', 1);
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Não foi possível gerar a arte.');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = 'promocao-wr-lava-rapido.png'; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
