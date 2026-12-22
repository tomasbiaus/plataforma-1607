// Lo que ve el cliente en su link privado (/r/<token>). No necesita cuenta.
import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Logo, Btn } from '../ui';
import { verLink, registrarVisita, type Vista } from './datos';
import { Filtro, Grilla, Visor, useTags } from './Piezas';

export default function ReferenciasCliente({ token }: { token: string }) {
  const [v, setV] = useState<Vista | null>(null);
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'no' | 'error'>('cargando');
  const [tag, setTag] = useState('');
  const [abierta, setAbierta] = useState<string | null>(null);

  const cargar = () => { setEstado('cargando'); verLink(token).then((x) => { setV(x); setEstado(x ? 'ok' : 'no'); if (x) registrarVisita(token).catch(() => {}); }).catch(() => setEstado('error')); };
  useEffect(cargar, [token]);
  useEffect(() => { document.title = v ? `Referencias para ${v.cliente} · 1607` : 'Referencias · 1607'; }, [v]);

  const refs = v?.referencias ?? [];
  const tags = useTags(refs);
  const visibles = tag ? refs.filter((r) => r.tags.includes(tag)) : refs;

  if (estado !== 'ok') {
    return (
      <div className="min-h-[100dvh] grid place-items-center gutter text-center">
        {estado === 'cargando' ? <motion.span className="size-6 rounded-full border-2 border-border border-t-rojo" animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 0.8, ease: 'linear' }} /> : (
          <div className="max-w-[360px]">
            <Logo className="w-[84px] mx-auto mb-8" />
            <h1 className="text-[20px] font-bold tracking-[-0.02em]">{estado === 'no' ? 'Este link ya no está disponible' : 'No pudimos cargar las referencias'}</h1>
            <p className="mt-2 text-text-secondary">{estado === 'no' ? 'Pedile al estudio el link actualizado: hola@1607studio.com' : 'Revisá tu conexión y probá de nuevo.'}</p>
            {estado === 'error' && <Btn className="mt-6" onClick={cargar}>Probar de nuevo</Btn>}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] flex flex-col">
      <header className="gutter pt-6 pb-2 flex justify-center"><Logo className="w-[64px]" /></header>
      <main className="gutter lg:px-10 w-full max-w-[1400px] mx-auto flex-1 pt-12 sm:pt-20 pb-20">
        <p className="text-[15px] text-text-muted">{v!.cliente}</p>
        <h1 className="h-display text-[clamp(44px,8vw,96px)] mt-2">Referencias</h1>
        {tags.length > 0 && (
          <div className="mt-10 sm:mt-14 pt-5 border-t border-border">
            <Filtro label="Tema" opciones={[{ id: '', label: 'Todos' }, ...tags.map(({ id, label }) => ({ id, label }))]} valor={tag} onChange={setTag} />
          </div>
        )}
        {refs.length > 0 ? (
          <>
            <p className="mt-8 mb-5 text-[13px] text-text-muted tnum">{visibles.length} {visibles.length === 1 ? 'referencia' : 'referencias'}</p>
            <Grilla refs={visibles} abrir={setAbierta} />
          </>
        ) : <p className="mt-10 pt-6 border-t border-border text-text-secondary">Todavía no hay referencias cargadas. Cuando sumemos la primera, la vas a ver en este mismo link.</p>}
      </main>
      <footer className="gutter lg:px-10 w-full max-w-[1400px] mx-auto pb-8">
        <div className="pt-5 border-t border-border flex flex-wrap justify-between gap-x-6 gap-y-1 text-[13px] text-text-muted">
          <span>1607 Studio</span>
          <a href="mailto:hola@1607studio.com" className="hover:text-text-primary">hola@1607studio.com</a>
        </div>
      </footer>
      <Visor refs={visibles} id={abierta} ir={setAbierta} cerrar={() => setAbierta(null)} />
    </div>
  );
}
