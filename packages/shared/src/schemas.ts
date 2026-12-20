import { z } from 'zod';
import {
  DayType,
  DepositMode,
  PricingMode,
  StudioStatus,
} from './enums.js';

export const dateStrSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, '日期格式需为 YYYY-MM-DD');

export const refundTierSchema = z.object({
  minHoursBeforeStart: z.number().int().min(0, '提前小时数不能小于 0'),
  rentalRefundPercent: z.number().int().min(0).max(100, '退还比例需在 0~100 之间'),
});
export type RefundTier = z.infer<typeof refundTierSchema>;

export const refundPolicyInputSchema = z.object({
  name: z.string().trim().min(1, '规则名称不能为空').max(60),
  description: z.string().trim().max(300).optional().default(''),
  fullRefundBeforeApproval: z.boolean().default(true),
  refundDepositOnCancel: z.boolean().default(true),
  tiers: z
    .array(refundTierSchema)
    .max(10)
    .refine(
      (tiers) => {
        const hours = tiers.map((t) => t.minHoursBeforeStart);
        return new Set(hours).size === hours.length;
      },
      { message: '阶梯提前小时数不能重复' },
    ),
  isDefault: z.boolean().optional().default(false),
});
export type RefundPolicyInput = z.infer<typeof refundPolicyInputSchema>;

export const studioTimeRuleInputSchema = z
  .object({
    dayType: z.enum([DayType.WORKDAY, DayType.WEEKEND_HOLIDAY]),
    startMinute: z.number().int().min(0).max(1410),
    endMinute: z.number().int().min(30).max(1440),
    hourlyPriceCents: z.number().int().min(0).max(100_000_00),
    isEnabled: z.boolean().default(true),
  })
  .refine((r) => r.endMinute > r.startMinute, {
    message: '结束时间必须晚于开始时间',
  });
export type StudioTimeRuleInput = z.infer<typeof studioTimeRuleInputSchema>;

export function validateTimeRulesNoOverlap(
  rules: StudioTimeRuleInput[],
  granularityMinutes: number,
): string | null {
  for (const r of rules) {
    if (r.startMinute % granularityMinutes !== 0 || r.endMinute % granularityMinutes !== 0) {
      return `时段 ${r.startMinute}~${r.endMinute} 必须对齐时间片粒度（${granularityMinutes}分钟）`;
    }
  }
  const byType: Record<string, StudioTimeRuleInput[]> = {};
  for (const r of rules) {
    if (!r.isEnabled) continue;
    byType[r.dayType] = byType[r.dayType] ?? [];
    byType[r.dayType].push(r);
  }
  for (const [dayType, list] of Object.entries(byType)) {
    const sorted = [...list].sort((a, b) => a.startMinute - b.startMinute);
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].startMinute < sorted[i - 1].endMinute) {
        return `${dayType === DayType.WORKDAY ? '工作日' : '周末/假日'}存在重叠时段`;
      }
    }
  }
  return null;
}

export const studioUpsertSchema = z
  .object({
    name: z.string().trim().min(1, '录音间名称不能为空').max(80),
    slug: z.string().trim().min(1).max(80).optional(),
    description: z.string().trim().max(1000).optional().default(''),
    address: z.string().trim().max(200).optional().default(''),
    coverUrl: z.string().trim().max(500).optional().default(''),
    gallery: z.array(z.string().trim().max(500)).optional().default([]),
    maxCapacity: z.number().int().min(1).max(50),
    equipmentTags: z.array(z.string().trim().min(1).max(40)).optional().default([]),
    status: z
      .enum([StudioStatus.DRAFT, StudioStatus.PUBLISHED, StudioStatus.UNPUBLISHED])
      .optional()
      .default(StudioStatus.DRAFT),
    slotGranularityMinutes: z.union([z.literal(30), z.literal(60)]).default(30),
    minDurationMinutes: z.number().int().min(30).max(720),
    maxDurationMinutes: z.number().int().min(30).max(1440),
    minAdvanceHours: z.number().int().min(0).max(720).default(1),
    maxAdvanceDays: z.number().int().min(1).max(180).default(30),
    bufferMinutes: z.number().int().min(0).max(120).default(0),
    pricingMode: z.enum([PricingMode.FREE, PricingMode.PAID]).default(PricingMode.PAID),
    depositMode: z
      .enum([DepositMode.FREE, DepositMode.FIXED, DepositMode.PERCENTAGE])
      .default(DepositMode.FIXED),
    depositAmountCents: z.number().int().min(0).max(100_000_00).default(0),
    depositPercent: z.number().int().min(0).max(200).default(0),
    paymentTimeoutMinutes: z.number().int().min(5).max(120).default(15),
    refundPolicyId: z.string().trim().min(1).nullable().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.minDurationMinutes > val.maxDurationMinutes) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: '最短预约时长不能大于最长预约时长',
        path: ['minDurationMinutes'],
      });
    }
    if (val.minDurationMinutes % val.slotGranularityMinutes !== 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: '最短预约时长必须是时间片粒度的整数倍',
        path: ['minDurationMinutes'],
      });
    }
    if (val.maxDurationMinutes % val.slotGranularityMinutes !== 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: '最长预约时长必须是时间片粒度的整数倍',
        path: ['maxDurationMinutes'],
      });
    }
    if (val.bufferMinutes % val.slotGranularityMinutes !== 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: '换场缓冲时间必须是时间片粒度的整数倍',
        path: ['bufferMinutes'],
      });
    }
    if (val.depositMode === DepositMode.PERCENTAGE && val.pricingMode === PricingMode.FREE) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: '租金免费时押金不能按租金比例计算，请选择免押金或固定押金',
        path: ['depositMode'],
      });
    }
    if (val.depositMode === DepositMode.FIXED && val.depositAmountCents <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: '固定押金模式下押金金额必须大于 0',
        path: ['depositAmountCents'],
      });
    }
    if (val.depositMode === DepositMode.PERCENTAGE && val.depositPercent <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: '比例押金模式下押金比例必须大于 0',
        path: ['depositPercent'],
      });
    }
  });
