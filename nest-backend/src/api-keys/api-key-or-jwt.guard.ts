import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ApiKeysService } from './api-keys.service';

/**
 * Accepts either:
 *  - an MCP API key (Authorization: Bearer mcp_...) → req.user.id + req.mcpAccountId
 *  - a regular JWT (Authorization: Bearer eyJ...)   → falls back to JwtAuthGuard
 *
 * On success, downstream handlers can read:
 *  - `req.user.id`         the user id (always)
 *  - `req.mcpAccountId`    the account id bound to the API key (only when key auth)
 *  - `req.authMethod`      'apikey' | 'jwt'
 */
@Injectable()
export class ApiKeyOrJwtGuard implements CanActivate {
  constructor(
    private readonly apiKeys: ApiKeysService,
    private readonly jwtGuard: JwtAuthGuard,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    try {
      return await this.authenticate(context);
    } catch (err) {
      if (err instanceof UnauthorizedException) {
        // RFC 9728 §5.1: tell MCP clients (Claude) where to discover the
        // authorization server so they can start the OAuth flow.
        const req = context.switchToHttp().getRequest<Request>();
        const res = context.switchToHttp().getResponse<Response>();
        const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
        const host = req.headers['x-forwarded-host'] || req.headers['host'];
        res.setHeader(
          'WWW-Authenticate',
          `Bearer resource_metadata="${proto}://${host}/.well-known/oauth-protected-resource"`,
        );
      }
      throw err;
    }
  }

  private async authenticate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<
      Request & { user?: { id: string }; mcpAccountId?: string; authMethod?: 'apikey' | 'jwt' }
    >();

    const auth = req.headers['authorization'];
    if (typeof auth === 'string' && auth.startsWith('Bearer mcp_')) {
      const token = auth.slice('Bearer '.length);
      const result = await this.apiKeys.validateToken(token);
      if (!result) throw new UnauthorizedException('Clé invalide ou expirée.');
      req.user = { id: result.userId };
      req.mcpAccountId = result.accountId;
      req.authMethod = 'apikey';
      return true;
    }

    const ok = await this.jwtGuard.canActivate(context);
    if (ok) req.authMethod = 'jwt';
    return !!ok;
  }
}
