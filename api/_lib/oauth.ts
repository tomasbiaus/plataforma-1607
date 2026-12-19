// Utilidades compartidas del OAuth del conector MCP
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';
import { createHash, randomBytes } from 'node:crypto';

export const db = createClient(process.env.VITE_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
export const anon = () => createClient(process.env.VITE_SUPABASE_URL!, process.env.VITE_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });

export const base = (req: VercelRequest) => `https://${req.headers['x-forwarded-host'] ?? req.headers.host}`;
export const huella = (s: string) => createHash('sha256').update(s).digest('hex');
export const azar = (n = 32) => randomBytes(n).toString('base64url');
export const s256 = (verifier: string) => createHash('sha256').update(verifier).digest('base64url');

export const ACCESO_SEG = 60 * 60;              // 1 hora
export const RENOVAR_SEG = 30 * 24 * 60 * 60;   // 30 días
export const CODIGO_SEG = 10 * 60;              // 10 minutos

/** Direcciones de retorno aceptadas: las de Claude y, para probar, localhost */
export const retornoPermitido = (u: string) => {
  if (u === 'https://claude.ai/api/mcp/auth_callback' || u === 'https://claude.com/api/mcp/auth_callback') return true;
  try { const x = new URL(u); return x.protocol === 'http:' && (x.hostname === 'localhost' || x.hostname === '127.0.0.1'); } catch { return false; }
};

export const cors = (res: VercelResponse) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Mcp-Protocol-Version, Mcp-Session-Id');
  res.setHeader('Access-Control-Expose-Headers', 'WWW-Authenticate, Mcp-Session-Id');
};

/** Cuerpo como objeto, venga en JSON o en formulario */
export const cuerpo = (req: VercelRequest): Record<string, any> => {
  const b = req.body;
  if (!b) return {};
  if (typeof b === 'string') { try { return JSON.parse(b); } catch { return Object.fromEntries(new URLSearchParams(b)); } }
  return b;
};

/** Emite un par de tokens nuevos (o rota uno existente) y devuelve la respuesta OAuth */
export async function emitirTokens(client_id: string, profile_id: string, scope: string | null, reemplaza?: string) {
  const acceso = 'oa_' + azar(32), renovar = 'or_' + azar(32);
  const ahora = Date.now();
  const fila = {
    client_id, profile_id, scope,
    acceso: huella(acceso), acceso_vence: new Date(ahora + ACCESO_SEG * 1000).toISOString(),
    renovar: huella(renovar), renovar_vence: new Date(ahora + RENOVAR_SEG * 1000).toISOString(),
  };
  const { error } = reemplaza
    ? await db.from('oauth_tokens').update(fila).eq('id', reemplaza)
    : await db.from('oauth_tokens').insert(fila);
  if (error) throw new Error(error.message);
  return { access_token: acceso, token_type: 'Bearer', expires_in: ACCESO_SEG, refresh_token: renovar, ...(scope ? { scope } : {}) };
}
