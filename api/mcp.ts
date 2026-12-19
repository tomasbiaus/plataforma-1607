// Conector MCP de la plataforma 1607: para que un asistente de IA (Instinct, Claude, etc.)
// lea y cargue pedidos en tu nombre. Se autentica con una clave personal ("Mi cuenta" → Conectar un asistente).
// Protocolo: MCP "Streamable HTTP" con respuestas JSON (POST /api/mcp).
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';

const url = process.env.VITE_SUPABASE_URL!;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const db = createClient(url, service, { auth: { persistSession: false } });

const ESTADOS: Record<string, string> = { pendiente: 'Sin empezar', curso: 'En curso', hecha: 'Hecho' };
const ESTADO_DE: Record<string, string> = { 'sin empezar': 'pendiente', pendiente: 'pendiente', 'en curso': 'curso', curso: 'curso', hecho: 'hecha', hecha: 'hecha', terminado: 'hecha' };
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

type Yo = { id: string; nombre: string; admin: boolean };

const TOOLS = [
  {
    name: 'listar_pedidos',
    description: 'Lista los pedidos (tareas) del estudio 1607 que no están archivados. Por defecto, los que no están hechos. Se puede filtrar por responsable, cliente, estado o solo los trabados (2+ días hábiles sin cambiar de estado).',
    inputSchema: { type: 'object', properties: {
      responsable: { type: 'string', description: 'Nombre de la persona, o "yo" para los míos' },
      cliente: { type: 'string', description: 'Nombre (o parte) del cliente' },
      estado: { type: 'string', enum: ['sin empezar', 'en curso', 'hecho', 'todos'], description: 'Por defecto: los que no están hechos' },
      solo_trabados: { type: 'boolean' },
    } },
  },
  {
    name: 'ver_pedido',
    description: 'Muestra un pedido completo: notas, checklist, links, archivos y responsables.',
    inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'id del pedido (lo da listar_pedidos)' } }, required: ['id'] },
  },
  {
    name: 'crear_pedido',
    description: 'Carga un pedido nuevo en la plataforma. Le avisa al responsable.',
    inputSchema: { type: 'object', properties: {
      titulo: { type: 'string' },
      cliente: { type: 'string', description: 'Nombre del cliente tal como está en la plataforma (usar listar_clientes si hay dudas)' },
      responsable: { type: 'string', description: 'Nombre de la persona del equipo, o "yo". Por defecto: yo' },
      notas: { type: 'string', description: 'El texto del pedido: qué hay que hacer, formato, textos' },
      prioridad: { type: 'string', enum: ['alta', 'media', 'baja'] },
      fecha: { type: 'string', description: 'Fecha de entrega, AAAA-MM-DD' },
      privado: { type: 'boolean', description: 'Solo lo ve el admin. Solo para el admin' },
    }, required: ['titulo', 'cliente'] },
  },
  {
    name: 'cambiar_estado',
    description: 'Cambia el estado de un pedido: sin empezar, en curso o hecho.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, estado: { type: 'string', enum: ['sin empezar', 'en curso', 'hecho'] } }, required: ['id', 'estado'] },
  },
  {
    name: 'agregar_nota',
    description: 'Agrega texto al final de las notas de un pedido.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, texto: { type: 'string' } }, required: ['id', 'texto'] },
  },
  {
    name: 'listar_clientes',
    description: 'Lista los clientes y las personas del equipo, para usar sus nombres exactos.',
    inputSchema: { type: 'object', properties: {} },
  },
];

