import { Prisma } from '@prisma/client';
import {
  BookingStatus,
  DayType,
  DepositMode,
  DepositStatus,
  PaymentStatus,
  PricingMode,
  RefundPolicySnapshot,
  RefundStatus,
  RefundType,
  StudioStatus,
  calculateBookingQuote,
  calculateCancelRefund,
  hoursUntilSlot,
  minutesToHHmm,
  resolveDayType,
} from '@wavcalandar/shared';
import { AppError, ConflictError, ForbiddenError, NotFoundError } from '../lib/errors.js';
import { generateOrderNo } from '../lib/id.js';
import { prisma } from '../lib/prisma.js';
import { getPaymentProvider } from '../payment/index.js';
import { releaseExpiredBookings } from './expiry.service.js';

function buildDefaultPolicySnapshot(): RefundPolicySnapshot {
  return {
    name: '默认退费规则',
    fullRefundBeforeApproval: true,
    refundDepositOnCancel: true,
    tiers: [
      { minHoursBeforeStart: 24, rentalRefundPercent: 100 },
      { minHoursBeforeStart: 12, rentalRefundPercent: 50 },
    ],
  };
}

export async function createBooking(params: {
  userId: string;
  studioId: string;
  programId: string;
  hostIds: string[];
  participantCount: number;
  bookingDate: string;
  startMinute: number;
  endMinute: number;
  userNote?: string;
  now?: Date;
}) {
  const {
    userId,
    studioId,
    programId,
    hostIds,
    participantCount,
    bookingDate,
    startMinute,
    endMinute,
    userNote = '',
    now = new Date(),
  } = params;

  await releaseExpiredBookings(studioId);

  const uniqueHostIds = Array.from(new Set(hostIds));

  const [user, studio, program, hosts, override] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId } }),
    prisma.studio.findUnique({
      where: { id: studioId },
      include: {
        refundPolicy: true,
        timeRules: true,
        blackouts: { where: { date: bookingDate } },
      },
    }),
    prisma.program.findFirst({ where: { id: programId, userId, isArchived: false } }),
    prisma.host.findMany({
      where: { id: { in: uniqueHostIds }, userId, isArchived: false },
    }),
    prisma.calendarDayOverride.findUnique({ where: { date: bookingDate } }),
  ]);

  if (!user) throw new NotFoundError('用户不存在');
  if (!studio || studio.status !== StudioStatus.PUBLISHED) {
    throw new NotFoundError('录音间不存在或暂未上架');
  }
  if (!program) throw new AppError('所选节目不存在或无权使用', 400);
  if (hosts.length !== uniqueHostIds.length) {
    throw new AppError('所选主播中存在无效记录', 400);
  }

  const dayType = resolveDayType(
    bookingDate,
    override ? { [bookingDate]: override.dayType as DayType } : undefined,
  );

  const policySnapshot: RefundPolicySnapshot = studio.refundPolicy
    ? {
        id: studio.refundPolicy.id,
        name: studio.refundPolicy.name,
        fullRefundBeforeApproval: studio.refundPolicy.fullRefundBeforeApproval,
        refundDepositOnCancel: studio.refundPolicy.refundDepositOnCancel,
        tiers: JSON.parse(studio.refundPolicy.tiersJson),
      }
    : buildDefaultPolicySnapshot();

  const paymentProvider = getPaymentProvider();

  try {
    const result = await prisma.$transaction(async (tx) => {
      const existingLocks = await tx.bookingSlotLock.findMany({
        where: { studioId, bookingDate },
        select: { slotMinute: true },
      });

      const quote = calculateBookingQuote({
        studio: {
          id: studio.id,
          maxCapacity: studio.maxCapacity,
          slotGranularityMinutes: studio.slotGranularityMinutes,
          minDurationMinutes: studio.minDurationMinutes,
          maxDurationMinutes: studio.maxDurationMinutes,
          minAdvanceHours: studio.minAdvanceHours,
          maxAdvanceDays: studio.maxAdvanceDays,
          bufferMinutes: studio.bufferMinutes,
          pricingMode: studio.pricingMode as PricingMode,
          depositMode: studio.depositMode as DepositMode,
          depositAmountCents: studio.depositAmountCents,
          depositPercent: studio.depositPercent,
        },
        bookingDate,
        dayType,
        timeRules: studio.timeRules.map((r) => ({
          dayType: r.dayType as DayType,
          startMinute: r.startMinute,
          endMinute: r.endMinute,
          hourlyPriceCents: r.hourlyPriceCents,
          isEnabled: r.isEnabled,
        })),
        blackouts: studio.blackouts.map((b) => ({
          startMinute: b.startMinute,
          endMinute: b.endMinute,
          reason: b.reason,
        })),
        lockedMinutes: existingLocks.map((l) => l.slotMinute),
        startMinute,
        endMinute,
        participantCount,
        now,
      });

      const isZeroCost = quote.totalFeeCents === 0;
      const initialStatus = isZeroCost
        ? BookingStatus.PENDING_REVIEW
        : BookingStatus.PENDING_PAYMENT;
      const initialDepositStatus =
        quote.depositFeeCents > 0 ? DepositStatus.PENDING : DepositStatus.NONE;
      const paymentExpiresAt = isZeroCost
        ? null
        : new Date(now.getTime() + studio.paymentTimeoutMinutes * 60 * 1000);

      const bookingNo = generateOrderNo('BK');

      const booking = await tx.booking.create({
        data: {
          bookingNo,
          studioId: studio.id,
          userId: user.id,
          programId: program.id,
          programNameSnapshot: program.name,
          participantCount,
          bookingDate,
          startMinute,
          endMinute,
          durationMinutes: quote.durationMinutes,
          dayTypeSnapshot: dayType,
          rentalFeeCents: quote.rentalFeeCents,
          depositFeeCents: quote.depositFeeCents,
          totalFeeCents: quote.totalFeeCents,
          priceBreakdownJson: JSON.stringify(quote.priceBreakdown),
          policySnapshotJson: JSON.stringify(policySnapshot),
          status: initialStatus,
          depositStatus: initialDepositStatus,
          paymentExpiresAt,
          userNote,
          hosts: {
            create: hosts.map((h) => ({
              hostId: h.id,
              hostNameSnapshot: h.name,
            })),
          },
        },
        include: {
          studio: { select: { id: true, name: true, address: true, coverUrl: true } },
          hosts: true,
        },
      });

      await tx.bookingSlotLock.createMany({
        data: quote.lockedSlots.map((slotMinute) => ({
          studioId: studio.id,
          bookingDate,
          slotMinute,
          bookingId: booking.id,
        })),
      });

      let payment = null;
      if (!isZeroCost) {
        const paymentNo = generateOrderNo('PAY');
        const orderRes = await paymentProvider.createJsapiOrder({
          paymentNo,
          bookingNo,
          amountCents: quote.totalFeeCents,
          description: `${studio.name} ${bookingDate} ${minutesToHHmm(startMinute)}-${minutesToHHmm(endMinute)}`,
          openId: user.openId,
        });

        payment = await tx.payment.create({
          data: {
            paymentNo,
            bookingId: booking.id,
            provider: orderRes.provider,
            amountCents: quote.totalFeeCents,
            status: PaymentStatus.PENDING,
            prepayPayloadJson: JSON.stringify(orderRes.prepayPayload),
          },
        });
      }

      return { booking, payment };
    });

    return result;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new ConflictError('所选时段已被抢先预约，请重新选择');
    }
    throw err;
  }
}

