import { Hono } from 'hono';
import { z } from 'zod';
import { BookingStatus, PaymentStatus, bookingCreateSchema } from '@wavcalandar/shared';
import { AppError, ForbiddenError, NotFoundError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { requireUserAuth } from '../../middleware/auth.js';
import {
  cancelBooking,
  confirmPayment,
  createBooking,
  previewCancelBooking,
} from '../../services/booking.service.js';
import { releaseExpiredBookings } from '../../services/expiry.service.js';

function serializeBooking(b: {
  priceBreakdownJson: string;
  policySnapshotJson: string;
  [key: string]: unknown;
}) {
  return {
    ...b,
    priceBreakdown: JSON.parse(b.priceBreakdownJson || '[]'),
    policySnapshot: JSON.parse(b.policySnapshotJson || '{}'),
  };
}

export const miniappBookingRoutes = new Hono()
  .use('*', requireUserAuth)
  .get('/', async (c) => {
    await releaseExpiredBookings();
    const status = c.req.query('status');
    const items = await prisma.booking.findMany({
      where: {
        userId: c.get('userId'),
        ...(status ? { status } : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: {
        studio: { select: { id: true, name: true, address: true, coverUrl: true } },
        hosts: true,
        payments: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });
    return c.json({ items: items.map(serializeBooking) });
  })
  .get('/:id', async (c) => {
    await releaseExpiredBookings();
    const booking = await prisma.booking.findFirst({
      where: { id: c.req.param('id'), userId: c.get('userId') },
      include: {
        studio: true,
        hosts: true,
        payments: { orderBy: { createdAt: 'desc' } },
        refunds: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!booking) throw new NotFoundError('预约单不存在');
    return c.json({ booking: serializeBooking(booking) });
  })
  .post('/', async (c) => {
    const input = bookingCreateSchema.parse(await c.req.json());
    const result = await createBooking({
      userId: c.get('userId'),
      studioId: input.studioId,
      programId: input.programId,
      hostIds: input.hostIds,
      participantCount: input.participantCount,
      bookingDate: input.bookingDate,
      startMinute: input.startMinute,
      endMinute: input.endMinute,
      userNote: input.userNote,
    });
    return c.json(
      {
        booking: serializeBooking(result.booking),
        payment: result.payment
          ? {
              ...result.payment,
              prepayPayload: JSON.parse(result.payment.prepayPayloadJson || '{}'),
            }
          : null,
      },
      201,
    );
  })
  .post('/:id/pay', async (c) => {
    const booking = await prisma.booking.findFirst({
      where: { id: c.req.param('id'), userId: c.get('userId') },
      include: {
        payments: {
          where: { status: PaymentStatus.PENDING },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });
    if (!booking) throw new NotFoundError('预约单不存在');
    if (booking.status !== BookingStatus.PENDING_PAYMENT) {
      throw new AppError('当前预约单无需支付或已失效', 400);
    }
    const payment = booking.payments[0];
    if (!payment) {
      throw new AppError('未找到有效的待支付流水', 400);
    }
    return c.json({
      payment: {
        ...payment,
        prepayPayload: JSON.parse(payment.prepayPayloadJson || '{}'),
      },
    });
  })
  .post('/payments/:paymentNo/mock-pay', async (c) => {
    if ((process.env.PAYMENT_PROVIDER || 'MOCK').toUpperCase() !== 'MOCK') {
      throw new ForbiddenError('仅模拟支付模式可用');
    }
    const paymentNo = c.req.param('paymentNo');
    const payment = await prisma.payment.findUnique({
      where: { paymentNo },
      include: { booking: { select: { userId: true } } },
    });
    if (!payment) throw new NotFoundError('支付单不存在');
    if (payment.booking.userId !== c.get('userId')) throw new ForbiddenError();

    const result = await confirmPayment({
      paymentNo,
      providerTxId: `mock_tx_${paymentNo}`,
      amountCents: payment.amountCents,
    });
    return c.json({
      booking: serializeBooking(result.booking),
      payment: result.payment,
    });
  })
  .get('/:id/cancel-preview', async (c) => {
    const preview = await previewCancelBooking({
      bookingId: c.req.param('id'),
      userId: c.get('userId'),
    });
    return c.json({ preview });
  })
  .post('/:id/cancel', async (c) => {
    const body = z
      .object({ reason: z.string().trim().max(200).optional() })
      .parse(await c.req.json().catch(() => ({})));
    const booking = await cancelBooking({
      bookingId: c.req.param('id'),
      userId: c.get('userId'),
      reason: body.reason || '用户主动取消',
    });
    return c.json({ booking: serializeBooking(booking) });
  });
