import { BookingStatus } from './enums.js';
import type { RefundTier } from './schemas.js';

export interface RefundPolicySnapshot {
  id?: string;
  name: string;
  fullRefundBeforeApproval: boolean;
  refundDepositOnCancel: boolean;
  tiers: RefundTier[];
}

export interface CancelRefundResult {
  rentalRefundPercent: number;
  rentalRefundCents: number;
  depositRefundCents: number;
  totalRefundCents: number;
  matchedRuleText: string;
}

/**
 * 依据订单状态、阶梯退费快照与距开录剩余小时数，计算取消预约的应退租金与押金
 */
export function calculateCancelRefund(params: {
  bookingStatus: BookingStatus;
  rentalFeeCents: number;
  depositFeeCents: number;
  policySnapshot: RefundPolicySnapshot;
  hoursBeforeStart: number;
}): CancelRefundResult {
  const {
    bookingStatus,
    rentalFeeCents,
    depositFeeCents,
    policySnapshot,
    hoursBeforeStart,
  } = params;

  if (bookingStatus === BookingStatus.PENDING_PAYMENT) {
    return {
      rentalRefundPercent: 0,
      rentalRefundCents: 0,
      depositRefundCents: 0,
      totalRefundCents: 0,
      matchedRuleText: '订单尚未支付，直接取消释放时段',
    };
  }

  if (
    bookingStatus === BookingStatus.PENDING_REVIEW &&
    policySnapshot.fullRefundBeforeApproval
  ) {
    return {
      rentalRefundPercent: 100,
      rentalRefundCents: rentalFeeCents,
      depositRefundCents: depositFeeCents,
      totalRefundCents: rentalFeeCents + depositFeeCents,
      matchedRuleText: '审核前取消，按规则全额退还租金与押金',
    };
  }

  const sortedTiers = [...(policySnapshot.tiers ?? [])].sort(
    (a, b) => b.minHoursBeforeStart - a.minHoursBeforeStart,
  );
  const matchedTier = sortedTiers.find(
    (t) => hoursBeforeStart >= t.minHoursBeforeStart,
  );

  const rentalRefundPercent = matchedTier ? matchedTier.rentalRefundPercent : 0;
  const rentalRefundCents = Math.round((rentalFeeCents * rentalRefundPercent) / 100);
  const depositRefundCents = policySnapshot.refundDepositOnCancel ? depositFeeCents : 0;

  let matchedRuleText: string;
  if (matchedTier) {
    matchedRuleText = `距开录 ≥ ${matchedTier.minHoursBeforeStart} 小时，租金退还 ${rentalRefundPercent}%${
      policySnapshot.refundDepositOnCancel ? '，押金全退' : '，押金不退'
    }`;
  } else {
    matchedRuleText = `距开录不足最小可退时长，租金退还 0%${
      policySnapshot.refundDepositOnCancel ? '，押金全退' : '，押金不退'
    }`;
  }

  return {
    rentalRefundPercent,
    rentalRefundCents,
    depositRefundCents,
    totalRefundCents: rentalRefundCents + depositRefundCents,
    matchedRuleText,
  };
}

/**
 * 将退费规则模板格式化为人类可读的摘要列表
 */
export function formatRefundPolicySummary(policy: RefundPolicySnapshot): string[] {
  const lines: string[] = [];
  if (policy.fullRefundBeforeApproval) {
    lines.push('管理员审核前随时取消：租金与押金 100% 全额退还');
  }
  const sorted = [...policy.tiers].sort(
    (a, b) => b.minHoursBeforeStart - a.minHoursBeforeStart,
  );
  for (const tier of sorted) {
    lines.push(
      `开录前 ${tier.minHoursBeforeStart} 小时以上取消：退还租金 ${tier.rentalRefundPercent}%`,
    );
  }
  if (sorted.length > 0) {
    const minHour = sorted[sorted.length - 1].minHoursBeforeStart;
    lines.push(`开录前 ${minHour} 小时内取消：不退还租金`);
  }
  lines.push(
    policy.refundDepositOnCancel
      ? '取消预约时已缴押金全额退还；管理员审核驳回一律全额退还'
      : '已审核通过后取消，押金按规则不予退还',
  );
  return lines;
}