export async function confirmPayment(params: {
  paymentNo: string;
  providerTxId: string;
  amountCents: number;
}) {
  const { paymentNo, providerTxId, amountCents } = params;
  const payment = await prisma.payment.findUnique({
    where: { paymentNo },
    include: { booking: true },
  });
  if (!payment) throw new NotFoundError('支付单不存在');

  if (payment.status === PaymentStatus.PAID) {
    return { booking: payment.booking, payment, idempotent: true };
  }

  if (payment.status !== PaymentStatus.PENDING) {
    throw new AppError('支付单已关闭或失效，请重新发起预约', 400);
  }

  if (payment.amountCents !== amountCents) {
    throw new AppError('支付金额校验不一致', 400);
  }

  if (
    payment.booking.status !== BookingStatus.PENDING_PAYMENT ||
    (payment.booking.paymentExpiresAt && payment.booking.paymentExpiresAt < new Date())
  ) {
    await releaseExpiredBookings(payment.booking.studioId);
    throw new AppError('预约支付已超时关闭，请重新预约', 400);
  }

  const paidAt = new Date();
  const nextDepositStatus =
    payment.booking.depositFeeCents > 0 ? DepositStatus.HELD : DepositStatus.NONE;

  const [updatedPayment, updatedBooking] = await prisma.$transaction([
    prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: PaymentStatus.PAID,
        providerTxId,
        paidAt,
      },
    }),
    prisma.booking.update({
      where: { id: payment.bookingId },
      data: {
        status: BookingStatus.PENDING_REVIEW,
        depositStatus: nextDepositStatus,
      },
    }),
  ]);

  return { booking: updatedBooking, payment: updatedPayment, idempotent: false };
}

