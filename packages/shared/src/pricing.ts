import { DayType, DepositMode, PricingMode, SlotState } from './enums.js';
import { chinaSlotToUtcMs, diffDays, getChinaDateTime, minutesToHHmm } from './time.js';

export interface StudioPricingConfig {
  id: string;
  maxCapacity: number;
  slotGranularityMinutes: number;
  minDurationMinutes: number;
  maxDurationMinutes: number;
  minAdvanceHours: number;
  maxAdvanceDays: number;
  bufferMinutes: number;
  pricingMode: PricingMode;
  depositMode: DepositMode;
  depositAmountCents: number;
  depositPercent: number;
}

export interface TimeRuleSegment {
  dayType: DayType;
  startMinute: number;
  endMinute: number;
  hourlyPriceCents: number;
  isEnabled: boolean;
}

export interface BlackoutRange {
  startMinute: number;
  endMinute: number;
  reason?: string;
}

export interface AvailabilitySlot {
  startMinute: number;
  endMinute: number;
  label: string;
  state: SlotState;
  hourlyPriceCents: number;
  slotPriceCents: number;
}

export interface PriceBreakdownItem {
  startMinute: number;
  endMinute: number;
  label: string;
  hourlyPriceCents: number;
  durationMinutes: number;
  amountCents: number;
}

export interface BookingQuoteResult {
  bookingDate: string;
  dayType: DayType;
  startMinute: number;
  endMinute: number;
  durationMinutes: number;
  rentalFeeCents: number;
  depositFeeCents: number;
  totalFeeCents: number;
  priceBreakdown: PriceBreakdownItem[];
  lockedSlots: number[];
}

export class QuoteValidationError extends Error {
  constructor(
    message: string,
    public readonly code: string = 'INVALID_QUOTE',
  ) {
    super(message);
    this.name = 'QuoteValidationError';
  }
}

/**
 * 计算某录音间在指定日期下的时间片可用性与价格列表
 */
export function calculateAvailabilitySlots(params: {
  studio: StudioPricingConfig;
  bookingDate: string;
  dayType: DayType;
  timeRules: TimeRuleSegment[];
  blackouts: BlackoutRange[];
  lockedMinutes: Iterable<number>;
  now?: Date;
}): AvailabilitySlot[] {
  const { studio, bookingDate, dayType, timeRules, blackouts, lockedMinutes, now = new Date() } =
    params;

  if (dayType === DayType.CLOSED) {
    return [];
  }

  const matchedRules = timeRules
    .filter((r) => r.isEnabled && r.dayType === dayType)
    .sort((a, b) => a.startMinute - b.startMinute);

  if (matchedRules.length === 0) {
    return [];
  }

  const lockedSet = new Set(lockedMinutes);
  const { dateStr: todayStr, utcMs: nowMs } = getChinaDateTime(now);
  const dayOffset = diffDays(todayStr, bookingDate);
  const minAdvanceMs = nowMs + studio.minAdvanceHours * 60 * 60 * 1000;
  const granularity = studio.slotGranularityMinutes;

  const slots: AvailabilitySlot[] = [];

  for (const rule of matchedRules) {
    for (let m = rule.startMinute; m + granularity <= rule.endMinute; m += granularity) {
      const slotStartMs = chinaSlotToUtcMs(bookingDate, m);
      const isBlackout = blackouts.some((b) => m < b.endMinute && m + granularity > b.startMinute);
      const isLocked = lockedSet.has(m);

      let state: SlotState = SlotState.AVAILABLE;
      if (dayOffset < 0 || slotStartMs <= nowMs) {
        state = SlotState.PAST;
      } else if (dayOffset > studio.maxAdvanceDays || slotStartMs < minAdvanceMs) {
        state = SlotState.OUT_OF_WINDOW;
      } else if (isLocked) {
        state = SlotState.BOOKED;
      } else if (isBlackout) {
        state = SlotState.BLACKOUT;
      }

      const hourlyPriceCents = studio.pricingMode === PricingMode.FREE ? 0 : rule.hourlyPriceCents;
      const slotPriceCents = Math.round((hourlyPriceCents * granularity) / 60);

      slots.push({
        startMinute: m,
        endMinute: m + granularity,
        label: `${minutesToHHmm(m)}-${minutesToHHmm(m + granularity)}`,
        state,
        hourlyPriceCents,
        slotPriceCents,
      });
    }
  }

  return slots;
}

/**
 * 校验并试算用户选定连续区间的租金、押金、分片明细与待锁定时间片
 */
