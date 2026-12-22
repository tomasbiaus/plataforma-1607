// Referencias: lectura y escritura en Supabase.
import { supabase } from '../lib/supabase';
import type { Plataforma } from '../../api/_lib/links';

export type Referencia = {
  id: string; url: string; plataforma: Plataforma; titulo: string; autor: string; nota: string;
  tags: string[]; portada: string | null; clientes: string[]; creado: string;
};
export type LinkCliente = { cliente_id: string; token: string; activo: boolean };
export type Entradas = { cliente_id: string; veces: number; dispositivos: number; ultima: string; recientes: { cuando: string; celular: boolean }[] };
export type Previa = { plataforma: Plataforma; url: string; titulo: string; autor: string; tags: string[]; imagen: string | null };
export type Vista = { cliente: string; referencias: Omit<Referencia, 'clientes'>[] };

const BUCKET = 'referencias';
const ok = <T,>(r: { data: T; error: any }) => { if (r.error) throw new Error(r.error.message); return r.data; };

export const urlPortada = (ruta: string | null) => (ruta ? supabase.storage.from(BUCKET).getPublicUrl(ruta).data.publicUrl : null);

export async function cargar(): Promise<{ refs: Referencia[]; links: LinkCliente[] }> {
  const [r, l] = await Promise.all([
    supabase.from('referencias').select('*').order('creado', { ascending: false }),
    supabase.from('referencias_links').select('cliente_id, token, activo'),
  ]);
  return { refs: ok(r) as Referencia[], links: ok(l) as LinkCliente[] };
}

export async function verLink(token: string): Promise<Vista | null> {
  return ok(await supabase.rpc('referencias_ver', { token_: token })) as Vista | null;
}

/** Quién abrió los links: un resumen por cliente */
export const entradas = async () => ok(await supabase.from('referencias_entradas').select('*')) as Entradas[];

/** Avisa que abrieron el link. Si falla, el cliente ni se entera. */
export async function registrarVisita(token: string) {
  let v = '';
  try { v = localStorage.getItem('1607-visitante') ?? ''; } catch { /* sin almacenamiento */ }
  if (!/^[0-9a-f-]{36}$/.test(v)) { v = crypto.randomUUID(); try { localStorage.setItem('1607-visitante', v); } catch { /* sin almacenamiento */ } }
  const celular = window.matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;
  await supabase.rpc('referencias_visita', { token_: token, visitante_: v, celular_: celular });
}

export async function previsualizar(url: string): Promise<Previa> {
  const { data } = await supabase.auth.getSession();
  const r = await fetch('/api/previa', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + data.session?.access_token }, body: JSON.stringify({ url }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? 'No pude leer ese link');
  return j;
}

/** Achica la imagen a 1080 px de ancho antes de guardarla */
async function achicar(src: string | Blob): Promise<Blob> {
  const url = typeof src === 'string' ? src : URL.createObjectURL(src);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, 1080 / img.naturalWidth);
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    const x = c.getContext('2d')!;
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((si, no) => c.toBlob((b) => (b ? si(b) : no(new Error('No pude leer la imagen'))), 'image/jpeg', 0.86));
  } finally { if (typeof src !== 'string') URL.revokeObjectURL(url); }
}
export const aDataUrl = async (f: Blob) => { const b = await achicar(f); return new Promise<string>((si) => { const l = new FileReader(); l.onload = () => si(l.result as string); l.readAsDataURL(b); }); };

export type Datos = Pick<Referencia, 'url' | 'plataforma' | 'titulo' | 'autor' | 'nota' | 'tags' | 'clientes'>;
/** imagen: portada nueva (data URL); undefined deja la que estaba */
export async function guardar(d: Datos, previa: Referencia | null, imagen?: string | null): Promise<Referencia> {
  const fila: any = { url: d.url, plataforma: d.plataforma, titulo: d.titulo, autor: d.autor, nota: d.nota, tags: d.tags, clientes: d.clientes };
  let subida: string | null = null;
  if (imagen) {
    subida = crypto.randomUUID() + '.jpg';
    ok(await supabase.storage.from(BUCKET).upload(subida, await achicar(imagen), { contentType: 'image/jpeg', cacheControl: '31536000' }));
    fila.portada = subida;
  }
  try {
    const q = previa ? supabase.from('referencias').update(fila).eq('id', previa.id) : supabase.from('referencias').insert(fila);
    const r = ok(await q.select('*').single()) as Referencia;
    if (subida && previa?.portada) await supabase.storage.from(BUCKET).remove([previa.portada]);
    return r;
  } catch (e) {
    if (subida) await supabase.storage.from(BUCKET).remove([subida]);
    throw e;
  }
}

export async function borrar(r: Referencia) {
  ok(await supabase.from('referencias').delete().eq('id', r.id).select('id').single());
  if (r.portada) await supabase.storage.from(BUCKET).remove([r.portada]);
}

export const linkNuevo = async (cliente: string) => ok(await supabase.rpc('referencias_link_nuevo', { cliente })) as string;
export const linkActivo = async (cliente: string, activo: boolean) => { ok(await supabase.rpc('referencias_link_activo', { cliente, activo_: activo })); };
export async function crearCliente(clave: string, nombre: string): Promise<string> {
  return (ok(await supabase.from('clientes').insert({ clave, nombre }).select('id').single()) as any).id;
}
export const urlDeLink = (token: string) => `${location.origin}/r/${token}`;
