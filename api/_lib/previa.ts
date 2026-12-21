// Busca la portada, el título y el autor de un link. Se identifica como el estudio y solo lee páginas públicas.
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { analizarLink, type Link } from './links.js';

const AGENTE = 'Estudio1607-Referencias/1.0 (+https://www.1607studio.com)';
const MAX_HTML = 3_000_000;
const MAX_IMG = 3_000_000; // la respuesta de Vercel no puede pasar los 4,5 MB

export type Previa = Pick<Link, 'plataforma' | 'url'> & { titulo: string; autor: string; tags: string[]; imagen: string | null };

/* ---------- pedidos seguros: nunca a direcciones internas ---------- */
const privada = (ip: string) =>
  /^(0|10|127)\./.test(ip) || /^169\.254\./.test(ip) || /^192\.168\./.test(ip) || /^172\.(1[6-9]|2\d|3[01])\./.test(ip)
  || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ip) || /^(22[4-9]|2[3-5]\d)\./.test(ip)
  || /^(::|f[cd]|fe[89ab]|ff)/i.test(ip);

async function permitido(u: URL) {
  if (!/^https?:$/.test(u.protocol) || u.port || u.username) return false;
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host)) return !privada(host);
  try {
    const ips = await lookup(host, { all: true });
    return ips.length > 0 && !ips.some((x) => privada(x.address));
  } catch { return false; }
}

async function traer(url: string, acepta: string, max: number): Promise<{ url: string; tipo: string; datos: Buffer } | null> {
  let actual = url;
  for (let salto = 0; salto < 6; salto++) {
    const u = new URL(actual);
    if (!(await permitido(u))) return null;
    const r = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(8000), headers: { 'User-Agent': AGENTE, Accept: acepta, 'Accept-Language': 'es-AR,es;q=0.9,en;q=0.7' } });
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { actual = new URL(r.headers.get('location')!, u).href; continue; }
    if (!r.ok || !r.body) return null;
    const partes: Uint8Array[] = [];
    let n = 0;
    for await (const p of r.body as any) {
      n += p.length;
      if (n > max) { if (acepta.startsWith('image')) return null; break; }
      partes.push(p);
    }
    return { url: actual, tipo: (r.headers.get('content-type') ?? '').split(';')[0].trim(), datos: Buffer.concat(partes) };
  }
  return null;
}
const seguro = <T>(p: Promise<T>) => p.catch(() => null);
const html = async (url: string) => { const r = await seguro(traer(url, 'text/html,*/*;q=0.5', MAX_HTML)); return r ? { url: r.url, texto: r.datos.toString('utf8') } : null; };
const json = async (url: string) => { const r = await seguro(traer(url, 'application/json', MAX_HTML)); try { return r ? JSON.parse(r.datos.toString('utf8')) : null; } catch { return null; } };

/* ---------- lectura ---------- */
const punto = (n: number) => { try { return String.fromCodePoint(n); } catch { return ''; } };
export const texto = (s = '') => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => punto(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => punto(+d))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');

function meta(h: string, nombre: string) {
  for (const t of h.match(/<meta\b[^>]*>/gi) ?? []) {
    if (!new RegExp(`(?:property|name)\\s*=\\s*["']${nombre}["']`, 'i').test(t)) continue;
    const c = t.match(/content\s*=\s*"([^"]*)"/i) ?? t.match(/content\s*=\s*'([^']*)'/i);
    if (c?.[1]) return texto(c[1]);
  }
  return '';
}
const deJson = (h: string, clave: string) => {
  const m = h.match(new RegExp(`"${clave}":("(?:[^"\\\\]|\\\\.)*")`));
  try { return m ? (JSON.parse(m[1]) as string) : ''; } catch { return ''; }
};

