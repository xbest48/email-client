import type { Request } from 'express';

/** Public origin of this server as seen by the client (behind nginx). */
export function buildIssuer(req: Request): string {
  const proto =
    (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
  const host =
    (req.headers['x-forwarded-host'] as string) || req.headers['host'];
  return `${proto}://${host}`;
}

export function protectedResourceMetadataUrl(req: Request): string {
  return `${buildIssuer(req)}/.well-known/oauth-protected-resource`;
}
