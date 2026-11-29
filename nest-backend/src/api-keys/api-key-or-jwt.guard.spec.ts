import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { ApiKeyOrJwtGuard } from './api-key-or-jwt.guard';

describe('ApiKeyOrJwtGuard', () => {
  const context = (authorization?: string) => {
    const req = {
      headers: {
        host: 'kymamail.com',
        'x-forwarded-proto': 'https',
        authorization,
      },
      protocol: 'http',
    };
    const res = { setHeader: jest.fn() };
    const ctx = {
      switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
    } as unknown as ExecutionContext;
    return { ctx, req, res };
  };

  it('points a rejected client to the protected resource metadata', async () => {
    const apiKeys = { validateToken: jest.fn().mockResolvedValue(null) };
    const guard = new ApiKeyOrJwtGuard(apiKeys as any, {} as any);
    const { ctx, res } = context('Bearer mcp_expired');

    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(res.setHeader).toHaveBeenCalledWith(
      'WWW-Authenticate',
      'Bearer resource_metadata="https://kymamail.com/.well-known/oauth-protected-resource"',
    );
  });

  it('adds the header when no credentials are sent at all', async () => {
    const jwtGuard = {
      canActivate: jest.fn().mockRejectedValue(new UnauthorizedException()),
    };
    const guard = new ApiKeyOrJwtGuard({} as any, jwtGuard as any);
    const { ctx, res } = context();

    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(res.setHeader).toHaveBeenCalledWith(
      'WWW-Authenticate',
      expect.stringContaining('resource_metadata='),
    );
  });

  it('accepts a valid MCP key without touching the response', async () => {
    const apiKeys = {
      validateToken: jest
        .fn()
        .mockResolvedValue({ userId: 'u1', accountId: 'a1', id: 'k1' }),
    };
    const guard = new ApiKeyOrJwtGuard(apiKeys as any, {} as any);
    const { ctx, req, res } = context('Bearer mcp_ok');

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(req).toMatchObject({
      user: { id: 'u1' },
      mcpAccountId: 'a1',
      authMethod: 'apikey',
    });
    expect(res.setHeader).not.toHaveBeenCalled();
  });
});