export type StudioUpsertInput = z.infer<typeof studioUpsertSchema>;

export const blackoutCreateSchema = z
  .object({
    date: dateStrSchema,
    startMinute: z.number().int().min(0).max(1410),
    endMinute: z.number().int().min(30).max(1440),
    reason: z.string().trim().min(1, '请填写屏蔽原因').max(200),
  })
  .refine((v) => v.endMinute > v.startMinute, {
    message: '结束时间必须晚于开始时间',
  });

export const calendarOverrideUpsertSchema = z.object({
  date: dateStrSchema,
  dayType: z.enum([DayType.WORKDAY, DayType.WEEKEND_HOLIDAY, DayType.CLOSED]),
  label: z.string().trim().max(40).optional().default(''),
});

export const programInputSchema = z.object({
  name: z.string().trim().min(1, '节目名称不能为空').max(80),
  description: z.string().trim().max(500).optional().default(''),
  platformUrl: z.string().trim().max(300).optional().default(''),
  coverUrl: z.string().trim().max(500).optional().default(''),
});

export const hostInputSchema = z.object({
  name: z.string().trim().min(1, '主播名称不能为空').max(60),
  contact: z.string().trim().max(100).optional().default(''),
  bio: z.string().trim().max(300).optional().default(''),
});

export const bookingQuoteSchema = z
  .object({
    bookingDate: dateStrSchema,
    startMinute: z.number().int().min(0).max(1410),
    endMinute: z.number().int().min(30).max(1440),
    participantCount: z.number().int().min(1).max(50).default(1),
  })
  .refine((v) => v.endMinute > v.startMinute, {
    message: '结束时间必须晚于开始时间',
  });

export const bookingCreateSchema = z
  .object({
    studioId: z.string().trim().min(1),
    programId: z.string().trim().min(1, '请选择录制节目'),
    hostIds: z.array(z.string().trim().min(1)).min(1, '请至少选择 1 位主播').max(20),
    participantCount: z.number().int().min(1).max(50),
    bookingDate: dateStrSchema,
    startMinute: z.number().int().min(0).max(1410),
    endMinute: z.number().int().min(30).max(1440),
    userNote: z.string().trim().max(300).optional().default(''),
  })
  .refine((v) => v.endMinute > v.startMinute, {
    message: '结束时间必须晚于开始时间',
  });

export const bookingReviewSchema = z
  .object({
    action: z.enum(['APPROVE', 'REJECT']),
    note: z.string().trim().max(300).optional().default(''),
  })
  .superRefine((val, ctx) => {
    if (val.action === 'REJECT' && !val.note) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: '驳回预约时请填写原因',
        path: ['note'],
      });
    }
  });

export const settleDepositSchema = z
  .object({
    deductCents: z.number().int().min(0, '扣款金额不能为负数'),
    reason: z.string().trim().max(300).optional().default(''),
  })
  .superRefine((val, ctx) => {
    if (val.deductCents > 0 && !val.reason) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: '扣除押金时必须填写扣款说明',
        path: ['reason'],
      });
    }
  });