export async function reviewBooking(params: {
  bookingId: string;
  adminId: string;
  action: 'APPROVE' | 'REJECT';
  note?: string;
}) {
  const { bookingId, adminId, action, note = '' } = params;

  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: {
      payments: { where: { status: PaymentStatus.PAID }, orderBy: { createdAt: 'desc' } },
    },
  });

  if (!booking) throw new NotFoundError('预约单不存在');
  if (booking.status !== BookingStatus.PENDING_REVIEW) {
    throw new AppError('仅待审核状态的预约可执行审核操作', 400);
  }

  const now = new Date();
  if (action === 'APPROVE') {
    return prisma.booking.update({
      where: { id: booking.id },
      data: {
        status: BookingStatus.APPROVED,
        reviewNote: note,
        reviewedAt: now,
        reviewedBy: adminId,
      },
    });
  }

  // 驳回：释放时段锁 + 全额原路退款（如有支付）
  const paidPayment = booking.payments[0];
  let refundProviderId = '';
  if (paidPayment && booking.totalFeeCents > 0) {
    const refundNo = generateOrderNo('REF');
    const refundRes = await getPaymentProvider().refund({
      refundNo,
      paymentNo: paidPayment.paymentNo,
      providerTxId: paidPayment.providerTxId,
      totalAmountCents: paidPayment.amountCents,
      refundAmountCents: booking.totalFeeCents,
      reason: `审核驳回全额退款：${note || '未通过审核'}`,
    });
    refundProviderId = refundRes.providerRefundId;

    return prisma.$transaction(async (tx) => {
      await tx.bookingSlotLock.deleteMany({ where: { bookingId: booking.id } });
      await tx.refund.create({
        data: {
          refundNo,
          bookingId: booking.id,
          paymentId: paidPayment.id,
          type: RefundType.REVIEW_REJECT,
          rentalRefundCents: booking.rentalFeeCents,
          depositRefundCents: booking.depositFeeCents,
          totalRefundCents: booking.totalFeeCents,
          status:
            refundRes.status === 'SUCCESS' ? RefundStatus.SUCCESS : RefundStatus.PENDING,
          reason: note || '管理员审核驳回',
          providerRefundId: refundProviderId,
          processedAt: refundRes.status === 'SUCCESS' ? now : null,
          operatorAdminId: adminId,
        },
      });
      return tx.booking.update({
        where: { id: booking.id },
        data: {
          status: BookingStatus.REJECTED,
          depositStatus:
            booking.depositFeeCents > 0 ? DepositStatus.REFUNDED : DepositStatus.NONE,
          depositRefundedCents: booking.depositFeeCents,
          depositSettledAt: booking.depositFeeCents > 0 ? now : null,
          depositSettledBy: booking.depositFeeCents > 0 ? adminId : '',
          reviewNote: note,
          reviewedAt: now,
          reviewedBy: adminId,
        },
      });
    });
  }

  // 免费免押订单驳回仅释放锁
  return prisma.$transaction(async (tx) => {
    await tx.bookingSlotLock.deleteMany({ where: { bookingId: booking.id } });
    return tx.booking.update({
      where: { id: booking.id },
      data: {
        status: BookingStatus.REJECTED,
        reviewNote: note,
        reviewedAt: now,
        reviewedBy: adminId,
      },
    });
  });
}

