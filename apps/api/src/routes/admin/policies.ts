import { Hono } from 'hono';
import { refundPolicyInputSchema } from '@wavcalandar/shared';
import { AppError, NotFoundError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { requireAdminAuth } from '../../middleware/auth.js';

function formatPolicy(p: {
  id: string;
  name: string;
  description: string;
  fullRefundBeforeApproval: boolean;
  refundDepositOnCancel: boolean;
  tiersJson: string;
  isDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    ...p,
    tiers: JSON.parse(p.tiersJson || '[]'),
  };
}

export const adminPolicyRoutes = new Hono()
  .use('*', requireAdminAuth)
  .get('/', async (c) => {
    const policies = await prisma.refundPolicy.findMany({
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });
    return c.json({ items: policies.map(formatPolicy) });
  })
  .post('/', async (c) => {
    const input = refundPolicyInputSchema.parse(await c.req.json());
    const sortedTiers = [...input.tiers].sort(
      (a, b) => b.minHoursBeforeStart - a.minHoursBeforeStart,
    );

    const policy = await prisma.$transaction(async (tx) => {
      if (input.isDefault) {
        await tx.refundPolicy.updateMany({ data: { isDefault: false } });
      }
      return tx.refundPolicy.create({
        data: {
          name: input.name,
          description: input.description,
          fullRefundBeforeApproval: input.fullRefundBeforeApproval,
          refundDepositOnCancel: input.refundDepositOnCancel,
          tiersJson: JSON.stringify(sortedTiers),
          isDefault: input.isDefault ?? false,
        },
      });
    });

    return c.json({ policy: formatPolicy(policy) }, 201);
  })
  .put('/:id', async (c) => {
    const id = c.req.param('id');
    const existing = await prisma.refundPolicy.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('退费规则不存在');

    const input = refundPolicyInputSchema.parse(await c.req.json());
    const sortedTiers = [...input.tiers].sort(
      (a, b) => b.minHoursBeforeStart - a.minHoursBeforeStart,
    );

    const policy = await prisma.$transaction(async (tx) => {
      if (input.isDefault) {
        await tx.refundPolicy.updateMany({ data: { isDefault: false } });
      }
      return tx.refundPolicy.update({
        where: { id },
        data: {
          name: input.name,
          description: input.description,
          fullRefundBeforeApproval: input.fullRefundBeforeApproval,
          refundDepositOnCancel: input.refundDepositOnCancel,
          tiersJson: JSON.stringify(sortedTiers),
          isDefault: input.isDefault ?? false,
        },
      });
    });

    return c.json({ policy: formatPolicy(policy) });
  })
  .delete('/:id', async (c) => {
    const id = c.req.param('id');
    const boundCount = await prisma.studio.count({ where: { refundPolicyId: id } });
    if (boundCount > 0) {
      throw new AppError('该退费规则仍被录音间引用，请先解绑后再删除', 400);
    }
    await prisma.refundPolicy.delete({ where: { id } });
    return c.json({ ok: true });
  });
