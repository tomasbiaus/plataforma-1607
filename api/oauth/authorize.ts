// Autorización (código con PKCE).
// GET: Claude manda al usuario acá; se valida y se lo lleva a la pantalla /autorizar de la plataforma.
// POST: la pantalla /autorizar manda la decisión con la sesión del usuario; se devuelve a dónde redirigir.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { db, anon, base, cors, cuerpo, azar, huella, CODIGO_SEG } from '../_lib/oauth.js';

type P = { response_type?: string; client_id?: string; redirect_uri?: string; code_challenge?: string; code_challenge_method?: string; state?: string; scope?: string; resource?: string };

const conParams = (u: string, p: Record<string, string | undefined>) => {
  const x = new URL(u);
  Object.entries(p).forEach(([k, v]) => v !== undefined && x.searchParams.set(k, v));
  return x.toString();
};

async function validar(p: P) {
  if (!p.client_id) return { fatal: 'Falta client_id' };
  const { data: c } = await db.from('oauth_clientes').select('client_id, nombre, redirect_uris').eq('client_id', p.client_id).maybeSingle();
  if (!c) return { fatal: 'Esta app no está registrada' };
  const redirect = p.redirect_uri ?? (c.redirect_uris.length === 1 ? c.redirect_uris[0] : undefined);
  if (!redirect || !c.redirect_uris.includes(redirect)) return { fatal: 'La dirección de retorno no coincide con la registrada' };
  if (p.response_type !== 'code') return { c, redirect, error: 'unsupported_response_type' };
  if (!p.code_challenge || (p.code_challenge_method ?? 'plain') !== 'S256') return { c, redirect, error: 'invalid_request', desc: 'Se requiere PKCE con S256' };
  return { c, redirect };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  cors(res);
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).end();
  const b = base(req);

  if (req.method === 'GET') {
    const p = req.query as P;
    const v = await validar(p);
    if ('fatal' in v && v.fatal) return res.status(400).setHeader('Content-Type', 'text/plain; charset=utf-8').send('No se puede autorizar: ' + v.fatal);
    if (v.error) return res.redirect(302, conParams(v.redirect!, { error: v.error, error_description: v.desc, state: p.state, iss: b }));
    const q = new URLSearchParams();
    (['response_type', 'client_id', 'redirect_uri', 'code_challenge', 'code_challenge_method', 'state', 'scope', 'resource'] as const).forEach((k) => p[k] && q.set(k, String(p[k])));
    if (!p.redirect_uri) q.set('redirect_uri', v.redirect!);
    q.set('app', v.c!.nombre ?? 'Una app');
    return res.redirect(302, `${b}/autorizar?${q}`);
  }

  if (req.method === 'POST') {
    const body = cuerpo(req);
    const p = body as P & { aprobar?: boolean };
    const v = await validar(p);
    if ('fatal' in v && v.fatal) return res.status(400).json({ error: v.fatal });
    if (v.error) return res.status(200).json({ redirect: conParams(v.redirect!, { error: v.error, error_description: v.desc, state: p.state, iss: b }) });
    if (!p.aprobar) return res.status(200).json({ redirect: conParams(v.redirect!, { error: 'access_denied', state: p.state, iss: b }) });

    // quién aprueba: la sesión de la plataforma
    const token = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
    const { data: u } = token ? await anon().auth.getUser(token) : { data: { user: null } };
    if (!u?.user) return res.status(401).json({ error: 'Tu sesión venció. Volvé a entrar.' });
    const { data: perfil } = await db.from('profiles').select('id, rol').eq('id', u.user.id).single();
    if (!perfil || !['admin', 'equipo'].includes(perfil.rol)) return res.status(403).json({ error: 'Solo el equipo del estudio puede conectar asistentes' });

    const code = 'oc_' + azar(32);
    const { error } = await db.from('oauth_codigos').insert({
      huella: huella(code), client_id: v.c!.client_id, profile_id: perfil.id, redirect_uri: v.redirect!,
      code_challenge: p.code_challenge!, scope: p.scope ?? null, vence: new Date(Date.now() + CODIGO_SEG * 1000).toISOString(),
    });
    if (error) return res.status(500).json({ error: 'No se pudo generar la autorización' });
    return res.status(200).json({ redirect: conParams(v.redirect!, { code, state: p.state, iss: b }) });
  }

  return res.status(405).json({ error: 'Método no permitido' });
}
