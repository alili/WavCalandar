import { Hono } from 'hono';
import { calendarOverrideUpsertSchema } from '@wavcalandar/shared';
import { prisma } from '../../lib/prisma.js';
import { requireAdminAuth } from '../../middleware/auth.js';

export const adminCalendarRoutes = new Hono()
  .use('*', requireAdminAuth)
  .get('/', async (c) => {
    const month = c.req.query('month'); // YYYY-MM
    const items = await prisma.calendarDayOverride.findMany({
      where: month ? { date: { startsWith: month } } : undefined,
      orderBy: { date: 'asc' },
    });
    return c.json({ items });
  })
  .put('/', async (c) => {
    const input = calendarOverrideUpsertSchema.parse(await c.req.json());
    const item = await prisma.calendarDayOverride.upsert({
      where: { date: input.date },
      create: {
        date: input.date,
        dayType: input.dayType,
        label: input.label,
        source: 'MANUAL',
      },
      update: {
        dayType: input.dayType,
        label: input.label,
        source: 'MANUAL',
      },
    });
    return c.json({ item });
  })
  .delete('/:date', async (c) => {
    await prisma.calendarDayOverride.deleteMany({
      where: { date: c.req.param('date') },
    });
    return c.json({ ok: true });
  });
