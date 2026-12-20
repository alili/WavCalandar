import { describe, expect, it } from 'vitest';
import {
  BookingStatus,
  DayType,
  DepositMode,
  PricingMode,
  SlotState,
  calculateAvailabilitySlots,
  calculateBookingQuote,
  calculateCancelRefund,
  resolveDayType,
  validateTimeRulesNoOverlap,
} from '../src/index.js';

const baseStudio = {
  id: 'studio-a',
  maxCapacity: 6,
  slotGranularityMinutes: 30,
  minDurationMinutes: 60,
  maxDurationMinutes: 240,
  minAdvanceHours: 1,
  maxAdvanceDays: 30,
  bufferMinutes: 30,
  pricingMode: PricingMode.PAID,
  depositMode: DepositMode.FIXED,
  depositAmountCents: 20000,
  depositPercent: 0,
};

const baseRules = [
  {
    dayType: DayType.WORKDAY,
    startMinute: 540, // 09:00
    endMinute: 1080, // 18:00
    hourlyPriceCents: 16000, // 160元/h
    isEnabled: true,
  },
  {
    dayType: DayType.WORKDAY,
    startMinute: 1080, // 18:00
    endMinute: 1320, // 22:00
    hourlyPriceCents: 22000, // 220元/h
    isEnabled: true,
  },
  {
    dayType: DayType.WEEKEND_HOLIDAY,
    startMinute: 600, // 10:00
    endMinute: 1320, // 22:00
    hourlyPriceCents: 28000, // 280元/h
    isEnabled: true,
  },
];

describe('resolveDayType', () => {
  it('正确判定自然日与节假日覆写', () => {
    // 2026-12-21 周一，2026-12-26 周六
    expect(resolveDayType('2026-12-21')).toBe(DayType.WORKDAY);
    expect(resolveDayType('2026-12-26')).toBe(DayType.WEEKEND_HOLIDAY);

    const overrides = {
      '2026-12-21': DayType.WEEKEND_HOLIDAY,
      '2026-12-26': DayType.WORKDAY, // 调休上班
      '2026-12-25': DayType.CLOSED,
    };
    expect(resolveDayType('2026-12-21', overrides)).toBe(DayType.WEEKEND_HOLIDAY);
    expect(resolveDayType('2026-12-26', overrides)).toBe(DayType.WORKDAY);
    expect(resolveDayType('2026-12-25', overrides)).toBe(DayType.CLOSED);
  });
});

describe('validateTimeRulesNoOverlap', () => {
  it('检测重叠时段与粒度对齐', () => {
    expect(validateTimeRulesNoOverlap(baseRules, 30)).toBeNull();
    expect(
      validateTimeRulesNoOverlap(
        [
          {
            dayType: DayType.WORKDAY,
            startMinute: 540,
            endMinute: 660,
            hourlyPriceCents: 10000,
            isEnabled: true,
          },
          {
            dayType: DayType.WORKDAY,
            startMinute: 630,
            endMinute: 720,
            hourlyPriceCents: 10000,
            isEnabled: true,
          },
        ],
        30,
      ),
    ).toContain('重叠');
  });
});

