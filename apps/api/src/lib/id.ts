import { randomBytes } from 'node:crypto';
import { getChinaDateTime } from '@wavcalandar/shared';

export function generateOrderNo(prefix: 'BK' | 'PAY' | 'REF'): string {
  const { dateStr } = getChinaDateTime(new Date());
  const compactDate = dateStr.replace(/-/g, '');
  const rand = randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}${compactDate}${rand}`;
}
