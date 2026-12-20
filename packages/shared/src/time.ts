import { DayType } from './enums.js';

const CHINA_OFFSET_MS = 8 * 60 * 60 * 1000;

/**
 * 将当日 00:00 起的分钟偏移量格式化为 HH:mm
 */
export function minutesToHHmm(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * 将 HH:mm 转换为当日 00:00 起的分钟偏移量（支持 24:00 -> 1440）
 */
export function hhmmToMinutes(hhmm: string): number {
  const match = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) {
    throw new Error(`无效时间格式: ${hhmm}`);
  }
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 24 || m < 0 || m >= 60 || (h === 24 && m > 0)) {
    throw new Error(`时间超出合法范围: ${hhmm}`);
  }
  return h * 60 + m;
}

/**
 * 将分（Int）格式化为元字符串
 */
export function formatMoneyCents(cents: number, withSymbol = true): string {
  const val = (cents / 100).toFixed(2);
  const clean = val.endsWith('.00') ? val.slice(0, -3) : val;
  return withSymbol ? `¥${clean}` : clean;
}

/**
 * 获取中国标准时间 (+08:00) 的日期与当日分钟数
 */
export function getChinaDateTime(now: Date = new Date()): {
  dateStr: string;
  minuteOfDay: number;
  utcMs: number;
} {
  const shifted = new Date(now.getTime() + CHINA_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  const minuteOfDay = shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
  return {
    dateStr: `${year}-${month}-${day}`,
    minuteOfDay,
    utcMs: now.getTime(),
  };
}

/**
 * 解析 YYYY-MM-DD + 当日分钟数为 UTC 毫秒时间戳（按 +08:00 语义）
 */
export function chinaSlotToUtcMs(dateStr: string, minuteOfDay: number): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) {
    throw new Error(`无效日期格式: ${dateStr}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const baseUtcMs = Date.UTC(year, month, day, 0, 0, 0, 0) - CHINA_OFFSET_MS;
  return baseUtcMs + minuteOfDay * 60 * 1000;
}

/**
 * 计算当前时刻距指定日期与分钟数还剩多少小时（可为负数）
 */
export function hoursUntilSlot(
  dateStr: string,
  startMinute: number,
  now: Date = new Date(),
): number {
  const slotMs = chinaSlotToUtcMs(dateStr, startMinute);
  return (slotMs - now.getTime()) / (60 * 60 * 1000);
}

/**
 * 计算两个 YYYY-MM-DD 之间相差的天数 (target - base)
 */
export function diffDays(baseDateStr: string, targetDateStr: string): number {
  const baseMs = chinaSlotToUtcMs(baseDateStr, 0);
  const targetMs = chinaSlotToUtcMs(targetDateStr, 0);
  return Math.round((targetMs - baseMs) / (24 * 60 * 60 * 1000));
}

/**
 * 在 YYYY-MM-DD 上增加指定天数
 */
export function addDays(dateStr: string, days: number): string {
  const ms = chinaSlotToUtcMs(dateStr, 0) + days * 24 * 60 * 60 * 1000;
  return getChinaDateTime(new Date(ms)).dateStr;
}

/**
 * 获取某日期在 +08:00 下的星期几 (0=周日, 1=周一 ... 6=周六)
 */
export function getWeekday(dateStr: string): number {
  const ms = chinaSlotToUtcMs(dateStr, 12 * 60) + CHINA_OFFSET_MS;
  return new Date(ms).getUTCDay();
}

/**
 * 判定目标日期的类型：优先取人工/法定节假日覆写，否则周末为 WEEKEND_HOLIDAY，其余为 WORKDAY
 */
export function resolveDayType(
  dateStr: string,
  overrideMap?: Record<string, DayType | { dayType: DayType }>,
): DayType {
  const override = overrideMap?.[dateStr];
  if (override) {
    return typeof override === 'string' ? override : override.dayType;
  }
  const weekday = getWeekday(dateStr);
  return weekday === 0 || weekday === 6 ? DayType.WEEKEND_HOLIDAY : DayType.WORKDAY;
}