async function quien(req: VercelRequest): Promise<Yo | null> {
  const clave = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '').trim() || String(req.query.key ?? '');
  if (!clave) return null;
  const huella = createHash('sha256').update(clave).digest('hex');
  let profile_id: string | null = null;
  // 1) token OAuth (conector de Claude)
  const { data: tok } = await db.from('oauth_tokens').select('id, profile_id, acceso_vence').eq('acceso', huella).maybeSingle();
  if (tok && new Date(tok.acceso_vence).getTime() > Date.now()) {
    profile_id = tok.profile_id;
    db.from('oauth_tokens').update({ ultimo_uso: new Date().toISOString() }).eq('id', tok.id).then(() => {});
  } else if (!tok) {
    // 2) clave fija de "Mi cuenta"
    const { data } = await db.from('claves_api').select('id, profile_id').eq('huella', huella).maybeSingle();
    if (data) { profile_id = data.profile_id; db.from('claves_api').update({ ultimo_uso: new Date().toISOString() }).eq('id', data.id).then(() => {}); }
  }
  if (!profile_id) return null;
  const { data: p } = await db.from('profiles').select('id, nombre, rol').eq('id', profile_id).single();
  if (!p || !['admin', 'equipo'].includes(p.rol)) return null;
  return { id: p.id, nombre: p.nombre, admin: p.rol === 'admin' };
}

const diasHabiles = (desde?: string | null) => {
  if (!desde) return 0;
  const d = new Date(desde); d.setUTCHours(12, 0, 0, 0);
  const hoy = new Date(); hoy.setUTCHours(12, 0, 0, 0);
  let n = 0;
  for (let x = new Date(d.getTime() + 864e5); x <= hoy; x = new Date(x.getTime() + 864e5)) if (x.getUTCDay() % 6 !== 0) n++;
  return n;
};

async function equipo() {
  const { data } = await db.from('profiles').select('id, nombre, rol, rol_texto').in('rol', ['admin', 'equipo']);
  return (data ?? []).filter((p: any) => !/^invitad/i.test(p.rol_texto ?? ''));
}
async function persona(nombre: string | undefined, yo: Yo) {
  if (!nombre || ['yo', 'mi', 'mí', 'me'].includes(norm(nombre))) return { id: yo.id, nombre: yo.nombre };
  const eq = await equipo();
  return eq.find((p) => norm(p.nombre) === norm(nombre)) ?? eq.find((p) => norm(p.nombre).startsWith(norm(nombre))) ?? null;
}
async function clientePor(nombre: string) {
  const { data } = await db.from('clientes').select('id, nombre');
  const cs = data ?? [];
  const n = norm(nombre);
  const exactos = cs.filter((c) => norm(c.nombre) === n);
  if (exactos.length) return { c: exactos[0] };
  const parecidos = cs.filter((c) => norm(c.nombre).includes(n) || n.includes(norm(c.nombre)));
  if (parecidos.length === 1) return { c: parecidos[0] };
  return { opciones: (parecidos.length ? parecidos : cs).map((c) => c.nombre) };
}
async function pedido(id: string, yo: Yo) {
  const { data: t } = await db.from('tareas').select('*').eq('id', id).maybeSingle();
  if (!t || (t.privada && !yo.admin)) return null;
  return t;
}

