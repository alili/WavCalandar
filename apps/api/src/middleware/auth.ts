import { createMiddleware } from 'hono/factory';
import { verifyAuthToken } from '../lib/crypto.js';
import { ForbiddenError, UnauthorizedError } from '../lib/errors.js';

export type AdminVariables = {
  adminId: string;
  adminName: string;
};

export type UserVariables = {
  userId: string;
  userName: string;
};

function extractBearerToken(header?: string): string | null {
  if (!header) return null;
  const parts = header.split(' ');
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer') return null;
  return parts[1].trim() || null;
}

export const requireAdminAuth = createMiddleware<{ Variables: AdminVariables }>(
  async (c, next) => {
    const token = extractBearerToken(c.req.header('Authorization'));
    if (!token) throw new UnauthorizedError('管理员未登录');
    try {
      const payload = await verifyAuthToken(token);
      if (payload.role !== 'ADMIN') {
        throw new ForbiddenError('需要管理员权限');
      }
      c.set('adminId', payload.sub);
      c.set('adminName', payload.name);
      await next();
    } catch (err) {
      if (err instanceof ForbiddenError) throw err;
      throw new UnauthorizedError('登录已过期，请重新登录');
    }
  },
);

export const requireUserAuth = createMiddleware<{ Variables: UserVariables }>(
  async (c, next) => {
    const token = extractBearerToken(c.req.header('Authorization'));
    if (!token) throw new UnauthorizedError('请先微信登录');
    try {
      const payload = await verifyAuthToken(token);
      if (payload.role !== 'USER') {
        throw new ForbiddenError('无效的用户凭证');
      }
      c.set('userId', payload.sub);
      c.set('userName', payload.name);
      await next();
    } catch (err) {
      if (err instanceof ForbiddenError) throw err;
      throw new UnauthorizedError('登录已过期，请重新登录');
    }
  },
);
