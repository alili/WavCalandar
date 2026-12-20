import { Hono } from 'hono';
import {
  DayType,
  PricingMode,
  StudioStatus,
  bookingQuoteSchema,
  dateStrSchema,
  getChinaDateTime,
} from '@wavcalandar/shared';
import { NotFoundError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import {
  getStudioAvailability,
  getStudioUpcomingDays,
  quoteStudioBooking,
} from '../../services/availability.service.js';

export const miniappStudioRoutes = new Hono()
  .get('/', async (c) => {
    const pricingMode = c.req.query('pricingMode');
    const studios = await prisma.studio.findMany({
      where: {
        status: StudioStatus.PUBLISHED,
        ...(pricingMode ? { pricingMode } : {}),
      },
      orderBy: { createdAt: 'asc' },
      include: {
        timeRules: { where: { isEnabled: true }, orderBy: { startMinute: 'asc' } },
        refundPolicy: { select: { id: true, name: true } },
      },
    });

    const items = studios.map((s) => {
      const workdayRules = s.timeRules.filter((r) => r.dayType === DayType.WORKDAY);
      const holidayRules = s.timeRules.filter(
        (r) => r.dayType === DayType.WEEKEND_HOLIDAY,
      );
      const minWorkdayHourlyCents =
        s.pricingMode === PricingMode.FREE || workdayRules.length === 0
          ? 0
          : Math.min(...workdayRules.map((r) => r.hourlyPriceCents));
      const minHolidayHourlyCents =
        s.pricingMode === PricingMode.FREE || holidayRules.length === 0
          ? 0
          : Math.min(...holidayRules.map((r) => r.hourlyPriceCents));

      return {
        id: s.id,
        name: s.name,
        slug: s.slug,
        description: s.description,
        address: s.address,
        coverUrl: s.coverUrl,
        maxCapacity: s.maxCapacity,
        equipmentTags: JSON.parse(s.equipmentTagsJson || '[]') as string[],
        slotGranularityMinutes: s.slotGranularityMinutes,
        minDurationMinutes: s.minDurationMinutes,
        maxDurationMinutes: s.maxDurationMinutes,
        pricingMode: s.pricingMode,
        depositMode: s.depositMode,
        depositAmountCents: s.depositAmountCents,
        depositPercent: s.depositPercent,
        minWorkdayHourlyCents,
        minHolidayHourlyCents,
        refundPolicyName: s.refundPolicy?.name || '标准退费规则',
      };
    });

    return c.json({ items });
  })
  .get('/:id', async (c) => {
    const studio = await prisma.studio.findFirst({
      where: { id: c.req.param('id'), status: StudioStatus.PUBLISHED },
      include: {
        timeRules: {
          where: { isEnabled: true },
          orderBy: [{ dayType: 'asc' }, { startMinute: 'asc' }],
        },
        refundPolicy: true,
      },
    });
    if (!studio) throw new NotFoundError('录音间不存在或已下架');

    const upcomingDays = await getStudioUpcomingDays(studio.id, 14);

    return c.json({
      studio: {
        ...studio,
        gallery: JSON.parse(studio.galleryJson || '[]') as string[],
        equipmentTags: JSON.parse(studio.equipmentTagsJson || '[]') as string[],
        refundPolicy: studio.refundPolicy
          ? {
              ...studio.refundPolicy,
              tiers: JSON.parse(studio.refundPolicy.tiersJson || '[]'),
            }
          : null,
      },
      upcomingDays,
    });
  })
  .get('/:id/availability', async (c) => {
    const dateParam = c.req.query('date') || getChinaDateTime().dateStr;
    const bookingDate = dateStrSchema.parse(dateParam);
    const data = await getStudioAvailability(c.req.param('id'), bookingDate);
    return c.json(data);
  })
  .post('/:id/quote', async (c) => {
    const body = bookingQuoteSchema.parse(await c.req.json());
    const quote = await quoteStudioBooking({
      studioId: c.req.param('id'),
      bookingDate: body.bookingDate,
      startMinute: body.startMinute,
      endMinute: body.endMinute,
      participantCount: body.participantCount,
    });
    return c.json({ quote });
  });