describe('calculateAvailabilitySlots & calculateBookingQuote', () => {
  const now = new Date('2026-12-20T01:00:00Z'); // +08:00 为 2026-12-20 09:00

  it('跨工作日价格带计价并包含换场缓冲锁片', () => {
    // 预约 2026-12-21 (周一) 17:00 ~ 19:00（跨 18:00 价格带）
    const quote = calculateBookingQuote({
      studio: baseStudio,
      bookingDate: '2026-12-21',
      dayType: DayType.WORKDAY,
      timeRules: baseRules,
      blackouts: [],
      lockedMinutes: [],
      startMinute: 1020, // 17:00
      endMinute: 1140, // 19:00
      participantCount: 4,
      now,
    });

    // 17:00-18:00 (160) + 18:00-19:00 (220) = 380元 = 38000分
    expect(quote.rentalFeeCents).toBe(38000);
    expect(quote.depositFeeCents).toBe(20000);
    expect(quote.totalFeeCents).toBe(58000);
    expect(quote.priceBreakdown).toHaveLength(2);
    // 1020, 1050, 1080, 1110 + 缓冲 1140
    expect(quote.lockedSlots).toEqual([1020, 1050, 1080, 1110, 1140]);
  });

  it('支持免费+固定押金、付费+比例押金、免费+免押金组合', () => {
    const freeWithDeposit = calculateBookingQuote({
      studio: { ...baseStudio, pricingMode: PricingMode.FREE, depositMode: DepositMode.FIXED, depositAmountCents: 10000 },
      bookingDate: '2026-12-21',
      dayType: DayType.WORKDAY,
      timeRules: baseRules,
      blackouts: [],
      lockedMinutes: [],
      startMinute: 600,
      endMinute: 720,
      participantCount: 2,
      now,
    });
    expect(freeWithDeposit.rentalFeeCents).toBe(0);
    expect(freeWithDeposit.depositFeeCents).toBe(10000);
    expect(freeWithDeposit.totalFeeCents).toBe(10000);

    const paidWithPercent = calculateBookingQuote({
      studio: { ...baseStudio, pricingMode: PricingMode.PAID, depositMode: DepositMode.PERCENTAGE, depositPercent: 50 },
      bookingDate: '2026-12-26',
      dayType: DayType.WEEKEND_HOLIDAY,
      timeRules: baseRules,
      blackouts: [],
      lockedMinutes: [],
      startMinute: 600,
      endMinute: 720, // 2h * 280 = 560元
      participantCount: 2,
      now,
    });
    expect(paidWithPercent.rentalFeeCents).toBe(56000);
    expect(paidWithPercent.depositFeeCents).toBe(28000);

    const freeNoDeposit = calculateBookingQuote({
      studio: { ...baseStudio, pricingMode: PricingMode.FREE, depositMode: DepositMode.FREE },
      bookingDate: '2026-12-21',
      dayType: DayType.WORKDAY,
      timeRules: baseRules,
      blackouts: [],
      lockedMinutes: [],
      startMinute: 600,
      endMinute: 720,
      participantCount: 2,
      now,
    });
    expect(freeNoDeposit.totalFeeCents).toBe(0);
  });

  it('校验最短/最长时长、人数上限、缓冲冲突与屏蔽片', () => {
    expect(() =>
      calculateBookingQuote({
        studio: baseStudio,
        bookingDate: '2026-12-21',
        dayType: DayType.WORKDAY,
        timeRules: baseRules,
        blackouts: [],
        lockedMinutes: [],
        startMinute: 600,
        endMinute: 630, // 30m < min 60m
        participantCount: 2,
        now,
      }),
    ).toThrow(/最短/);

    expect(() =>
      calculateBookingQuote({
        studio: baseStudio,
        bookingDate: '2026-12-21',
        dayType: DayType.WORKDAY,
        timeRules: baseRules,
        blackouts: [],
        lockedMinutes: [],
        startMinute: 600,
        endMinute: 720,
        participantCount: 9, // > 6
        now,
      }),
    ).toThrow(/人数/);

    // 12:00 已被占用，预约 10:00~12:00 虽本身不重合但 12:00 是 30m 缓冲片
    expect(() =>
      calculateBookingQuote({
        studio: baseStudio,
        bookingDate: '2026-12-21',
        dayType: DayType.WORKDAY,
        timeRules: baseRules,
        blackouts: [],
        lockedMinutes: [720],
        startMinute: 600,
        endMinute: 720,
        participantCount: 2,
        now,
      }),
    ).toThrow(/缓冲/);

    const slots = calculateAvailabilitySlots({
      studio: baseStudio,
      bookingDate: '2026-12-21',
      dayType: DayType.WORKDAY,
      timeRules: baseRules,
      blackouts: [{ startMinute: 600, endMinute: 660, reason: '设备检修' }],
      lockedMinutes: [720],
      now,
    });
    expect(slots.find((s) => s.startMinute === 600)?.state).toBe(SlotState.BLACKOUT);
    expect(slots.find((s) => s.startMinute === 720)?.state).toBe(SlotState.BOOKED);
  });
});

describe('calculateCancelRefund', () => {
  const policy = {
    name: '标准阶梯退费',
    fullRefundBeforeApproval: true,
    refundDepositOnCancel: true,
    tiers: [
      { minHoursBeforeStart: 24, rentalRefundPercent: 100 },
      { minHoursBeforeStart: 12, rentalRefundPercent: 50 },
    ],
  };

  it('按状态和距开录时间计算阶梯退费', () => {
    // 待审核前取消：全退
    const beforeReview = calculateCancelRefund({
      bookingStatus: BookingStatus.PENDING_REVIEW,
      rentalFeeCents: 30000,
      depositFeeCents: 20000,
      policySnapshot: policy,
      hoursBeforeStart: 2,
    });
    expect(beforeReview.totalRefundCents).toBe(50000);

    // 审核通过后 >= 24h：退 100% + 押金
    const over24h = calculateCancelRefund({
      bookingStatus: BookingStatus.APPROVED,
      rentalFeeCents: 30000,
      depositFeeCents: 20000,
      policySnapshot: policy,
      hoursBeforeStart: 24,
    });
    expect(over24h.rentalRefundCents).toBe(30000);
    expect(over24h.depositRefundCents).toBe(20000);

    // 12h ~ 24h：退 50% + 押金
    const between12And24 = calculateCancelRefund({
      bookingStatus: BookingStatus.APPROVED,
      rentalFeeCents: 30000,
      depositFeeCents: 20000,
      policySnapshot: policy,
      hoursBeforeStart: 18,
    });
    expect(between12And24.rentalRefundCents).toBe(15000);
    expect(between12And24.depositRefundCents).toBe(20000);

    // < 12h：租金 0 + 押金全退
    const under12h = calculateCancelRefund({
      bookingStatus: BookingStatus.APPROVED,
      rentalFeeCents: 30000,
      depositFeeCents: 20000,
      policySnapshot: policy,
      hoursBeforeStart: 5,
    });
    expect(under12h.rentalRefundCents).toBe(0);
    expect(under12h.depositRefundCents).toBe(20000);
  });
});
