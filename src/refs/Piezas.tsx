// Piezas compartidas por la vista del estudio y el link del cliente. Misma estética que "Trabajos" en la web.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowLeft, ArrowRight, ArrowUpRight, Play, X } from 'lucide-react';
import { cn } from '../lib/utils';
import { motionTransitions } from '../lib/motion-tokens';
import { analizarLink, NOMBRE_PLATAFORMA } from '../../api/_lib/links';
import { urlPortada, type Referencia } from './datos';

export type Ref = Omit<Referencia, 'clientes'>;
const VIDEO = ['instagram', 'tiktok', 'youtube', 'vimeo'];
export const tituloRef = (r: Ref) => r.titulo || (r.autor ? r.autor : 'Referencia de ' + NOMBRE_PLATAFORMA[r.plataforma]);

/* Fila de filtros de la web: etiqueta en mayúsculas + cápsulas, la activa en negro */
export function Filtro({ label, opciones, valor, onChange }: { label: string; opciones: { id: string; label: string; n?: number }[]; valor: string; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center sm:items-start gap-3 min-w-0">
      <span className="eyebrow shrink-0 w-[62px] sm:h-8 sm:leading-8">{label}</span>
      <div role="group" aria-label={label} className="flex sm:flex-wrap gap-1.5 overflow-x-auto sm:overflow-visible [scrollbar-width:none] [&::-webkit-scrollbar]:hidden -mr-4 pr-4 sm:mr-0 sm:pr-0 py-0.5">
        {opciones.map((o) => {
          const on = o.id === valor;
          return (
            <button key={o.id} aria-pressed={on} onClick={() => onChange(o.id)} className={cn('h-9 sm:h-8 px-3.5 rounded-full text-[13px] whitespace-nowrap shrink-0 transition-colors', on ? 'bg-ink text-on-ink font-medium' : 'bg-surface-raised text-text-secondary hover:text-text-primary hover:bg-border')}>
              {o.label}{o.n !== undefined && <span className={cn('tnum ml-1.5 text-[11px]', on ? 'opacity-60' : 'text-text-muted')}>{o.n}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function useTags(refs: Ref[]) {
  return useMemo(() => {
    const n = new Map<string, number>();
    refs.forEach((r) => r.tags.forEach((t) => n.set(t, (n.get(t) ?? 0) + 1)));
    return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([id, c]) => ({ id, label: id, n: c }));
  }, [refs]);
}

export function Portada({ r, className }: { r: Ref; className?: string }) {
  const [rota, setRota] = useState(false);
  const src = urlPortada(r.portada);
  useEffect(() => setRota(false), [src]);
  if (src && !rota) return <img src={src} alt="" loading="lazy" onError={() => setRota(true)} className={cn('block w-full h-full object-cover', className)} />;
  return (
    <span className={cn('flex w-full h-full items-end p-4 bg-[#1A1A1A] text-[#FAFAF6]', className)}>
      <span className="h-display text-[clamp(18px,2.2vw,28px)] !leading-[1.05] line-clamp-4 break-words">{tituloRef(r)}</span>
    </span>
  );
}

export function Grilla({ refs, abrir, pie }: { refs: Ref[]; abrir: (id: string) => void; pie?: (r: Ref) => React.ReactNode }) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-3 gap-y-7 sm:gap-x-5 sm:gap-y-9">
      {refs.map((r) => (
        <article key={r.id} className="min-w-0">
          <button onClick={() => abrir(r.id)} aria-label={'Ver ' + tituloRef(r)} className="group relative block w-full aspect-[4/5] overflow-hidden rounded-[4px] bg-surface-raised">
            <span className="block size-full transition-transform duration-700 ease-out group-hover:scale-[1.035]"><Portada r={r} /></span>
            {VIDEO.includes(r.plataforma) && (
              <span className="absolute right-2.5 top-2.5 grid place-items-center size-8 rounded-full bg-black/45 text-white backdrop-blur-md transition-opacity group-hover:opacity-0"><Play className="size-3.5 translate-x-px" fill="currentColor" strokeWidth={0} /></span>
            )}
            <span className="absolute inset-0 hidden sm:grid place-items-center bg-black/0 group-hover:bg-black/20 transition-colors duration-300">
              <span className="inline-flex items-center gap-2 h-9 px-4 rounded-full bg-[#FAFAF6] text-[#1A1A1A] text-[13px] font-medium opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition duration-300">
                <span className="size-[7px] rounded-full bg-[#C74227]" />Ver referencia
              </span>
            </span>
          </button>
          <div className="mt-2.5 flex flex-wrap sm:flex-nowrap items-baseline justify-between gap-x-3">
            <h3 className="font-bold text-[13px] sm:text-[14px] tracking-[-0.01em] leading-snug line-clamp-2 min-w-0 break-words">{tituloRef(r)}</h3>
            <span className="text-[12px] text-text-muted shrink-0">{NOMBRE_PLATAFORMA[r.plataforma]}</span>
          </div>
          {r.tags.length > 0 && <p className="mt-1 text-[12px] text-text-muted line-clamp-1">{r.tags.join(' · ')}</p>}
          {pie?.(r)}
        </article>
      ))}
    </div>
  );
}

/* Reproductor oficial de cada plataforma, con la portada mientras carga */
function Reproductor({ r }: { r: Ref }) {
  const l = useMemo(() => analizarLink(r.url), [r.url]);
  const marco = useRef<HTMLIFrameElement>(null);
  const [cargo, setCargo] = useState(false);
  const [alto, setAlto] = useState<number | null>(null);

  // Instagram avisa cuánto mide cada publicación
  useEffect(() => {
    if (l?.plataforma !== 'instagram') return;
    const f = (e: MessageEvent) => {
      if (e.origin !== 'https://www.instagram.com' || e.source !== marco.current?.contentWindow) return;
      try { const d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; if (d?.type === 'MEASURE' && d.details?.height > 100) setAlto(d.details.height); } catch { /* otro mensaje */ }
    };
    window.addEventListener('message', f);
    return () => window.removeEventListener('message', f);
  }, [l]);

  if (!l?.embed) {
    return (
      <a href={r.url} target="_blank" rel="noreferrer" className="block w-full max-w-[520px] overflow-hidden rounded-[4px] bg-surface-raised">
        {r.portada ? <img src={urlPortada(r.portada)!} alt="" className="block w-full max-h-[78dvh] object-contain" /> : <span className="block aspect-[4/5]"><Portada r={r} /></span>}
      </a>
    );
  }
  const caja = l.formato === 'horizontal' ? 'w-full max-w-[960px] aspect-video' : l.formato === 'vertical' ? 'aspect-[9/16] w-[min(100%,calc(80dvh*9/16))] min-w-[min(100%,280px)]' : 'w-full max-w-[400px]';
  return (
    <div className={cn('relative overflow-hidden rounded-[4px]', l.plataforma === 'instagram' ? 'bg-white' : 'bg-black', caja)} style={l.formato === 'instagram' ? { height: alto ?? 700 } : undefined}>
      <iframe ref={marco} key={r.id} src={l.embed} title={tituloRef(r)} onLoad={() => setCargo(true)} className="absolute inset-0 size-full border-0" allow="autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-write" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
      <AnimatePresence>
        {!cargo && (
          <motion.div exit={{ opacity: 0 }} className="absolute inset-0 pointer-events-none">
            <Portada r={r} />
            <span className="absolute inset-0 grid place-items-center bg-black/25"><motion.span className="size-7 rounded-full border-2 border-white/40 border-t-white" animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 0.8, ease: 'linear' }} /></span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* Pantalla completa: la referencia a la izquierda y qué mirar a la derecha */
export function Visor({ refs, id, ir, cerrar, extra }: { refs: Ref[]; id: string | null; ir: (id: string) => void; cerrar: () => void; extra?: (r: Ref) => React.ReactNode }) {
  const i = refs.findIndex((r) => r.id === id);
  const r = i >= 0 ? refs[i] : null;
  const panel = useRef<HTMLDivElement>(null);
  const abierto = !!r;
  const mover = (d: number) => { const n = refs[i + d]; if (n) ir(n.id); };
  const act = useRef({ mover, cerrar });
  act.current = { mover, cerrar };

  useEffect(() => {
    if (!abierto) return;
    const antes = document.activeElement as HTMLElement | null;
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    panel.current?.focus({ preventScroll: true });
    const f = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input,textarea')) return;
      if (e.key === 'Escape') act.current.cerrar();
      if (e.key === 'ArrowRight') act.current.mover(1);
      if (e.key === 'ArrowLeft') act.current.mover(-1);
      if (e.key === 'Tab') {
        const n = [...(panel.current?.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),iframe') ?? [])];
        if (!n.length) return;
        const a = document.activeElement;
        if (e.shiftKey && (a === n[0] || a === panel.current)) { e.preventDefault(); n[n.length - 1].focus(); }
        else if (!e.shiftKey && a === n[n.length - 1]) { e.preventDefault(); n[0].focus(); }
      }
    };
    document.addEventListener('keydown', f);
    return () => { document.body.style.overflow = overflow; document.removeEventListener('keydown', f); antes?.focus?.({ preventScroll: true }); };
  }, [abierto]);
  useEffect(() => { panel.current?.scrollTo(0, 0); }, [id]);

  const redondo = 'grid place-items-center size-11 rounded-full glass text-text-primary disabled:opacity-30 transition-opacity';
  return createPortal(
    <AnimatePresence>
      {r && (
        <motion.div ref={panel} key="visor" role="dialog" aria-modal="true" aria-label={tituloRef(r)} tabIndex={-1} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-[var(--bg)] outline-none">
          <div className="sticky top-0 z-10 gutter flex items-center justify-between h-16 pointer-events-none [&>*]:pointer-events-auto" style={{ marginTop: 'env(safe-area-inset-top, 0px)' }}>
            <span className="glass tnum h-9 px-3.5 rounded-full inline-flex items-center text-[13px] text-text-secondary">{i + 1} de {refs.length}</span>
            <span className="flex gap-1.5">
              <button className={redondo} disabled={i === 0} onClick={() => mover(-1)} aria-label="Referencia anterior"><ArrowLeft className="size-[18px]" /></button>
              <button className={redondo} disabled={i === refs.length - 1} onClick={() => mover(1)} aria-label="Referencia siguiente"><ArrowRight className="size-[18px]" /></button>
              <button className={cn(redondo, 'ml-1.5')} onClick={cerrar} aria-label="Cerrar"><X className="size-[18px]" /></button>
            </span>
          </div>
          <motion.div key={r.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={motionTransitions.springGentle} className="gutter lg:px-10 pb-14 max-w-[1400px] mx-auto grid lg:grid-cols-[minmax(0,1fr)_340px] gap-7 lg:gap-14 lg:min-h-[calc(100dvh-64px)] lg:items-center">
            <div className="flex justify-center min-w-0"><Reproductor r={r} /></div>
            <div className="min-w-0 lg:self-center">
              <p className="eyebrow">{NOMBRE_PLATAFORMA[r.plataforma]}{r.autor && <span className="normal-case tracking-normal"> · {['instagram', 'tiktok'].includes(r.plataforma) ? '@' + r.autor.replace(/^@/, '') : r.autor}</span>}</p>
              <h2 className="h-display text-[clamp(26px,3vw,38px)] !leading-[1.04] mt-2.5 break-words">{tituloRef(r)}</h2>
              {r.nota && (
                <div className="mt-6 pt-4 border-t border-border">
                  <p className="eyebrow mb-2">Qué mirar</p>
                  <p className="text-[15px] leading-relaxed text-text-secondary whitespace-pre-wrap break-words">{r.nota}</p>
                </div>
              )}
              {r.tags.length > 0 && (
                <div className="mt-6 pt-4 border-t border-border flex flex-wrap gap-1.5">
                  {r.tags.map((t) => <span key={t} className="h-7 px-3 rounded-full bg-surface-raised text-[12px] text-text-secondary inline-flex items-center">{t}</span>)}
                </div>
              )}
              <a href={r.url} target="_blank" rel="noreferrer" className="mt-7 inline-flex items-center gap-2 h-11 px-5 rounded-full bg-ink text-on-ink text-[13px] font-medium hover:bg-ink-hover transition-colors">Abrir {r.plataforma === 'web' ? 'el link' : 'en ' + NOMBRE_PLATAFORMA[r.plataforma]} <ArrowUpRight className="size-4" /></a>
              {extra?.(r)}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
