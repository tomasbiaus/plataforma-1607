// /.well-known/oauth-protected-resource (RFC 9728) y /.well-known/oauth-authorization-server (RFC 8414)
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { base, cors } from '../_lib/oauth.js';

export default function handler(req: VercelRequest, res: VercelResponse) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  res.setHeader('Cache-Control', 'public, max-age=300');
  const b = base(req);
  if (req.query.tipo === 'recurso') {
    return res.status(200).json({
      resource: `${b}/api/mcp`,
      authorization_servers: [b],
      bearer_methods_supported: ['header'],
      scopes_supported: ['pedidos'],
      resource_name: 'Plataforma 1607',
    });
  }
  return res.status(200).json({
    issuer: b,
    authorization_endpoint: `${b}/api/oauth/authorize`,
    token_endpoint: `${b}/api/oauth/token`,
    registration_endpoint: `${b}/api/oauth/register`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    scopes_supported: ['pedidos'],
    authorization_response_iss_parameter_supported: true,
  });
}
