// Reconoce de qué plataforma es un link y cómo se reproduce. Lo usan la pantalla y /api/previa.
export type Plataforma = 'instagram' | 'tiktok' | 'youtube' | 'vimeo' | 'pinterest' | 'web';
export type Link = {
  plataforma: Plataforma;
  url: string;            // limpio, sin parámetros de seguimiento
  id?: string;
  embed?: string;         // reproductor oficial, si la plataforma lo permite
  formato: 'vertical' | 'horizontal' | 'instagram';
};

export const NOMBRE_PLATAFORMA: Record<Plataforma, string> = {
  instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', vimeo: 'Vimeo', pinterest: 'Pinterest', web: 'Web',
};

const es = (host: string, dominio: string) => host === dominio || host.endsWith('.' + dominio);

/** null si no es un link http(s) válido */
export function analizarLink(texto: string): Link | null {
  const m = texto.trim().match(/https?:\/\/[^\s<>"']+/i);
  const crudo = m ? m[0] : /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(texto.trim()) ? 'https://' + texto.trim() : null;
  if (!crudo) return null;
  let u: URL;
  try { u = new URL(crudo); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const ruta = u.pathname;

  if (es(host, 'instagram.com')) {
    const x = ruta.match(/\/(reels?|p|tv)\/([A-Za-z0-9_-]{5,})/);
    if (x) {
      const tipo = x[1].startsWith('reel') ? 'reel' : 'p';
      const url = `https://www.instagram.com/${tipo}/${x[2]}/`;
      return { plataforma: 'instagram', url, id: x[2], embed: url + 'embed/', formato: 'instagram' };
    }
    return { plataforma: 'instagram', url: u.origin + ruta, formato: 'vertical' };
  }
  if (es(host, 'tiktok.com')) {
    const x = ruta.match(/\/(@[^/]+)\/(?:video|photo)\/(\d+)/);
    if (x) return { plataforma: 'tiktok', url: `https://www.tiktok.com/${x[1]}/video/${x[2]}`, id: x[2], embed: `https://www.tiktok.com/player/v1/${x[2]}?autoplay=1&rel=0&description=0`, formato: 'vertical' };
    return { plataforma: 'tiktok', url: u.origin + ruta, formato: 'vertical' };
  }
  if (es(host, 'youtube.com') || host === 'youtu.be') {
    const corto = ruta.match(/^\/shorts\/([\w-]{11})/);
    const id = corto?.[1] ?? (host === 'youtu.be' ? ruta.slice(1, 12) : u.searchParams.get('v') ?? ruta.match(/^\/(?:embed|live)\/([\w-]{11})/)?.[1]);
    if (id && /^[\w-]{11}$/.test(id)) {
      return { plataforma: 'youtube', url: corto ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}`, id, embed: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1`, formato: corto ? 'vertical' : 'horizontal' };
    }
    return { plataforma: 'youtube', url: u.href, formato: 'horizontal' };
  }
  if (es(host, 'vimeo.com')) {
    const x = ruta.match(/\/(\d{6,})(?:\/([0-9a-f]{6,}))?/);
    if (x) return { plataforma: 'vimeo', url: `https://vimeo.com/${x[1]}${x[2] ? '/' + x[2] : ''}`, id: x[1], embed: `https://player.vimeo.com/video/${x[1]}?autoplay=1${x[2] ? '&h=' + x[2] : ''}`, formato: 'horizontal' };
    return { plataforma: 'vimeo', url: u.href, formato: 'horizontal' };
  }
  if (host === 'pin.it' || /(^|\.)pinterest\.[a-z.]+$/.test(host)) {
    const x = ruta.match(/\/pin\/(?:[^/]*--)?(\d+)/);
    return { plataforma: 'pinterest', url: x ? `https://www.pinterest.com/pin/${x[1]}/` : u.origin + ruta, id: x?.[1], formato: 'vertical' };
  }
  [...u.searchParams.keys()].filter((k) => /^(utm_|fbclid|gclid|igsh)/.test(k)).forEach((k) => u.searchParams.delete(k));
  return { plataforma: 'web', url: u.href, formato: 'horizontal' };
}
