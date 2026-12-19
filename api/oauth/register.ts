// Registro dinámico de clientes (RFC 7591)
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { db, cors, cuerpo, azar, retornoPermitido } from '../_lib/oauth.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  cors(res);
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'invalid_request', error_description: 'Usá POST' });
  const b = cuerpo(req);
  const uris: string[] = Array.isArray(b.redirect_uris) ? b.redirect_uris.map(String) : [];
  if (!uris.length) return res.status(400).json({ error: 'invalid_redirect_uri', error_description: 'Falta redirect_uris' });
  const malas = uris.filter((u) => !retornoPermitido(u));
  if (malas.length) return res.status(400).json({ error: 'invalid_redirect_uri', error_description: 'Dirección de retorno no permitida: ' + malas.join(', ') });
  if (b.token_endpoint_auth_method && b.token_endpoint_auth_method !== 'none')
    return res.status(400).json({ error: 'invalid_client_metadata', error_description: 'Solo se admite token_endpoint_auth_method "none" (cliente público con PKCE)' });
  const client_id = 'c_' + azar(18);
  const nombre = String(b.client_name ?? '').slice(0, 80) || null;
  const { error } = await db.from('oauth_clientes').insert({ client_id, nombre, redirect_uris: uris });
  if (error) return res.status(500).json({ error: 'server_error' });
  return res.status(201).json({
    client_id,
    client_id_issued_at: Math.floor(Date.now() / 1000),
    client_name: nombre ?? undefined,
    redirect_uris: uris,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
  });
}