async function llamar(nombre: string, a: any, yo: Yo): Promise<string> {
  if (nombre === 'listar_clientes') {
    const [{ data: cs }, eq] = await Promise.all([db.from('clientes').select('nombre').order('nombre'), equipo()]);
    return `Clientes: ${(cs ?? []).map((c) => c.nombre).join(', ')}\nEquipo: ${eq.map((p) => p.nombre).join(', ')}`;
  }

  if (nombre === 'listar_pedidos') {
    let q = db.from('tareas').select('id, titulo, estado, prioridad, inicio, fin, privada, estado_desde, cliente_id, clientes(nombre), tarea_responsables(profile_id)').eq('archivada', false);
    if (!yo.admin) q = q.eq('privada', false);
    const est = a?.estado ? ESTADO_DE[norm(a.estado)] : null;
    if (a?.estado && norm(a.estado) !== 'todos') q = est ? q.eq('estado', est) : q;
    else if (!a?.estado) q = q.neq('estado', 'hecha');
    const { data, error } = await q.order('creado', { ascending: false }).limit(300);
    if (error) throw new Error(error.message);
    let ts = data ?? [];
    if (a?.responsable) {
      const p = await persona(a.responsable, yo);
      if (!p) return `No encontré a "${a.responsable}" en el equipo.`;
      ts = ts.filter((t: any) => t.tarea_responsables.some((r: any) => r.profile_id === p.id));
    }
    if (a?.cliente) ts = ts.filter((t: any) => norm(t.clientes?.nombre ?? '').includes(norm(a.cliente)));
    if (a?.solo_trabados) ts = ts.filter((t: any) => t.estado !== 'hecha' && diasHabiles(t.estado_desde) >= 2);
    if (!ts.length) return 'No hay pedidos con esos filtros.';
    const eq = await equipo();
    const nom = (id: string) => eq.find((p) => p.id === id)?.nombre ?? '?';
    return ts.map((t: any) => {
      const d = diasHabiles(t.estado_desde);
      return `- [${t.id}] ${t.titulo} · ${t.clientes?.nombre ?? 'sin cliente'} · ${ESTADOS[t.estado]}`
        + (t.prioridad ? ` · prioridad ${t.prioridad}` : '')
        + (t.inicio ? ` · fecha ${t.inicio}${t.fin ? ' a ' + t.fin : ''}` : '')
        + ` · ${t.tarea_responsables.map((r: any) => nom(r.profile_id)).join(', ') || 'sin responsable'}`
        + (t.estado !== 'hecha' && d >= 2 ? ` · TRABADO hace ${d} días hábiles` : '')
        + (t.privada ? ' · privado' : '');
    }).join('\n');
  }

  if (nombre === 'ver_pedido') {
    const t = await pedido(a.id, yo);
    if (!t) return 'No encontré ese pedido.';
    const [{ data: c }, { data: rs }, eq] = await Promise.all([
      db.from('clientes').select('nombre').eq('id', t.cliente_id).maybeSingle(),
      db.from('tarea_responsables').select('profile_id').eq('tarea_id', t.id), equipo()]);
    return [
      `${t.titulo} (${ESTADOS[t.estado]})`,
      `Cliente: ${c?.nombre ?? '—'}`,
      `Responsables: ${(rs ?? []).map((r) => eq.find((p) => p.id === r.profile_id)?.nombre).join(', ') || '—'}`,
      `Prioridad: ${t.prioridad ?? '—'} · Fecha: ${t.inicio ?? '—'}${t.fin ? ' a ' + t.fin : ''}`,
      t.notas ? `Notas:\n${t.notas}` : 'Sin notas.',
      (t.checklist ?? []).length ? `Checklist:\n${t.checklist.map((x: any) => `${x.hecha ? '[x]' : '[ ]'} ${x.texto}`).join('\n')}` : '',
      (t.links ?? []).length ? `Links:\n${t.links.map((l: any) => `${l.titulo}: ${l.url}`).join('\n')}` : '',
      (t.archivos ?? []).length ? `Archivos: ${t.archivos.map((f: any) => f.nombre).join(', ')}` : '',
    ].filter(Boolean).join('\n');
  }

  if (nombre === 'crear_pedido') {
    if (!a?.titulo || !a?.cliente) return 'Falta el título o el cliente.';
    const r = await clientePor(a.cliente);
    if (!r.c) return `No sé a qué cliente te referís con "${a.cliente}". Opciones: ${r.opciones!.join(', ')}`;
    const p = await persona(a.responsable, yo);
    if (!p) return `No encontré a "${a.responsable}" en el equipo.`;
    const privada = !!a.privado && yo.admin;
    const { data: proys } = await db.from('proyectos').select('id, etapa, etapas').eq('cliente_id', r.c.id);
    const activos = (proys ?? []).filter((x: any) => x.etapa < ((x.etapas ?? []).length || 6));
    const { data: t, error } = await db.from('tareas').insert({
      cliente_id: r.c.id, proyecto_id: activos.length === 1 ? activos[0].id : null, titulo: a.titulo, estado: 'pendiente',
      prioridad: a.prioridad ?? 'media', inicio: a.fecha ?? null, equipo: ['Design'], notas: a.notas ?? null, privada, creado_por: yo.id,
    }).select('id').single();
    if (error) throw new Error(error.message);
    await db.from('tarea_responsables').insert({ tarea_id: t.id, profile_id: privada ? yo.id : p.id });
    await db.from('tarea_historial').insert({ tarea_id: t.id, quien: yo.id, tipo: 'persona', texto: 'cargó el pedido desde su asistente' });
    return `Listo: cargué "${a.titulo}" para ${r.c.nombre}, a cargo de ${privada ? yo.nombre : p.nombre}${privada ? ' (privado)' : ''}. id ${t.id}`;
  }

  if (nombre === 'cambiar_estado') {
    const t = await pedido(a.id, yo);
    if (!t) return 'No encontré ese pedido.';
    const e = ESTADO_DE[norm(a.estado ?? '')];
    if (!e) return 'El estado tiene que ser sin empezar, en curso o hecho.';
    const { error } = await db.from('tareas').update({ estado: e }).eq('id', t.id);
    if (error) throw new Error(error.message);
    await db.from('tarea_historial').insert({ tarea_id: t.id, quien: yo.id, tipo: 'persona', texto: `la pasó a ${ESTADOS[e]} desde su asistente` });
    return `"${t.titulo}" ahora está ${ESTADOS[e]}.`;
  }

  if (nombre === 'agregar_nota') {
    const t = await pedido(a.id, yo);
    if (!t) return 'No encontré ese pedido.';
    const notas = [t.notas, a.texto].filter(Boolean).join('\n\n');
    const { error } = await db.from('tareas').update({ notas }).eq('id', t.id);
    if (error) throw new Error(error.message);
    return `Agregué la nota a "${t.titulo}".`;
  }

  return `No conozco la herramienta ${nombre}.`;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Mcp-Protocol-Version, Mcp-Session-Id');
  res.setHeader('Access-Control-Expose-Headers', 'WWW-Authenticate, Mcp-Session-Id');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (!url || !service) return res.status(500).json({ error: 'Faltan variables de entorno' });

  const yo = await quien(req);
  if (!yo) {
    const meta = `https://${req.headers['x-forwarded-host'] ?? req.headers.host}/.well-known/oauth-protected-resource`;
    const conToken = /^Bearer\s+\S/i.test(String(req.headers.authorization ?? ''));
    res.setHeader('WWW-Authenticate', `Bearer resource_metadata="${meta}"` + (conToken ? ', error="invalid_token", error_description="El token no es valido o vencio"' : ''));
    return res.status(401).json({ jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Sin autorización. Conectá el asistente con tu cuenta o con una clave de Mi cuenta.' } });
  }
  if (req.method === 'GET') return res.status(405).setHeader('Allow', 'POST').json({ error: 'Usá POST (MCP Streamable HTTP)' });
  if (req.method === 'DELETE') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });

  const msg = req.body ?? {};
  const ok = (result: unknown) => res.status(200).json({ jsonrpc: '2.0', id: msg.id ?? null, result });
  const err = (code: number, message: string) => res.status(200).json({ jsonrpc: '2.0', id: msg.id ?? null, error: { code, message } });

  switch (msg.method) {
    case 'initialize':
      return ok({
        protocolVersion: msg.params?.protocolVersion ?? '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: 'plataforma-1607', version: '1.0.0' },
        instructions: `Pedidos del estudio 1607. Estás actuando en nombre de ${yo.nombre}. Antes de cargar un pedido, si el cliente o la persona no son claros, usá listar_clientes.`,
      });
    case 'notifications/initialized':
    case 'notifications/cancelled':
      return res.status(202).end();
    case 'ping':
      return ok({});
    case 'tools/list':
      return ok({ tools: TOOLS });
    case 'tools/call':
      try {
        const texto = await llamar(msg.params?.name, msg.params?.arguments ?? {}, yo);
        return ok({ content: [{ type: 'text', text: texto }] });
      } catch (e: any) {
        return ok({ content: [{ type: 'text', text: 'Error: ' + (e?.message ?? e) }], isError: true });
      }
    default:
      return err(-32601, 'Método no soportado: ' + msg.method);
  }
}
