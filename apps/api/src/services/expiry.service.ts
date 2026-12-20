import { BookingStatus, DepositStatus, PaymentStatus } from '@wavcalandar/shared';
import { prisma } from '../lib/prisma.js';

/**
 * 释放已超过支付截止时间的 PENDING_PAYMENT 订单并删除对应时段锁
 */
export async function releaseExpiredBookings(studioId?: string): Promise<number> {
  const now = new Date();
  const expired = await prisma.booking.findMany({
    where: {
      status: BookingStatus.PENDING_PAYMENT,
      paymentExpiresAt: { lte: now },
      ...(studioId ? { studioId } : {}),
    },
    select: { id: true },
  });

  if (expired.length === 0) return 0;

  const ids = expired.map((b) => b.id);
  await prisma.$transaction([
    prisma.booking.updateMany({
      where: {
        id: { in: ids },
        status: BookingStatus.PENDING_PAYMENT,
      },
      data: {
        status: BookingStatus.EXPIRED,
        depositStatus: DepositStatus.CANCELLED,
      },
    }),
    prisma.payment.updateMany({
      where: {
        bookingId: { in: ids },
        status: PaymentStatus.PENDING,
      },
      data: {
        status: PaymentStatus.CLOSED,
      },
    }),
    prisma.bookingSlotLock.deleteMany({
      where: {
        bookingId: { in: ids },
      },
    }),
  ]);

  return ids.length;
}
