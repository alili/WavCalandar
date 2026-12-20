import { Hono } from 'hono';
import { z } from 'zod';
import {
  StudioStatus,
  blackoutCreateSchema,
  studioTimeRuleInputSchema,
  studioUpsertSchema,
  validateTimeRulesNoOverlap,
} from '@wavcalandar/shared';
import { AppError, NotFoundError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { requireAdminAuth } from '../../middleware/auth.js';

function formatStudio(studio: {
  id: string;
  name: string;
  slug: string;
  description: string;
  address: string;
  coverUrl: string;
  galleryJson: string;
  maxCapacity: number;
  equipmentTagsJson: string;
  status: string;
  slotGranularityMinutes: number;
  minDurationMinutes: number;
  maxDurationMinutes: number;
  minAdvanceHours: number;
  maxAdvanceDays: number;
  bufferMinutes: number;
  pricingMode: string;
  depositMode: string;
  depositAmountCents: number;
  depositPercent: number;
  paymentTimeoutMinutes: number;
  refundPolicyId: string | null;
  createdAt: Date;
  updatedAt: Date;
  timeRules?: unknown[];
  blackouts?: unknown[];
  refundPolicy?: unknown;
}) {
  return {
    ...studio,
    gallery: JSON.parse(studio.galleryJson || '[]') as string[],
    equipmentTags: JSON.parse(studio.equipmentTagsJson || '[]') as string[],
  };
}

export const adminStudioRoutes = new Hono()
  .use('*', requireAdminAuth)
  .get('/', async (c) => {
    const studios = await prisma.studio.findMany({
      orderBy: { createdAt: 'asc' },
      include: {
        timeRules: { orderBy: [{ dayType: 'asc' }, { startMinute: 'asc' }] },
        refundPolicy: { select: { id: true, name: true } },
      },
    });
    return c.json({ items: studios.map(formatStudio) });
  })
  .get('/:id', async (c) => {
    const studio = await prisma.studio.findUnique({
      where: { id: c.req.param('id') },
      include: {
        timeRules: { orderBy: [{ dayType: 'asc' }, { startMinute: 'asc' }] },
        blackouts: { orderBy: [{ date: 'asc' }, { startMinute: 'asc' }] },
        refundPolicy: true,
      },
    });
    if (!studio) throw new NotFoundError('录音间不存在');
    return c.json({ studio: formatStudio(studio) });
  })
  .post('/', async (c) => {
    const input = studioUpsertSchema.parse(await c.req.json());
    const slug =
      input.slug ||
      `studio-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

    const studio = await prisma.studio.create({
      data: {
        name: input.name,
        slug,
        description: input.description,
        address: input.address,
        coverUrl: input.coverUrl,
        galleryJson: JSON.stringify(input.gallery),
        maxCapacity: input.maxCapacity,
        equipmentTagsJson: JSON.stringify(input.equipmentTags),
        status: input.status,
        slotGranularityMinutes: input.slotGranularityMinutes,
        minDurationMinutes: input.minDurationMinutes,
        maxDurationMinutes: input.maxDurationMinutes,
        minAdvanceHours: input.minAdvanceHours,
        maxAdvanceDays: input.maxAdvanceDays,
        bufferMinutes: input.bufferMinutes,
        pricingMode: input.pricingMode,
        depositMode: input.depositMode,
        depositAmountCents:
          input.depositMode === 'FIXED' ? input.depositAmountCents : 0,
        depositPercent:
          input.depositMode === 'PERCENTAGE' ? input.depositPercent : 0,
        paymentTimeoutMinutes: input.paymentTimeoutMinutes,
        refundPolicyId: input.refundPolicyId ?? null,
      },
      include: { timeRules: true },
    });

    return c.json({ studio: formatStudio(studio) }, 201);
  })
  .put('/:id', async (c) => {
    const id = c.req.param('id');
    const existing = await prisma.studio.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('录音间不存在');

    const input = studioUpsertSchema.parse(await c.req.json());

    const studio = await prisma.studio.update({
      where: { id },
      data: {
        name: input.name,
        ...(input.slug ? { slug: input.slug } : {}),
        description: input.description,
        address: input.address,
        coverUrl: input.coverUrl,
        galleryJson: JSON.stringify(input.gallery),
        maxCapacity: input.maxCapacity,
        equipmentTagsJson: JSON.stringify(input.equipmentTags),
        status: input.status,
        slotGranularityMinutes: input.slotGranularityMinutes,
        minDurationMinutes: input.minDurationMinutes,
        maxDurationMinutes: input.maxDurationMinutes,
        minAdvanceHours: input.minAdvanceHours,
        maxAdvanceDays: input.maxAdvanceDays,
        bufferMinutes: input.bufferMinutes,
        pricingMode: input.pricingMode,
        depositMode: input.depositMode,
        depositAmountCents:
          input.depositMode === 'FIXED' ? input.depositAmountCents : 0,
        depositPercent:
          input.depositMode === 'PERCENTAGE' ? input.depositPercent : 0,
        paymentTimeoutMinutes: input.paymentTimeoutMinutes,
        refundPolicyId: input.refundPolicyId ?? null,
      },
      include: {
        timeRules: { orderBy: [{ dayType: 'asc' }, { startMinute: 'asc' }] },
        blackouts: { orderBy: [{ date: 'asc' }, { startMinute: 'asc' }] },
      },
    });

    return c.json({ studio: formatStudio(studio) });
  })
  .patch('/:id/status', async (c) => {
    const id = c.req.param('id');
    const body = z
      .object({
        status: z.enum([
          StudioStatus.DRAFT,
          StudioStatus.PUBLISHED,
          StudioStatus.UNPUBLISHED,
        ]),
      })
      .parse(await c.req.json());

    const studio = await prisma.studio.findUnique({
      where: { id },
      include: { timeRules: { where: { isEnabled: true } } },
    });
    if (!studio) throw new NotFoundError('录音间不存在');

    if (body.status === StudioStatus.PUBLISHED && studio.timeRules.length === 0) {
      throw new AppError('上架前请先配置至少一条可用的营业时段规则', 400);
    }

    const updated = await prisma.studio.update({
      where: { id },
      data: { status: body.status },
    });
    return c.json({ studio: formatStudio(updated) });
  })
  .put('/:id/time-rules', async (c) => {
    const id = c.req.param('id');
    const studio = await prisma.studio.findUnique({ where: { id } });
    if (!studio) throw new NotFoundError('录音间不存在');

    const body = z
      .object({
        rules: z.array(studioTimeRuleInputSchema),
      })
      .parse(await c.req.json());

    const errMsg = validateTimeRulesNoOverlap(
      body.rules,
      studio.slotGranularityMinutes,
    );
    if (errMsg) {
      throw new AppError(errMsg, 400);
    }

    const rules = await prisma.$transaction(async (tx) => {
      await tx.studioTimeRule.deleteMany({ where: { studioId: id } });
      if (body.rules.length > 0) {
        await tx.studioTimeRule.createMany({
          data: body.rules.map((r) => ({
            studioId: id,
            dayType: r.dayType,
            startMinute: r.startMinute,
            endMinute: r.endMinute,
            hourlyPriceCents: r.hourlyPriceCents,
            isEnabled: r.isEnabled,
          })),
        });
      }
      return tx.studioTimeRule.findMany({
        where: { studioId: id },
        orderBy: [{ dayType: 'asc' }, { startMinute: 'asc' }],
      });
    });

    return c.json({ rules });
  })
  .get('/:id/blackouts', async (c) => {
    const items = await prisma.studioBlackout.findMany({
      where: { studioId: c.req.param('id') },
      orderBy: [{ date: 'asc' }, { startMinute: 'asc' }],
    });
    return c.json({ items });
  })
  .post('/:id/blackouts', async (c) => {
    const studioId = c.req.param('id');
    const studio = await prisma.studio.findUnique({ where: { id: studioId } });
    if (!studio) throw new NotFoundError('录音间不存在');

    const input = blackoutCreateSchema.parse(await c.req.json());
    const blackout = await prisma.studioBlackout.create({
      data: {
        studioId,
        date: input.date,
        startMinute: input.startMinute,
        endMinute: input.endMinute,
        reason: input.reason,
      },
    });
    return c.json({ blackout }, 201);
  })
  .delete('/:id/blackouts/:blackoutId', async (c) => {
    await prisma.studioBlackout.deleteMany({
      where: {
        id: c.req.param('blackoutId'),
        studioId: c.req.param('id'),
      },
    });
    return c.json({ ok: true });
  })
  .delete('/:id', async (c) => {
    const id = c.req.param('id');
    const count = await prisma.booking.count({ where: { studioId: id } });
    if (count > 0) {
      throw new AppError('该录音间已有历史预约记录，请使用下架代替删除', 400);
    }
    await prisma.studio.delete({ where: { id } });
    return c.json({ ok: true });
  });
