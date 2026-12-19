// Token: canjea el código (verificando PKCE) o renueva con el refresh token (rotándolo)
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { db, cors, cuerpo, huella, s256, emitirTokens } from '../_lib/oauth.js';

const mal = (res: VercelResponse, error: string, error_description: string, status = 400) => res.status(status).json({ error, error_description });

async function equipo(profile_id: string) {
  const { data } = await db.from('profiles').select('rol').eq('id', profile_id).maybeSingle();
  return !!data && ['admin', 'equipo'].includes(data.rol);
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  cors(res);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return mal(res, 'invalid_request', 'Usá POST', 405);
  const b = cuerpo(req);

  if (b.grant_type === 'authorization_code') {
    if (!b.code || !b.code_verifier || !b.client_id) return mal(res, 'invalid_request', 'Faltan code, code_verifier o client_id');
    const h = huella(String(b.code));
    const { data: c } = await db.from('oauth_codigos').select('*').eq('huella', h).maybeSingle();
    // un código se usa una sola vez: se borra ni bien se lee
    if (c) await db.from('oauth_codigos').delete().eq('huella', h);
    if (!c || new Date(c.vence).getTime() < Date.now()) return mal(res, 'invalid_grant', 'El código no es válido o venció');
    if (c.client_id !== b.client_id) return mal(res, 'invalid_grant', 'El código es de otra app');
    if (b.redirect_uri && b.redirect_uri !== c.redirect_uri) return mal(res, 'invalid_grant', 'La dirección de retorno no coincide');
    if (s256(String(b.code_verifier)) !== c.code_challenge) return mal(res, 'invalid_grant', 'PKCE inválido');
    if (!(await equipo(c.profile_id))) return mal(res, 'invalid_grant', 'Ese usuario ya no tiene acceso');
    try { return res.status(200).json(await emitirTokens(c.client_id, c.profile_id, c.scope)); }
    catch { return mal(res, 'server_error', 'No se pudo emitir el token', 500); }
  }

  if (b.grant_type === 'refresh_token') {
    if (!b.refresh_token) return mal(res, 'invalid_request', 'Falta refresh_token');
    const { data: t } = await db.from('oauth_tokens').select('id, client_id, profile_id, scope, renovar_vence').eq('renovar', huella(String(b.refresh_token))).maybeSingle();
    if (!t || new Date(t.renovar_vence).getTime() < Date.now()) return mal(res, 'invalid_grant', 'El token de renovación no es válido o venció');
    if (b.client_id && b.client_id !== t.client_id) return mal(res, 'invalid_grant', 'El token es de otra app');
    if (!(await equipo(t.profile_id))) { await db.from('oauth_tokens').delete().eq('id', t.id); return mal(res, 'invalid_grant', 'Ese usuario ya no tiene acceso'); }
    try { return res.status(200).json(await emitirTokens(t.client_id, t.profile_id, t.scope, t.id)); }
    catch { return mal(res, 'server_error', 'No se pudo renovar el token', 500); }
  }

  return mal(res, 'unsupported_grant_type', 'Solo authorization_code y refresh_token');
}