export function calculateBookingQuote(params: {
  studio: StudioPricingConfig;
  bookingDate: string;
  dayType: DayType;
  timeRules: TimeRuleSegment[];
  blackouts: BlackoutRange[];
  lockedMinutes: Iterable<number>;
  startMinute: number;
  endMinute: number;
  participantCount: number;
  now?: Date;
}): BookingQuoteResult {
  const {
    studio,
    bookingDate,
    dayType,
    timeRules,
    blackouts,
    lockedMinutes,
    startMinute,
    endMinute,
    participantCount,
    now = new Date(),
  } = params;

  if (dayType === DayType.CLOSED) {
    throw new QuoteValidationError('所选日期为闭馆停业日，暂不可预约', 'DAY_CLOSED');
  }

  if (participantCount < 1 || participantCount > studio.maxCapacity) {
    throw new QuoteValidationError(
      `录制人数需在 1 ~ ${studio.maxCapacity} 人之间`,
      'CAPACITY_EXCEEDED',
    );
  }

  const granularity = studio.slotGranularityMinutes;
  if (
    endMinute <= startMinute ||
    startMinute % granularity !== 0 ||
    endMinute % granularity !== 0
  ) {
    throw new QuoteValidationError('起止时间必须对齐时间片粒度且结束晚于开始', 'INVALID_RANGE');
  }

  const durationMinutes = endMinute - startMinute;
  if (durationMinutes < studio.minDurationMinutes) {
    throw new QuoteValidationError(
      `单次预约最短需 ${studio.minDurationMinutes} 分钟`,
      'DURATION_TOO_SHORT',
    );
  }
  if (durationMinutes > studio.maxDurationMinutes) {
    throw new QuoteValidationError(
      `单次预约最长不超过 ${studio.maxDurationMinutes} 分钟`,
      'DURATION_TOO_LONG',
    );
  }

  const allSlots = calculateAvailabilitySlots({
    studio,
    bookingDate,
    dayType,
    timeRules,
    blackouts,
    lockedMinutes,
    now,
  });
  const slotMap = new Map<number, AvailabilitySlot>();
  for (const s of allSlots) {
    slotMap.set(s.startMinute, s);
  }

  const selectedSlots: AvailabilitySlot[] = [];
  for (let m = startMinute; m < endMinute; m += granularity) {
    const slot = slotMap.get(m);
    if (!slot) {
      throw new QuoteValidationError('所选时段不在录音间开放时间内', 'OUT_OF_HOURS');
    }
    if (slot.state !== SlotState.AVAILABLE) {
      const reasonMap: Record<SlotState, string> = {
        AVAILABLE: '',
        BOOKED: '所选时段包含已被预约的区间',
        BLACKOUT: '所选时段包含维护屏蔽区间',
        PAST: '不能预约已过去的时间',
        OUT_OF_WINDOW: `需提前 ${studio.minAdvanceHours} 小时且在未来 ${studio.maxAdvanceDays} 天内预约`,
      };
      throw new QuoteValidationError(reasonMap[slot.state], `SLOT_${slot.state}`);
    }
    selectedSlots.push(slot);
  }

  // 检查营业时间内的换场缓冲片是否被已有预约占用
  const lockedSlots = selectedSlots.map((s) => s.startMinute);
  if (studio.bufferMinutes > 0) {
    for (
      let bm = endMinute;
      bm < endMinute + studio.bufferMinutes;
      bm += granularity
    ) {
      const bufferSlot = slotMap.get(bm);
      if (bufferSlot) {
        if (bufferSlot.state === SlotState.BOOKED) {
          throw new QuoteValidationError(
            `结束时间后需预留 ${studio.bufferMinutes} 分钟换场缓冲，与后续预约冲突`,
            'BUFFER_CONFLICT',
          );
        }
        lockedSlots.push(bm);
      }
    }
  }

  // 合并相邻同价片，生成费用明细
  const priceBreakdown: PriceBreakdownItem[] = [];
  for (const s of selectedSlots) {
    const last = priceBreakdown[priceBreakdown.length - 1];
    if (last && last.endMinute === s.startMinute && last.hourlyPriceCents === s.hourlyPriceCents) {
      last.endMinute = s.endMinute;
      last.label = `${minutesToHHmm(last.startMinute)}-${minutesToHHmm(last.endMinute)}`;
      last.durationMinutes += granularity;
      last.amountCents += s.slotPriceCents;
    } else {
      priceBreakdown.push({
        startMinute: s.startMinute,
        endMinute: s.endMinute,
        label: s.label,
        hourlyPriceCents: s.hourlyPriceCents,
        durationMinutes: granularity,
        amountCents: s.slotPriceCents,
      });
    }
  }

  const rentalFeeCents =
    studio.pricingMode === PricingMode.FREE
      ? 0
      : priceBreakdown.reduce((sum, item) => sum + item.amountCents, 0);

  let depositFeeCents = 0;
  if (studio.depositMode === DepositMode.FIXED) {
    depositFeeCents = studio.depositAmountCents;
  } else if (studio.depositMode === DepositMode.PERCENTAGE) {
    depositFeeCents = Math.round((rentalFeeCents * studio.depositPercent) / 100);
  }

  return {
    bookingDate,
    dayType,
    startMinute,
    endMinute,
    durationMinutes,
    rentalFeeCents,
    depositFeeCents,
    totalFeeCents: rentalFeeCents + depositFeeCents,
    priceBreakdown,
    lockedSlots,
  };
}
