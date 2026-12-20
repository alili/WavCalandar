import { Hono } from 'hono';
import { programInputSchema } from '@wavcalandar/shared';
import { NotFoundError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { requireUserAuth } from '../../middleware/auth.js';

export const miniappProgramRoutes = new Hono()
  .use('*', requireUserAuth)
  .get('/', async (c) => {
    const items = await prisma.program.findMany({
      where: { userId: c.get('userId'), isArchived: false },
      orderBy: { createdAt: 'desc' },
    });
    return c.json({ items });
  })
  .post('/', async (c) => {
    const input = programInputSchema.parse(await c.req.json());
    const program = await prisma.program.create({
      data: {
        userId: c.get('userId'),
        name: input.name,
        description: input.description,
        platformUrl: input.platformUrl,
        coverUrl: input.coverUrl,
      },
    });
    return c.json({ program }, 201);
  })
  .put('/:id', async (c) => {
    const id = c.req.param('id');
    const existing = await prisma.program.findFirst({
      where: { id, userId: c.get('userId'), isArchived: false },
    });
    if (!existing) throw new NotFoundError('节目不存在');

    const input = programInputSchema.parse(await c.req.json());
    const program = await prisma.program.update({
      where: { id },
      data: {
        name: input.name,
        description: input.description,
        platformUrl: input.platformUrl,
        coverUrl: input.coverUrl,
      },
    });
    return c.json({ program });
  })
  .delete('/:id', async (c) => {
    const id = c.req.param('id');
    const existing = await prisma.program.findFirst({
      where: { id, userId: c.get('userId'), isArchived: false },
    });
    if (!existing) throw new NotFoundError('节目不存在');

    // 软归档以保留历史预约关联
    await prisma.program.update({
      where: { id },
      data: { isArchived: true },
    });
    return c.json({ ok: true });
  });
