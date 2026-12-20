export const StudioStatus = {
  DRAFT: 'DRAFT',
  PUBLISHED: 'PUBLISHED',
  UNPUBLISHED: 'UNPUBLISHED',
} as const;
export type StudioStatus = (typeof StudioStatus)[keyof typeof StudioStatus];

export const DayType = {
  WORKDAY: 'WORKDAY',
  WEEKEND_HOLIDAY: 'WEEKEND_HOLIDAY',
  CLOSED: 'CLOSED',
} as const;
export type DayType = (typeof DayType)[keyof typeof DayType];

export const PricingMode = {
  FREE: 'FREE',
  PAID: 'PAID',
} as const;
export type PricingMode = (typeof PricingMode)[keyof typeof PricingMode];

export const DepositMode = {
  FREE: 'FREE',
  FIXED: 'FIXED',
  PERCENTAGE: 'PERCENTAGE',
} as const;
export type DepositMode = (typeof DepositMode)[keyof typeof DepositMode];

export const BookingStatus = {
  PENDING_PAYMENT: 'PENDING_PAYMENT',
  PENDING_REVIEW: 'PENDING_REVIEW',
  APPROVED: 'APPROVED',
  COMPLETED: 'COMPLETED',
  NO_SHOW: 'NO_SHOW',
  REJECTED: 'REJECTED',
  CANCELLED: 'CANCELLED',
  EXPIRED: 'EXPIRED',
} as const;
export type BookingStatus = (typeof BookingStatus)[keyof typeof BookingStatus];

export const DepositStatus = {
  NONE: 'NONE',
  PENDING: 'PENDING',
  HELD: 'HELD',
  REFUNDED: 'REFUNDED',
  PARTIALLY_REFUNDED: 'PARTIALLY_REFUNDED',
  FORFEITED: 'FORFEITED',
  CANCELLED: 'CANCELLED',
} as const;
export type DepositStatus = (typeof DepositStatus)[keyof typeof DepositStatus];

export const PaymentStatus = {
  PENDING: 'PENDING',
  PAID: 'PAID',
  FAILED: 'FAILED',
  CLOSED: 'CLOSED',
} as const;
export type PaymentStatus = (typeof PaymentStatus)[keyof typeof PaymentStatus];

export const RefundType = {
  REVIEW_REJECT: 'REVIEW_REJECT',
  USER_CANCEL: 'USER_CANCEL',
  DEPOSIT_RELEASE: 'DEPOSIT_RELEASE',
  ADMIN_MANUAL: 'ADMIN_MANUAL',
} as const;
export type RefundType = (typeof RefundType)[keyof typeof RefundType];

export const RefundStatus = {
  PENDING: 'PENDING',
  SUCCESS: 'SUCCESS',
  FAILED: 'FAILED',
} as const;
export type RefundStatus = (typeof RefundStatus)[keyof typeof RefundStatus];

export const SlotState = {
  AVAILABLE: 'AVAILABLE',
  BOOKED: 'BOOKED',
  BLACKOUT: 'BLACKOUT',
  PAST: 'PAST',
  OUT_OF_WINDOW: 'OUT_OF_WINDOW',
} as const;
export type SlotState = (typeof SlotState)[keyof typeof SlotState];

export const STUDIO_STATUS_META: Record<StudioStatus, { label: string; color: string }> = {
  DRAFT: { label: '草稿', color: 'default' },
  PUBLISHED: { label: '已上架', color: 'success' },
  UNPUBLISHED: { label: '已下架', color: 'warning' },
};

export const DAY_TYPE_META: Record<DayType, { label: string; shortLabel: string; color: string }> = {
  WORKDAY: { label: '工作日', shortLabel: '平日', color: 'blue' },
  WEEKEND_HOLIDAY: { label: '周末/节假日', shortLabel: '假日', color: 'orange' },
  CLOSED: { label: '闭馆停业', shortLabel: '闭馆', color: 'red' },
};

export const BOOKING_STATUS_META: Record<BookingStatus, { label: string; color: string }> = {
  PENDING_PAYMENT: { label: '待支付', color: 'gold' },
  PENDING_REVIEW: { label: '待审核', color: 'processing' },
  APPROVED: { label: '已通过', color: 'success' },
  COMPLETED: { label: '已完成', color: 'cyan' },
  NO_SHOW: { label: '已爽约', color: 'magenta' },
  REJECTED: { label: '已驳回', color: 'error' },
  CANCELLED: { label: '已取消', color: 'default' },
  EXPIRED: { label: '支付超时', color: 'default' },
};

export const DEPOSIT_STATUS_META: Record<DepositStatus, { label: string; color: string }> = {
  NONE: { label: '免押金', color: 'default' },
  PENDING: { label: '待缴押金', color: 'gold' },
  HELD: { label: '托管中/待退', color: 'processing' },
  REFUNDED: { label: '已全额退还', color: 'success' },
  PARTIALLY_REFUNDED: { label: '已部分扣除', color: 'warning' },
  FORFEITED: { label: '已全额扣除', color: 'error' },
  CANCELLED: { label: '已作废', color: 'default' },
};

export const REFUND_TYPE_META: Record<RefundType, { label: string }> = {
  REVIEW_REJECT: { label: '审核驳回全退' },
  USER_CANCEL: { label: '用户取消退费' },
  DEPOSIT_RELEASE: { label: '录制后退押金' },
  ADMIN_MANUAL: { label: '管理员手动退款' },
};