export async function previewCancelBooking(params: {
  bookingId: string;
  userId?: string;
  now?: Date;
}) {
  const { bookingId, userId, now = new Date() } = params;
  const booking = await prisma.booking.findUnique({ where: { id: bookingId } });
  if (!booking) throw new NotFoundError('预约单不存在');
  if (userId && booking.userId !== userId) throw new ForbiddenError();

  const cancellable = new Set<string>([
    BookingStatus.PENDING_PAYMENT,
    BookingStatus.PENDING_REVIEW,
    BookingStatus.APPROVED,
  ]);
  if (!cancellable.has(booking.status)) {
    throw new AppError('当前预约状态不可取消', 400);
  }

  const policySnapshot: RefundPolicySnapshot = JSON.parse(booking.policySnapshotJson);
  const hoursBefore = hoursUntilSlot(booking.bookingDate, booking.startMinute, now);

  const calc = calculateCancelRefund({
    bookingStatus: booking.status as BookingStatus,
    rentalFeeCents: booking.rentalFeeCents,
    depositFeeCents: booking.depositFeeCents,
    policySnapshot,
    hoursBeforeStart: hoursBefore,
  });

  return {
    bookingId: booking.id,
    bookingNo: booking.bookingNo,
    hoursBeforeStart: Math.max(0, Number(hoursBefore.toFixed(1))),
    rentalFeeCents: booking.rentalFeeCents,
    depositFeeCents: booking.depositFeeCents,
    ...calc,
  };
}

export async function cancelBooking(params: {
  bookingId: string;
  userId?: string;
  reason?: string;
  now?: Date;
}) {
  const { bookingId, userId, reason = '用户主动取消', now = new Date() } = params;
  const preview = await previewCancelBooking({ bookingId, userId, now });

  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: {
      payments: { where: { status: PaymentStatus.PAID }, orderBy: { createdAt: 'desc' } },
    },
  });
  if (!booking) throw new NotFoundError('预约单不存在');

  const paidPayment = booking.payments[0];
  let refundRes: { status: string; providerRefundId: string } | null = null;
  const refundNo = generateOrderNo('REF');

  if (paidPayment && preview.totalRefundCents > 0) {
    refundRes = await getPaymentProvider().refund({
      refundNo,
      paymentNo: paidPayment.paymentNo,
      providerTxId: paidPayment.providerTxId,
      totalAmountCents: paidPayment.amountCents,
      refundAmountCents: preview.totalRefundCents,
      reason: `${reason}（${preview.matchedRuleText}）`,
    });
  }

  return prisma.$transaction(async (tx) => {
    await tx.bookingSlotLock.deleteMany({ where: { bookingId: booking.id } });
    if (booking.status === BookingStatus.PENDING_PAYMENT) {
      await tx.payment.updateMany({
        where: { bookingId: booking.id, status: PaymentStatus.PENDING },
        data: { status: PaymentStatus.CLOSED },
      });
    }

    if (paidPayment && preview.totalRefundCents > 0 && refundRes) {
      await tx.refund.create({
        data: {
          refundNo,
          bookingId: booking.id,
          paymentId: paidPayment.id,
          type: RefundType.USER_CANCEL,
          rentalRefundCents: preview.rentalRefundCents,
          depositRefundCents: preview.depositRefundCents,
          totalRefundCents: preview.totalRefundCents,
          status:
            refundRes.status === 'SUCCESS' ? RefundStatus.SUCCESS : RefundStatus.PENDING,
          reason: `${reason}：${preview.matchedRuleText}`,
          providerRefundId: refundRes.providerRefundId,
          processedAt: refundRes.status === 'SUCCESS' ? now : null,
        },
      });
    }

    let nextDepositStatus = booking.depositStatus;
    if (booking.status === BookingStatus.PENDING_PAYMENT) {
      nextDepositStatus =
        booking.depositFeeCents > 0 ? DepositStatus.CANCELLED : DepositStatus.NONE;
    } else if (booking.depositFeeCents > 0) {
      nextDepositStatus =
        preview.depositRefundCents > 0
          ? DepositStatus.REFUNDED
          : DepositStatus.FORFEITED;
    }

    return tx.booking.update({
      where: { id: booking.id },
      data: {
        status: BookingStatus.CANCELLED,
        depositStatus: nextDepositStatus,
        depositRefundedCents: preview.depositRefundCents,
        depositDeductedCents: Math.max(0, booking.depositFeeCents - preview.depositRefundCents),
        depositSettledAt: booking.depositFeeCents > 0 ? now : null,
        cancelReason: reason,
        cancelledAt: now,
      },
    });
  });
}

