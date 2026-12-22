// Referencias (estudio): pegar un link, completar tags y clientes, y compartir el link privado de cada cliente.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, ImagePlus, Link2, LoaderCircle, Pencil, Plus, Trash2, X } from 'lucide-react';
import { cn, copyToClipboard } from './lib/utils';
import { Btn, ConfirmBtn, useToast } from './ui';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetBody, SheetFooter } from './easyui/sheet';
import { useStore } from './store';
import { CLIENTES, slug, hace } from './data';
import { analizarLink, NOMBRE_PLATAFORMA } from '../api/_lib/links';
import * as api from './refs/datos';
import type { Referencia, LinkCliente, Previa, Entradas } from './refs/datos';
import { Filtro, Grilla, Visor, useTags, type Ref } from './refs/Piezas';

const campo = 'w-full rounded-lg bg-surface-raised px-3 text-[16px] sm:text-[14px] outline-none focus:ring-2 focus:ring-[var(--accent-ring)] placeholder:text-text-subtle';
const SIN = '__sin';
type Borrador = { ref: Referencia | null; previa: Previa | null };

export default function Referencias() {
  const { recargar } = useStore();
  const toast = useToast();
  const [refs, setRefs] = useState<Referencia[] | null>(null);
  const [links, setLinks] = useState<LinkCliente[]>([]);
  const [entradas, setEntradas] = useState<Entradas[] | null>(null);
  const [error, setError] = useState('');
  const [cliente, setCliente] = useState('');
  const [tag, setTag] = useState('');
  const [abierta, setAbierta] = useState<string | null>(null);
  const [url, setUrl] = useState('');
  const [leyendo, setLeyendo] = useState(false);
  const [borrador, setBorrador] = useState<Borrador | null>(null);

  const traer = () => api.cargar().then((x) => { setRefs(x.refs); setLinks(x.links); setError(''); }).catch((e) => setError(e.message));
  useEffect(() => {
    traer();
    // las entradas se actualizan solas al volver a la pestaña
    const ver = () => { if (document.visibilityState === 'visible') api.entradas().then(setEntradas).catch(() => {}); };
    ver();
    document.addEventListener('visibilitychange', ver);
    return () => document.removeEventListener('visibilitychange', ver);
  }, []);

  const clientes = Object.values(CLIENTES).map((c) => ({ id: c.id, nombre: c.nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre));
  const nombre = (id: string) => clientes.find((c) => c.id === id)?.nombre;
  const todas = refs ?? [];
  const delCliente = useMemo(() => (!cliente ? todas : cliente === SIN ? todas.filter((r) => !r.clientes.length) : todas.filter((r) => r.clientes.includes(cliente))), [refs, cliente]);
  const tags = useTags(delCliente);
  const todosLosTags = useTags(todas).map((t) => t.id);
  const visibles = tag ? delCliente.filter((r) => r.tags.includes(tag)) : delCliente;
  useEffect(() => { if (tag && !tags.some((t) => t.id === tag)) setTag(''); }, [tags, tag]);

  const leer = async (texto: string) => {
    if (leyendo) return;
    const l = analizarLink(texto);
    if (!l) return toast('Eso no parece un link');
    const ya = (u: string) => todas.find((r) => r.url === u);
    const abrirRepetida = (r: Referencia) => { setUrl(''); setBorrador({ ref: r, previa: null }); toast('Ya la tenías cargada: la abrí para editar'); };
    const rep = ya(l.url);
    if (rep) return abrirRepetida(rep);
    setLeyendo(true);
    try {
      const p = await api.previsualizar(texto);
      const rep2 = ya(p.url);
      if (rep2) return abrirRepetida(rep2);
      if (!p.imagen) toast('No pude traer la portada: podés subir una captura');
      setBorrador({ ref: null, previa: p });
      setUrl('');
    } catch {
      // aunque la plataforma no conteste, se puede cargar a mano
      toast('No pude leer el link: completá los datos a mano');
      setBorrador({ ref: null, previa: { plataforma: l.plataforma, url: l.url, titulo: '', autor: '', tags: [], imagen: null } });
      setUrl('');
    } finally { setLeyendo(false); }
  };

  const guardada = (r: Referencia, nueva: boolean) => {
    setRefs((x) => (nueva ? [r, ...(x ?? [])] : (x ?? []).map((y) => (y.id === r.id ? r : y))));
    setBorrador(null);
    toast(nueva ? 'Referencia guardada' : 'Cambios guardados');
  };
  const borrar = async (r: Referencia) => {
    try { await api.borrar(r); setAbierta(null); setBorrador(null); setRefs((x) => (x ?? []).filter((y) => y.id !== r.id)); toast('Referencia borrada'); }
    catch { toast('No se pudo borrar'); }
  };
  const nuevoCliente = async (n: string) => {
    let clave = slug(n);
    while (CLIENTES[clave]) clave += '-2';
    const id = await api.crearCliente(clave, n);
    await recargar();
    return id;
  };

  return (
    <div>
      <p className="eyebrow">Biblioteca</p>
      <h1 className="h-display text-[clamp(34px,5vw,60px)] mt-2">Referencias</h1>

      <form onSubmit={(e) => { e.preventDefault(); leer(url); }} className="mt-7 flex items-center gap-2 h-14 pl-5 pr-2 rounded-full bg-surface border border-border focus-within:border-border-hover focus-within:shadow-[0_2px_12px_rgba(26,26,26,.06)] transition-shadow">
        <Link2 className="size-[18px] text-text-muted shrink-0" />
        <input
          id="ref-url" value={url} onChange={(e) => setUrl(e.target.value)} disabled={leyendo} inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false}
          onPaste={(e) => { const t = e.clipboardData.getData('text'); if (!url && analizarLink(t)) { e.preventDefault(); setUrl(t.trim()); leer(t); } }}
          aria-label="Link de la referencia" placeholder="Pegá el link de un reel, TikTok, YouTube…" className="flex-1 min-w-0 h-full bg-transparent text-[16px] outline-none placeholder:text-text-subtle"
        />
        <Btn type="submit" disabled={leyendo || !url.trim()} className="shrink-0">{leyendo ? <><LoaderCircle className="size-4 animate-spin" /><span className="hidden sm:inline">Buscando portada</span></> : <><Plus className="size-4" /><span className="hidden sm:inline">Agregar</span></>}</Btn>
      </form>

      <div className="mt-8 pt-5 border-t border-border space-y-2.5">
        <Filtro label="Cliente" valor={cliente} onChange={(v) => { setCliente(v); setTag(''); }} opciones={[
          { id: '', label: 'Todos', n: todas.length },
          ...clientes.map((c) => ({ id: c.id, label: c.nombre, n: todas.filter((r) => r.clientes.includes(c.id)).length || undefined })),
          ...(todas.some((r) => !r.clientes.length) ? [{ id: SIN, label: 'Sin asignar', n: todas.filter((r) => !r.clientes.length).length }] : []),
        ]} />
        {tags.length > 0 && <Filtro label="Tema" valor={tag} onChange={setTag} opciones={[{ id: '', label: 'Todos' }, ...tags]} />}
      </div>

      {cliente && cliente !== SIN && <LinkPrivado key={cliente} id={cliente} nombre={nombre(cliente) ?? ''} entradas={entradas ? entradas.find((e) => e.cliente_id === cliente) ?? null : undefined} link={links.find((l) => l.cliente_id === cliente)} onCambio={(l) => setLinks((x) => [...x.filter((y) => y.cliente_id !== l.cliente_id), l])} />}

      {!cliente && !!entradas?.length && (
        <section aria-label="Últimas entradas" className="mt-6 flex items-center sm:items-start gap-3 min-w-0">
          <span className="eyebrow shrink-0 w-[62px] sm:leading-5">Entraron</span>
          <div className="flex sm:flex-wrap gap-x-5 gap-y-1 min-w-0 overflow-x-auto [scrollbar-width:none]">
            {[...entradas].sort((a, b) => b.ultima.localeCompare(a.ultima)).slice(0, 6).map((e) => (
              <button key={e.cliente_id} onClick={() => { setCliente(e.cliente_id); setTag(''); }} className="shrink-0 text-[13px] whitespace-nowrap hover:underline underline-offset-2"><span className="font-medium">{nombre(e.cliente_id)}</span> <span className="text-text-muted">{hace(e.ultima)}</span></button>
            ))}
          </div>
        </section>
      )}

      <div className="mt-8">
        {error ? <p className="text-text-secondary">No pude cargar las referencias: {error} <button onClick={traer} className="underline underline-offset-2">Probar de nuevo</button></p>
          : !refs ? <LoaderCircle className="size-5 animate-spin text-text-muted" />
          : !visibles.length ? <p className="text-text-secondary">{cliente && cliente !== SIN ? `Todavía no hay referencias para ${nombre(cliente)}. Pegá un link arriba para sumar la primera.` : 'Todavía no hay referencias. Pegá un link arriba para sumar la primera.'}</p>
          : <Grilla refs={visibles} abrir={setAbierta} pie={(r) => {
              const cs = (r as Referencia).clientes.map(nombre).filter(Boolean);
              return !cliente && <p className="mt-0.5 text-[12px] text-text-subtle line-clamp-1">{cs.length ? cs.join(', ') : 'Sin asignar'}</p>;
            }} />}
      </div>

      <Visor refs={visibles as Ref[]} id={borrador ? null : abierta} ir={setAbierta} cerrar={() => setAbierta(null)} extra={(r) => (
        <div className="mt-6 pt-4 border-t border-border flex flex-wrap items-center gap-1.5">
          <Btn size="sm" variant="secondary" onClick={() => setBorrador({ ref: r as Referencia, previa: null })}><Pencil className="size-3.5" />Editar</Btn>
          <ConfirmBtn onConfirm={() => borrar(r as Referencia)}><Trash2 className="size-3.5" />Borrar</ConfirmBtn>
        </div>
      )} />

      <Sheet open={!!borrador} onOpenChange={(o) => { if (!o) setBorrador(null); }}>
        <SheetContent side="right" className="w-full max-w-[34rem]">
          {borrador && <Formulario key={borrador.ref?.id ?? borrador.previa?.url} r={borrador.ref} previa={borrador.previa} clientes={clientes} clienteInicial={cliente && cliente !== SIN ? cliente : ''} sugeridos={todosLosTags} onGuardada={guardada} onCancelar={() => setBorrador(null)} nuevoCliente={nuevoCliente} />}
        </SheetContent>
      </Sheet>
    </div>
  );
}