/** Primera línea del texto del posteo, sin hashtags, corta */
export function tituloDe(s: string) {
  const linea = s.split('\n').map((l) => l.replace(/#[\p{L}\p{N}_]+/gu, '').replace(/\s+/g, ' ').trim()).find(Boolean) ?? '';
  return linea.length > 90 ? linea.slice(0, 88).replace(/\s+\S*$/, '') + '…' : linea;
}
export const hashtags = (s: string) => [...new Set([...s.matchAll(/#([\p{L}\p{N}_]{3,24})/gu)].map((m) => m[1].toLowerCase()))].slice(0, 8);

export async function previsualizar(entrada: string): Promise<Previa | null> {
  let l = analizarLink(entrada);
  if (!l) return null;
  const directo = new URL(l.url);
  if (!(await permitido(directo))) return null;

  // links cortos (vm.tiktok.com, pin.it, instagram.com/share): seguirlos hasta el definitivo
  let pagina: { url: string; texto: string } | null = null;
  if (!l.id && l.plataforma !== 'web') {
    pagina = await html(l.url);
    const otro = pagina && analizarLink(pagina.url);
    if (otro?.id) l = otro;
  }

  let titulo = '', autor = '', cuerpo = '';
  const candidatas: string[] = [];

  if (l.plataforma === 'instagram' && l.id) {
    const e = await html(l.url + 'embed/captioned/');
    const h = e?.texto ?? '';
    const img = h.match(/<img class="EmbeddedMediaImage"[^>]*?\ssrc="([^"]+)"/)?.[1];
    if (img) candidatas.push(texto(img));
    candidatas.push(`https://www.instagram.com/p/${l.id}/media/?size=l`);
    autor = texto(h.match(/UsernameText">([^<]+)/)?.[1]);
    const cap = h.match(/class="Caption">([\s\S]*?)<div class="CaptionComments"/)?.[1] ?? h.match(/class="Caption">([\s\S]*?)<\/div>/)?.[1] ?? '';
    cuerpo = texto(cap.replace(/<a class="CaptionUsername"[\s\S]*?<\/a>/, '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')).trim();
    titulo = tituloDe(cuerpo);
  } else if (l.plataforma === 'youtube' && l.id) {
    const o = await json('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(l.url));
    titulo = o?.title ?? ''; autor = o?.author_name ?? '';
    cuerpo = titulo;
    if (l.formato === 'vertical') candidatas.push(`https://i.ytimg.com/vi/${l.id}/oardefault.jpg`);
    candidatas.push(`https://i.ytimg.com/vi/${l.id}/maxresdefault.jpg`, `https://i.ytimg.com/vi/${l.id}/hqdefault.jpg`);
  } else if (l.plataforma === 'vimeo' && l.id) {
    const o = await json('https://vimeo.com/api/oembed.json?width=1280&url=' + encodeURIComponent(l.url));
    titulo = o?.title ?? ''; autor = o?.author_name ?? '';
    if (o?.thumbnail_url) candidatas.push(o.thumbnail_url);
  }

  if (!candidatas.length || (!titulo && l.plataforma !== 'instagram')) {
    pagina ??= await html(l.url);
    const h = pagina?.texto ?? '';
    if (l.plataforma === 'tiktok') {
      autor = deJson(h, 'uniqueId') || l.url.match(/@([^/]+)/)?.[1] || '';
      const i = h.indexOf('"itemStruct"');
      cuerpo = i >= 0 ? deJson(h.slice(i), 'desc') : '';
      titulo = tituloDe(cuerpo);
      const v = i >= 0 ? h.slice(i) : h;
      candidatas.push(deJson(v, 'originCover'), deJson(v, 'cover'));
    }
    titulo ||= tituloDe(meta(h, 'og:title') || texto(h.match(/<title[^>]*>([^<]+)/i)?.[1]).trim());
    autor ||= l.plataforma === 'web' ? meta(h, 'og:site_name') || new URL(l.url).hostname.replace(/^www\./, '') : '';
    const og = meta(h, 'og:image') || meta(h, 'og:image:url') || meta(h, 'twitter:image');
    if (og) { try { candidatas.push(new URL(og, pagina!.url).href); } catch { /* imagen mal escrita */ } }
  }

  let imagen: string | null = null;
  for (const c of candidatas.filter(Boolean)) {
    const r = await seguro(traer(c, 'image/webp,image/jpeg,image/png', MAX_IMG));
    if (r && /^image\/(jpeg|png|webp|gif|avif)$/.test(r.tipo) && r.datos.length > 1500) { imagen = `data:${r.tipo};base64,${r.datos.toString('base64')}`; break; }
  }
  return { plataforma: l.plataforma, url: l.url, titulo, autor, tags: hashtags(cuerpo), imagen };
}
