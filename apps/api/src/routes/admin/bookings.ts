import { Hono } from 'hono';
import {
  BookingStatus,
  DepositStatus,
  StudioStatus,
  bookingReviewSchema,
  getChinaDateTime,
  settleDepositSchema,
} from '@wavcalandar/shared';
import { NotFoundError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { requireAdminAuth } from '../../middleware/auth.js';
import {
  markBookingRecordingOutcome,
  reviewBooking,
  settleBookingDeposit,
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

export const adminBookingRoutes = new Hono()
  .use('*', requireAdminAuth)
  .get('/dashboard', async (c) => {
    await releaseExpiredBookings();
    const { dateStr: today } = getChinaDateTime(new Date());

    const [
      pendingReviewCount,
      pendingDepositCount,
      todayRecordingCount,
      publishedStudioCount,
      pendingReviews,
      todayBookings,
    ] = await Promise.all([
      prisma.booking.count({ where: { status: BookingStatus.PENDING_REVIEW } }),
      prisma.booking.count({
        where: {
          status: { in: [BookingStatus.COMPLETED, BookingStatus.NO_SHOW] },
          depositStatus: DepositStatus.HELD,
        },
      }),
      prisma.booking.count({
        where: {
          bookingDate: today,
          status: { in: [BookingStatus.APPROVED, BookingStatus.COMPLETED] },
        },
      }),
      prisma.studio.count({ where: { status: StudioStatus.PUBLISHED } }),
      prisma.booking.findMany({
        where: { status: BookingStatus.PENDING_REVIEW },
        orderBy: [{ bookingDate: 'asc' }, { startMinute: 'asc' }],
        take: 8,
        include: {
          studio: { select: { id: true, name: true } },
          user: { select: { id: true, nickname: true } },
          hosts: true,
        },
      }),
      prisma.booking.findMany({
        where: {
          bookingDate: today,
          status: {
            in: [
              BookingStatus.PENDING_REVIEW,
              BookingStatus.APPROVED,
              BookingStatus.COMPLETED,
            ],
          },
        },
        orderBy: { startMinute: 'asc' },
        include: {
          studio: { select: { id: true, name: true } },
          hosts: true,
        },
      }),
    ]);

    return c.json({
      today,
      stats: {
        pendingReviewCount,
        pendingDepositCount,
        todayRecordingCount,
        publishedStudioCount,
      },
      pendingReviews: pendingReviews.map(serializeBooking),
      todayBookings: todayBookings.map(serializeBooking),
    });
  })
  .get('/bookings', async (c) => {
    await releaseExpiredBookings();

    const status = c.req.query('status');
    const depositStatus = c.req.query('depositStatus');
    const studioId = c.req.query('studioId');
    const bookingDate = c.req.query('date');
    const keyword = c.req.query('keyword')?.trim();

    const where: Record<string, unknown> = {};
    if (status) where.status = status;
    if (depositStatus) where.depositStatus = depositStatus;
    if (studioId) where.studioId = studioId;
    if (bookingDate) where.bookingDate = bookingDate;
    if (keyword) {
      where.OR = [
        { bookingNo: { contains: keyword } },
        { programNameSnapshot: { contains: keyword } },
        { user: { nickname: { contains: keyword } } },
      ];
    }

    const items = await prisma.booking.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }],
      include: {
        studio: { select: { id: true, name: true, address: true } },
        user: { select: { id: true, nickname: true, phone: true } },
        hosts: true,
        payments: { orderBy: { createdAt: 'desc' } },
        refunds: { orderBy: { createdAt: 'desc' } },
      },
    });

    return c.json({ items: items.map(serializeBooking) });
  })
  .get('/bookings/:id', async (c) => {
    const booking = await prisma.booking.findUnique({
      where: { id: c.req.param('id') },
      include: {
        studio: true,
        user: true,
        program: true,
        hosts: true,
        payments: { orderBy: { createdAt: 'desc' } },
        refunds: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!booking) throw new NotFoundError('预约单不存在');
    return c.json({ booking: serializeBooking(booking) });
  })
  .post('/bookings/:id/review', async (c) => {
    const body = bookingReviewSchema.parse(await c.req.json());
    const booking = await reviewBooking({
      bookingId: c.req.param('id'),
      adminId: c.get('adminId'),
      action: body.action,
      note: body.note,
    });
    return c.json({ booking: serializeBooking(booking) });
  })
  .post('/bookings/:id/complete', async (c) => {
    const booking = await markBookingRecordingOutcome({
      bookingId: c.req.param('id'),
      outcome: 'COMPLETED',
    });
    return c.json({ booking: serializeBooking(booking) });
  })
  .post('/bookings/:id/no-show', async (c) => {
    const booking = await markBookingRecordingOutcome({
      bookingId: c.req.param('id'),
      outcome: 'NO_SHOW',
    });
    return c.json({ booking: serializeBooking(booking) });
  })
  .post('/bookings/:id/settle-deposit', async (c) => {
    const body = settleDepositSchema.parse(await c.req.json());
    const booking = await settleBookingDeposit({
      bookingId: c.req.param('id'),
      adminId: c.get('adminId'),
      deductCents: body.deductCents,
      reason: body.reason,
    });
    return c.json({ booking: serializeBooking(booking) });
  })
  .get('/payments', async (c) => {
    const items = await prisma.payment.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        booking: {
          select: {
            id: true,
            bookingNo: true,
            programNameSnapshot: true,
            bookingDate: true,
            studio: { select: { name: true } },
            user: { select: { nickname: true } },
          },
        },
      },
    });
    return c.json({ items });
  })
  .get('/refunds', async (c) => {
    const items = await prisma.refund.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        booking: {
          select: {
            id: true,
            bookingNo: true,
            programNameSnapshot: true,
            bookingDate: true,
            studio: { select: { name: true } },
            user: { select: { nickname: true } },
          },
        },
      },
    });
    return c.json({ items });
  });
