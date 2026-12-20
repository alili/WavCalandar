import { Hono } from 'hono';
import { hostInputSchema } from '@wavcalandar/shared';
import { NotFoundError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { requireUserAuth } from '../../middleware/auth.js';

export const miniappHostRoutes = new Hono()
  .use('*', requireUserAuth)
  .get('/', async (c) => {
    const items = await prisma.host.findMany({
      where: { userId: c.get('userId'), isArchived: false },
      orderBy: { createdAt: 'desc' },
    });
    return c.json({ items });
  })
  .post('/', async (c) => {
    const input = hostInputSchema.parse(await c.req.json());
    const host = await prisma.host.create({
      data: {
        userId: c.get('userId'),
        name: input.name,
        contact: input.contact,
        bio: input.bio,
      },
    });
    return c.json({ host }, 201);
  })
  .put('/:id', async (c) => {
    const id = c.req.param('id');
    const existing = await prisma.host.findFirst({
      where: { id, userId: c.get('userId'), isArchived: false },
    });
    if (!existing) throw new NotFoundError('主播不存在');

    const input = hostInputSchema.parse(await c.req.json());
    const host = await prisma.host.update({
      where: { id },
      data: {
        name: input.name,
        contact: input.contact,
        bio: input.bio,
      },
    });
    return c.json({ host });
  })
  .delete('/:id', async (c) => {
    const id = c.req.param('id');
    const existing = await prisma.host.findFirst({
      where: { id, userId: c.get('userId'), isArchived: false },
    });
    if (!existing) throw new NotFoundError('主播不存在');

    await prisma.host.update({
      where: { id },
      data: { isArchived: true },
    });
    return c.json({ ok: true });
  });
