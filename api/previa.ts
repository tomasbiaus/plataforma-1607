// Vista previa de un link para cargarlo en Referencias. Solo el equipo.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';
import { previsualizar } from './_lib/previa.js';

const url = process.env.VITE_SUPABASE_URL!;
const anon = process.env.VITE_SUPABASE_ANON_KEY!;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });
  if (!url || !anon) return res.status(500).json({ error: 'Faltan variables de entorno en Vercel' });

  const token = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Sin sesión' });
  const sb = createClient(url, anon, { auth: { persistSession: false }, global: { headers: { Authorization: 'Bearer ' + token } } });
  const { data: quien, error } = await sb.auth.getUser(token);
  if (error || !quien.user) return res.status(401).json({ error: 'Sesión inválida' });
  const { data: perfil } = await sb.from('profiles').select('rol').eq('id', quien.user.id).single();
  if (!['admin', 'equipo'].includes(perfil?.rol)) return res.status(403).json({ error: 'Solo para el equipo' });

  const link = req.body?.url;
  if (typeof link !== 'string' || link.length > 2000) return res.status(400).json({ error: 'Falta el link' });
  const previa = await previsualizar(link).catch(() => null);
  if (!previa) return res.status(400).json({ error: 'No pude leer ese link' });
  return res.status(200).json(previa);
}
