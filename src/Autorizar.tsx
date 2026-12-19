import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ShieldCheck, AlertCircle, Check } from 'lucide-react';
import { motionTransitions } from './lib/motion-tokens';
import { supabase } from './lib/supabase';
import { Logo, TemaSwitch } from './ui';
import { useStore } from './store';
import { persona } from './data';

/* Pantalla de aprobación del conector (OAuth): "Claude quiere acceder a la plataforma como Tomás" */
export default function Autorizar() {
  const { sesion, salir } = useStore();
  const q = new URLSearchParams(location.search);
  const app = (q.get('app') || 'Una app').slice(0, 60);
  const quien = sesion?.tipo === 'estudio' ? persona(sesion.persona).nombre : null;
  const [enviando, setEnviando] = useState<'no' | 'si' | 'listo'>('no');
  const [error, setError] = useState<string | null>(null);

  const decidir = async (aprobar: boolean) => {
    setEnviando('si'); setError(null);
    const { data: s } = await supabase.auth.getSession();
    const body: Record<string, unknown> = { aprobar };
    ['response_type', 'client_id', 'redirect_uri', 'code_challenge', 'code_challenge_method', 'state', 'scope', 'resource'].forEach((k) => { const v = q.get(k); if (v) body[k] = v; });
    const r = await fetch('/api/oauth/authorize', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (s.session?.access_token ?? '') }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.redirect) { setEnviando('no'); return setError(j.error ?? 'No se pudo completar. Volvé a intentar desde el asistente.'); }
    setEnviando('listo');
    location.href = j.redirect;
  };

  return (
    <div className="relative min-h-[100dvh] gutter py-10 flex flex-col items-center justify-center">
      <TemaSwitch className="absolute top-4 right-4" />
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={motionTransitions.springSmooth}
        className="w-full max-w-[420px] rounded-2xl border border-border bg-surface p-6 sm:p-8 shadow-[0_20px_50px_-24px_rgba(26,26,26,.18)]">
        <div className="flex flex-col items-center text-center mb-6">
          <Logo className="w-[64px] mb-5" />
          <span className="grid place-items-center size-11 rounded-full bg-surface-raised mb-4"><ShieldCheck className="size-5" /></span>
          <h1 className="text-[20px] font-bold tracking-[-0.02em]">{app} quiere conectarse a la plataforma</h1>
          {quien
            ? <p className="text-[13px] text-text-muted mt-2">Va a actuar como <strong className="text-text-primary">{quien}</strong>, con tus mismos permisos.</p>
            : <p className="text-[13px] text-text-muted mt-2">Solo el equipo del estudio puede conectar asistentes.</p>}
        </div>

        {quien && (
          <ul className="space-y-2 mb-6 text-[13px]">
            {['Ver tus pedidos y los del equipo', 'Cargar pedidos nuevos', 'Cambiar el estado y agregar notas'].map((t) => (
              <li key={t} className="flex items-center gap-2"><Check className="size-4 text-ok-fg shrink-0" />{t}</li>
            ))}
          </ul>
        )}

        {error && <div className="mb-4 p-3 rounded-lg bg-err-bg text-err-fg text-[12px] flex gap-2"><AlertCircle className="size-4 shrink-0" />{error}</div>}

        {quien ? (
          <div className="flex gap-2">
            <button onClick={() => decidir(false)} disabled={enviando !== 'no'} className="flex-1 h-11 rounded-xl bg-surface-raised text-[14px] font-medium hover:bg-border disabled:opacity-60">Cancelar</button>
            <button onClick={() => decidir(true)} disabled={enviando !== 'no'} className="flex-1 h-11 rounded-xl bg-ink text-on-ink text-[14px] font-medium hover:bg-ink-hover disabled:opacity-60">{enviando === 'no' ? 'Aprobar' : 'Conectando…'}</button>
          </div>
        ) : (
          <button onClick={() => salir()} className="w-full h-11 rounded-xl bg-surface-raised text-[14px] font-medium">Entrar con otra cuenta</button>
        )}
        <p className="text-[11px] text-text-subtle text-center mt-4">Podés desconectarlo cuando quieras desde el asistente, o cambiando tu contraseña.</p>
      </motion.div>
    </div>
  );
}