/* Link privado del cliente elegido */
function LinkPrivado({ id, nombre, link, entradas, onCambio }: { id: string; nombre: string; link?: LinkCliente; entradas?: Entradas | null; onCambio: (l: LinkCliente) => void }) {
  const toast = useToast();
  const [ocupado, setOcupado] = useState(false);
  const [detalle, setDetalle] = useState(false);
  const url = link ? api.urlDeLink(link.token) : '';
  const hacer = async (f: () => Promise<void>) => { setOcupado(true); try { await f(); } catch (e: any) { toast('No se pudo: ' + e.message); } finally { setOcupado(false); } };
  const copiar = async (u: string) => toast((await copyToClipboard(u)) ? `Link de ${nombre} copiado` : 'No se pudo copiar: seleccioná el link y copialo');
  const crear = () => hacer(async () => { const token = await api.linkNuevo(id); onCambio({ cliente_id: id, token, activo: true }); toast(link ? 'Link nuevo listo. El anterior ya no funciona.' : `Link de ${nombre} listo para copiar`); });

  return (
    <section aria-label="Link privado" className="mt-6 rounded-2xl bg-surface border border-border p-4 sm:px-5 flex flex-wrap items-center gap-x-4 gap-y-3">
      {!link ? (
        <>
          <p className="flex-1 min-w-[200px] text-text-secondary">{nombre} todavía no tiene su link privado.</p>
          <Btn size="sm" disabled={ocupado} onClick={crear}><Link2 className="size-3.5" />Crear link</Btn>
        </>
      ) : (
        <>
          <div className="flex-1 basis-[260px] min-w-0">
            <p className="flex items-center gap-2 text-[13px] font-medium"><span className={cn('size-[7px] rounded-full', link.activo ? 'bg-ok' : 'bg-text-subtle')} />{link.activo ? `Link privado de ${nombre}` : `Link de ${nombre} pausado: no lo puede abrir`}</p>
            <p className="mt-0.5 text-[12px] text-text-muted truncate select-all">{url}</p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {link.activo && <Btn size="sm" onClick={() => copiar(url)}><Copy className="size-3.5" />Copiar link</Btn>}
            {link.activo && <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 h-8 px-3.5 rounded-full bg-surface-raised hover:bg-border text-[12px] font-medium"><ExternalLink className="size-3.5" />Ver</a>}
            <Btn size="sm" variant="ghost" disabled={ocupado} onClick={() => hacer(async () => { await api.linkActivo(id, !link.activo); onCambio({ ...link, activo: !link.activo }); })}>{link.activo ? 'Pausar' : 'Activar'}</Btn>
            <ConfirmBtn confirmText="El anterior deja de andar. ¿Cambiar?" onConfirm={crear}>Cambiar link</ConfirmBtn>
          </div>
          {entradas !== undefined && (
            <div className="basis-full pt-3 border-t border-border text-[13px]">
              {!entradas ? <p className="text-text-muted">Todavía no lo abrió nadie.</p> : (
                <>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <p><span className="font-medium">Última entrada: {hace(entradas.ultima)}</span> <span className="text-text-muted">· {entradas.veces} {entradas.veces === 1 ? 'vez' : 'veces'} desde {entradas.dispositivos} {entradas.dispositivos === 1 ? 'dispositivo' : 'dispositivos'}</span></p>
                    {entradas.veces > 1 && <button onClick={() => setDetalle(!detalle)} aria-expanded={detalle} className="text-[12px] text-text-muted hover:text-text-primary underline underline-offset-2">{detalle ? 'Ocultar' : 'Ver entradas'}</button>}
                  </div>
                  {detalle && <ul className="mt-2 space-y-1 text-text-secondary">{entradas.recientes.map((x) => <li key={x.cuando}>{hace(x.cuando)} <span className="text-text-muted">· {x.celular ? 'celular' : 'computadora'}</span></li>)}</ul>}
                </>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function Formulario({ r, previa, clientes, clienteInicial, sugeridos, onGuardada, onCancelar, nuevoCliente }: {
  r: Referencia | null; previa: Previa | null; clientes: { id: string; nombre: string }[]; clienteInicial: string; sugeridos: string[];
  onGuardada: (r: Referencia, nueva: boolean) => void; onCancelar: () => void; nuevoCliente: (n: string) => Promise<string>;
}) {
  const toast = useToast();
  const base = r ?? previa!;
  const [titulo, setTitulo] = useState(base.titulo);
  const [nota, setNota] = useState(r?.nota ?? '');
  const [tags, setTags] = useState<string[]>(r?.tags ?? []);
  const [tag, setTag] = useState('');
  const [cs, setCs] = useState<string[]>(r?.clientes ?? (clienteInicial ? [clienteInicial] : []));
  const [imagen, setImagen] = useState<string | null>(previa?.imagen ?? null);
  const [sumando, setSumando] = useState(false);
  const [nuevo, setNuevo] = useState('');
  const [guardando, setGuardando] = useState(false);
  const archivo = useRef<HTMLInputElement>(null);
  const src = imagen ?? (r ? api.urlPortada(r.portada) : null);

  const limpiar = (t: string) => t.replace(/^#+/, '').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 40);
  const conTag = (lista: string[], t: string) => { const n = t.split(',').map(limpiar).filter(Boolean); return [...new Set([...lista, ...n])]; };
  const sumarTag = (t: string) => { setTags((x) => conTag(x, t)); setTag(''); };
  const ideas = [...new Set([...(previa?.tags ?? []), ...sugeridos])].filter((t) => !tags.includes(t) && (!tag || t.includes(limpiar(tag)))).slice(0, 12);

  const portada = async (f?: File | null) => { if (!f) return; try { setImagen(await api.aDataUrl(f)); } catch { toast('No pude leer esa imagen: probá con JPG o PNG'); } };
  const sumarCliente = async () => {
    const n = nuevo.trim();
    if (!n) return;
    const ya = clientes.find((c) => c.nombre.toLowerCase() === n.toLowerCase());
    setSumando(true);
    try { const id = ya?.id ?? (await nuevoCliente(n)); setCs((x) => [...new Set([...x, id])]); setNuevo(''); }
    catch (e: any) { toast('No se pudo crear el cliente: ' + e.message); }
    finally { setSumando(false); }
  };
  const guardar = async () => {
    setGuardando(true);
    try {
      const x = await api.guardar({ url: base.url, plataforma: base.plataforma, autor: base.autor, titulo: titulo.trim(), nota: nota.trim(), tags: conTag(tags, tag), clientes: cs }, r, imagen);
      onGuardada(x, !r);
    } catch (e: any) { toast('No se pudo guardar: ' + e.message); setGuardando(false); }
  };

  return (
    <form className="flex flex-col min-h-0 flex-1" onSubmit={(e) => { e.preventDefault(); guardar(); }} onPaste={(e) => { const f = [...e.clipboardData.files].find((x) => x.type.startsWith('image/')); if (f) { e.preventDefault(); portada(f); } }}>
      <SheetHeader><SheetTitle className="text-[20px] !font-bold">{r ? 'Editar referencia' : 'Nueva referencia'}</SheetTitle><SheetDescription className="truncate">{base.url.replace(/^https?:\/\/(www\.)?/, '')}</SheetDescription></SheetHeader>
      <SheetBody className="space-y-6 pb-6">
        <div className="flex gap-4">
          <button type="button" onClick={() => archivo.current?.click()} className="group relative w-[132px] shrink-0 aspect-[4/5] rounded-[4px] overflow-hidden bg-surface-raised text-text-muted" aria-label={src ? 'Cambiar portada' : 'Subir portada'}>
            {src ? <img src={src} alt="" className="size-full object-cover" /> : <span className="size-full grid place-content-center justify-items-center gap-2 text-[12px] px-3"><ImagePlus className="size-5" />Subir portada</span>}
            {src && <span className="absolute inset-x-0 bottom-0 py-1.5 text-[11px] font-medium text-white bg-black/50">Cambiar</span>}
          </button>
          <input ref={archivo} type="file" accept="image/*" className="hidden" onChange={(e) => { portada(e.target.files?.[0]); e.target.value = ''; }} />
          <div className="flex-1 min-w-0">
            <p className="text-[12px] text-text-muted">{NOMBRE_PLATAFORMA[base.plataforma]}{base.autor && ' · ' + base.autor}</p>
            <label htmlFor="ref-titulo" className="block font-medium text-[13px] mt-3 mb-1.5">Título</label>
            <textarea id="ref-titulo" rows={3} value={titulo} onChange={(e) => setTitulo(e.target.value.replace(/\n/g, ' '))} placeholder="Ej: Plano detalle del café" className={cn(campo, 'py-2.5 resize-none')} />
          </div>
        </div>

        <div>
          <label htmlFor="ref-tag" className="block font-medium text-[13px] mb-1.5">De qué trata</label>
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-surface-raised p-2 focus-within:ring-2 focus-within:ring-[var(--accent-ring)]">
            {tags.map((t) => <span key={t} className="inline-flex items-center gap-1 h-8 pl-3 pr-1 rounded-full bg-ink text-on-ink text-[12px] font-medium">{t}<button type="button" aria-label={'Sacar ' + t} onClick={() => setTags(tags.filter((x) => x !== t))} className="grid place-items-center size-6 rounded-full opacity-70 hover:opacity-100"><X className="size-3" /></button></span>)}
            <input id="ref-tag" value={tag} onChange={(e) => (e.target.value.endsWith(',') ? sumarTag(e.target.value) : setTag(e.target.value))} autoComplete="off" enterKeyHint="done"
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); sumarTag(tag); } if (e.key === 'Backspace' && !tag) setTags(tags.slice(0, -1)); }}
              placeholder={tags.length ? 'Otro tag' : 'Escribí un tag y Enter'} className="flex-1 min-w-[130px] h-8 px-1.5 bg-transparent text-[16px] sm:text-[14px] outline-none placeholder:text-text-subtle" />
          </div>
          {ideas.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{ideas.map((t) => <button key={t} type="button" onClick={() => sumarTag(t)} className="h-7 px-2.5 rounded-full border border-border text-[12px] text-text-secondary hover:border-border-hover hover:text-text-primary">+ {t}</button>)}</div>}
        </div>

        <fieldset>
          <legend className="font-medium text-[13px] mb-1.5">Para qué clientes</legend>
          <div className="flex flex-wrap gap-1.5">
            {clientes.map((c) => { const on = cs.includes(c.id); return <button key={c.id} type="button" aria-pressed={on} onClick={() => setCs(on ? cs.filter((x) => x !== c.id) : [...cs, c.id])} className={cn('inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-[13px] transition-colors', on ? 'bg-ink text-on-ink font-medium' : 'bg-surface-raised text-text-secondary hover:text-text-primary hover:bg-border')}>{on && <Check className="size-3.5" />}{c.nombre}</button>; })}
          </div>
          <div className="mt-2 flex gap-1.5">
            <input id="ref-cliente" aria-label="Cliente nuevo" value={nuevo} onChange={(e) => setNuevo(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); sumarCliente(); } }} placeholder="Otro cliente" className={cn(campo, 'h-9 !w-[180px]')} />
            <Btn type="button" size="sm" variant="secondary" className="!h-9" disabled={sumando || !nuevo.trim()} onClick={sumarCliente}><Plus className="size-3.5" />Sumar</Btn>
          </div>
        </fieldset>

        <div>
          <label htmlFor="ref-nota" className="block font-medium text-[13px] mb-1.5">Qué mirar <span className="font-normal text-text-muted">· lo ve el cliente</span></label>
          <textarea id="ref-nota" rows={4} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej: el ritmo de los cortes y cómo entra el producto" className={cn(campo, 'py-2.5')} />
        </div>
      </SheetBody>
      <SheetFooter style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom, 0px))' }}><Btn type="button" variant="ghost" onClick={onCancelar}>Cancelar</Btn><Btn type="submit" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</Btn></SheetFooter>
    </form>
  );
}
