import { Hono } from 'hono';
import { z } from 'zod';
import { signAuthToken, verifyPassword } from '../../lib/crypto.js';
import { UnauthorizedError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { requireAdminAuth } from '../../middleware/auth.js';

const loginSchema = z.object({
  username: z.string().trim().min(1),
  password: z.string().min(1),
});

export const adminAuthRoutes = new Hono()
  .post('/login', async (c) => {
    const body = loginSchema.parse(await c.req.json());
    const admin = await prisma.adminUser.findUnique({
      where: { username: body.username },
    });
    if (!admin || !verifyPassword(body.password, admin.passwordHash)) {
      throw new UnauthorizedError('用户名或密码错误');
    }

    const token = await signAuthToken({
      sub: admin.id,
      role: 'ADMIN',
      name: admin.displayName,
    });

    return c.json({
      token,
      admin: {
        id: admin.id,
        username: admin.username,
        displayName: admin.displayName,
        role: admin.role,
      },
    });
  })
  .get('/me', requireAdminAuth, async (c) => {
    const admin = await prisma.adminUser.findUnique({
      where: { id: c.get('adminId') },
      select: { id: true, username: true, displayName: true, role: true },
    });
    if (!admin) throw new UnauthorizedError('管理员账号不存在');
    return c.json({ admin });
  });