export async function markBookingRecordingOutcome(params: {
  bookingId: string;
  outcome: 'COMPLETED' | 'NO_SHOW';
}) {
  const { bookingId, outcome } = params;
  const booking = await prisma.booking.findUnique({ where: { id: bookingId } });
  if (!booking) throw new NotFoundError('预约单不存在');
  if (booking.status !== BookingStatus.APPROVED) {
    throw new AppError('仅已通过审核的预约可标记录制完成或爽约', 400);
  }

  return prisma.booking.update({
    where: { id: booking.id },
    data: {
      status: outcome === 'COMPLETED' ? BookingStatus.COMPLETED : BookingStatus.NO_SHOW,
    },
  });
}

export async function settleBookingDeposit(params: {
  bookingId: string;
  adminId: string;
  deductCents: number;
  reason?: string;
}) {
  const { bookingId, adminId, deductCents, reason = '' } = params;

  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: {
      payments: { where: { status: PaymentStatus.PAID }, orderBy: { createdAt: 'desc' } },
    },
  });
  if (!booking) throw new NotFoundError('预约单不存在');

  if (
    booking.status !== BookingStatus.COMPLETED &&
    booking.status !== BookingStatus.NO_SHOW
  ) {
    throw new AppError('请先确认录制完成或标记爽约后，再结算押金', 400);
  }

  if (booking.depositStatus !== DepositStatus.HELD) {
    throw new AppError('当前预约押金不是待退还状态', 400);
  }

  if (deductCents < 0 || deductCents > booking.depositFeeCents) {
    throw new AppError(`扣款金额需在 0 ~ ${booking.depositFeeCents} 分之间`, 400);
  }
  if (deductCents > 0 && !reason.trim()) {
    throw new AppError('扣除押金时必须填写扣款说明', 400);
  }

  const refundCents = booking.depositFeeCents - deductCents;
  const now = new Date();
  const paidPayment = booking.payments[0];

  let refundRes: { status: string; providerRefundId: string } | null = null;
  const refundNo = generateOrderNo('REF');

  if (refundCents > 0) {
    if (!paidPayment) {
      throw new AppError('未找到关联已支付流水，无法执行原路退还', 400);
    }
    refundRes = await getPaymentProvider().refund({
      refundNo,
      paymentNo: paidPayment.paymentNo,
      providerTxId: paidPayment.providerTxId,
      totalAmountCents: paidPayment.amountCents,
      refundAmountCents: refundCents,
      reason: deductCents > 0 ? `押金扣除部分后退还：${reason}` : '录制完成全额退还押金',
    });
  }

  let nextDepositStatus: DepositStatus = DepositStatus.REFUNDED;
  if (deductCents === booking.depositFeeCents) {
    nextDepositStatus = DepositStatus.FORFEITED;
  } else if (deductCents > 0) {
    nextDepositStatus = DepositStatus.PARTIALLY_REFUNDED;
  }

  return prisma.$transaction(async (tx) => {
    if (refundCents > 0 && paidPayment && refundRes) {
      await tx.refund.create({
        data: {
          refundNo,
          bookingId: booking.id,
          paymentId: paidPayment.id,
          type: RefundType.DEPOSIT_RELEASE,
          rentalRefundCents: 0,
          depositRefundCents: refundCents,
          totalRefundCents: refundCents,
          status:
            refundRes.status === 'SUCCESS' ? RefundStatus.SUCCESS : RefundStatus.PENDING,
          reason: deductCents > 0 ? `部分扣款(${deductCents}分)：${reason}` : '全额退还押金',
          providerRefundId: refundRes.providerRefundId,
          processedAt: refundRes.status === 'SUCCESS' ? now : null,
          operatorAdminId: adminId,
        },
      });
    }

    return tx.booking.update({
      where: { id: booking.id },
      data: {
        depositStatus: nextDepositStatus,
        depositRefundedCents: refundCents,
        depositDeductedCents: deductCents,
        depositSettleReason: reason || (deductCents === 0 ? '设备完好，全额退还' : ''),
        depositSettledAt: now,
        depositSettledBy: adminId,
      },
    });
  });
}
