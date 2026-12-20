import {
  DayType,
  DepositMode,
  PricingMode,
  addDays,
  calculateAvailabilitySlots,
  calculateBookingQuote,
  getChinaDateTime,
  resolveDayType,
} from '@wavcalandar/shared';
import { AppError, NotFoundError } from '../lib/errors.js';
import { prisma } from '../lib/prisma.js';
import { releaseExpiredBookings } from './expiry.service.js';

export async function getDayTypeOverrideMap(dates: string[]) {
  if (dates.length === 0) return {};
  const overrides = await prisma.calendarDayOverride.findMany({
    where: { date: { in: dates } },
  });
  const map: Record<string, { dayType: DayType; label: string }> = {};
  for (const o of overrides) {
    map[o.date] = {
      dayType: o.dayType as DayType,
      label: o.label,
    };
  }
  return map;
}

export async function getStudioAvailability(
  studioId: string,
  bookingDate: string,
  now: Date = new Date(),
) {
  await releaseExpiredBookings(studioId);

  const studio = await prisma.studio.findUnique({
    where: { id: studioId },
    include: {
      timeRules: true,
      blackouts: { where: { date: bookingDate } },
      slotLocks: { where: { bookingDate } },
    },
  });

  if (!studio) {
    throw new NotFoundError('录音间不存在');
  }

  const override = await prisma.calendarDayOverride.findUnique({
    where: { date: bookingDate },
  });
  const dayType = resolveDayType(
    bookingDate,
    override ? { [bookingDate]: override.dayType as DayType } : undefined,
  );

  const slots = calculateAvailabilitySlots({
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
    lockedMinutes: studio.slotLocks.map((l) => l.slotMinute),
    now,
  });

  return {
    studioId: studio.id,
    bookingDate,
    dayType,
    dayLabel: override?.label || '',
    slotGranularityMinutes: studio.slotGranularityMinutes,
    minDurationMinutes: studio.minDurationMinutes,
    maxDurationMinutes: studio.maxDurationMinutes,
    bufferMinutes: studio.bufferMinutes,
    slots,
  };
}

export async function getStudioUpcomingDays(
  studioId: string,
  days = 14,
  now: Date = new Date(),
) {
  const studio = await prisma.studio.findUnique({
    where: { id: studioId },
    select: { id: true, maxAdvanceDays: true },
  });
  if (!studio) throw new NotFoundError('录音间不存在');

  const count = Math.min(days, studio.maxAdvanceDays + 1);
  const { dateStr: today } = getChinaDateTime(now);
  const dates = Array.from({ length: count }, (_, idx) => addDays(today, idx));
  const overrideMap = await getDayTypeOverrideMap(dates);

  return dates.map((d) => {
    const ov = overrideMap[d];
    const dayType = resolveDayType(d, overrideMap);
    return {
      date: d,
      dayType,
      label: ov?.label || '',
    };
  });
}

export async function quoteStudioBooking(params: {
  studioId: string;
  bookingDate: string;
  startMinute: number;
  endMinute: number;
  participantCount: number;
  now?: Date;
}) {
  const { studioId, bookingDate, startMinute, endMinute, participantCount, now = new Date() } =
    params;

  await releaseExpiredBookings(studioId);

  const studio = await prisma.studio.findUnique({
    where: { id: studioId },
    include: {
      timeRules: true,
      blackouts: { where: { date: bookingDate } },
      slotLocks: { where: { bookingDate } },
    },
  });

  if (!studio) {
    throw new NotFoundError('录音间不存在');
  }

  const override = await prisma.calendarDayOverride.findUnique({
    where: { date: bookingDate },
  });
  const dayType = resolveDayType(
    bookingDate,
    override ? { [bookingDate]: override.dayType as DayType } : undefined,
  );

  try {
    return calculateBookingQuote({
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
      lockedMinutes: studio.slotLocks.map((l) => l.slotMinute),
      startMinute,
      endMinute,
      participantCount,
      now,
    });
  } catch (err) {
    if (err instanceof Error) {
      throw new AppError(err.message, 400, 'QUOTE_FAILED');
    }
    throw err;
  }
}
