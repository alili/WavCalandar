import { execSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { addDays, getChinaDateTime } from '@wavcalandar/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/lib/crypto.js';
import { prisma } from '../src/lib/prisma.js';
import { releaseExpiredBookings } from '../src/services/expiry.service.js';

const testDbPath = resolve(process.cwd(), 'prisma/test.db');

describe('WavCalandar API 全流程集成与并发防超卖测试', () => {
  const app = createApp();
  let adminToken = '';
  let user1Token = '';
  let user2Token = '';

  let policyId = '';
  let paidStudioId = '';
  let freeStudioId = '';
  let programId = '';
  let hostIds: string[] = [];

  // 选一个确定是工作日的未来日期，和一个确定是周六的未来日期
  const { dateStr: today } = getChinaDateTime();
  function findFutureDate(targetWeekday: number): string {
    for (let i = 3; i <= 20; i++) {
      const d = addDays(today, i);
      const dt = new Date(`${d}T12:00:00+08:00`);
      if (dt.getUTCDay() === targetWeekday) return d;
    }
    return addDays(today, 5);
  }
  const futureWorkday = findFutureDate(2); // 周二
  const futureWeekend = findFutureDate(6); // 周六
  const futureWorkday2 = findFutureDate(3); // 周三

  async function req(
    path: string,
    options: { method?: string; token?: string; body?: unknown } = {},
  ) {
    const res = await app.request(path, {
      method: options.method ?? 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data: data as Record<string, any> };
  }

  beforeAll(async () => {
    rmSync(testDbPath, { force: true });
    execSync('npx prisma db push --skip-generate', {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: 'file:./test.db' },
      stdio: 'pipe',
    });

    await prisma.adminUser.create({
      data: {
        username: 'admin',
        passwordHash: hashPassword('admin123'),
        displayName: '测试管理员',
      },
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
    rmSync(testDbPath, { force: true });
  });

  it('1. 管理员登录、创建退费规则、上架收费+押金录音间与免费免押录音间', async () => {
    const loginRes = await req('/api/admin/auth/login', {
      method: 'POST',
      body: { username: 'admin', password: 'admin123' },
    });
    expect(loginRes.status).toBe(200);
    adminToken = loginRes.data.token;

    const policyRes = await req('/api/admin/refund-policies', {
      method: 'POST',
      token: adminToken,
      body: {
        name: '标准阶梯退费',
        fullRefundBeforeApproval: true,
        refundDepositOnCancel: true,
        tiers: [
          { minHoursBeforeStart: 24, rentalRefundPercent: 100 },
          { minHoursBeforeStart: 12, rentalRefundPercent: 50 },
        ],
        isDefault: true,
      },
    });
    expect(policyRes.status).toBe(201);
    policyId = policyRes.data.policy.id;

    // 收费 + 固定押金 200 元
    const s1 = await req('/api/admin/studios', {
      method: 'POST',
      token: adminToken,
      body: {
        name: '测试 A 厅',
        maxCapacity: 6,
        slotGranularityMinutes: 30,
        minDurationMinutes: 60,
        maxDurationMinutes: 240,
        minAdvanceHours: 1,
        maxAdvanceDays: 30,
        bufferMinutes: 30,
        pricingMode: 'PAID',
        depositMode: 'FIXED',
        depositAmountCents: 20000,
        paymentTimeoutMinutes: 15,
        refundPolicyId: policyId,
      },
    });
    expect(s1.status).toBe(201);
    paidStudioId = s1.data.studio.id;

    const rulesRes = await req(`/api/admin/studios/${paidStudioId}/time-rules`, {
      method: 'PUT',
      token: adminToken,
      body: {
        rules: [
          {
            dayType: 'WORKDAY',
            startMinute: 540,
            endMinute: 1200,
            hourlyPriceCents: 16000,
            isEnabled: true,
          },
          {
            dayType: 'WEEKEND_HOLIDAY',
            startMinute: 600,
            endMinute: 1200,
            hourlyPriceCents: 28000,
            isEnabled: true,
          },
        ],
      },
    });
    expect(rulesRes.status).toBe(200);

    const pub1 = await req(`/api/admin/studios/${paidStudioId}/status`, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'PUBLISHED' },
    });
    expect(pub1.status).toBe(200);

    // 免费 + 免押金录音间
    const s2 = await req('/api/admin/studios', {
      method: 'POST',
      token: adminToken,
      body: {
        name: '免费公益厅',
        maxCapacity: 4,
        slotGranularityMinutes: 30,
        minDurationMinutes: 60,
        maxDurationMinutes: 180,
        minAdvanceHours: 1,
        maxAdvanceDays: 30,
        bufferMinutes: 0,
        pricingMode: 'FREE',
        depositMode: 'FREE',
        refundPolicyId: policyId,
      },
    });
    freeStudioId = s2.data.studio.id;

    await req(`/api/admin/studios/${freeStudioId}/time-rules`, {
      method: 'PUT',
      token: adminToken,
      body: {
        rules: [
          {
            dayType: 'WORKDAY',
            startMinute: 600,
            endMinute: 1200,
            hourlyPriceCents: 0,
            isEnabled: true,
          },
        ],
      },
    });
    await req(`/api/admin/studios/${freeStudioId}/status`, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'PUBLISHED' },
    });
  });

  it('2. 小程序登录、登记节目/主播并核验工作日与周末差异化计价', async () => {
    const u1 = await req('/api/miniapp/auth/wx-login', {
      method: 'POST',
      body: { devOpenId: 'test_u1', nickname: '主播一' },
    });
    user1Token = u1.data.token;

    const u2 = await req('/api/miniapp/auth/wx-login', {
      method: 'POST',
      body: { devOpenId: 'test_u2', nickname: '主播二' },
    });
    user2Token = u2.data.token;

    const prog = await req('/api/miniapp/programs', {
      method: 'POST',
      token: user1Token,
      body: { name: '测试播客节目', description: '日常录制' },
    });
    expect(prog.status).toBe(201);
    programId = prog.data.program.id;

    const h1 = await req('/api/miniapp/hosts', {
      method: 'POST',
      token: user1Token,
      body: { name: '主播甲' },
    });
    const h2 = await req('/api/miniapp/hosts', {
      method: 'POST',
      token: user1Token,
      body: { name: '主播乙' },
    });
    hostIds = [h1.data.host.id, h2.data.host.id];

    const workdayQuote = await req(`/api/miniapp/studios/${paidStudioId}/quote`, {
      method: 'POST',
      body: {
        bookingDate: futureWorkday,
        startMinute: 600,
        endMinute: 720,
        participantCount: 3,
      },
    });
    expect(workdayQuote.data.quote.rentalFeeCents).toBe(32000);
    expect(workdayQuote.data.quote.depositFeeCents).toBe(20000);

    const weekendQuote = await req(`/api/miniapp/studios/${paidStudioId}/quote`, {
      method: 'POST',
      body: {
        bookingDate: futureWeekend,
        startMinute: 600,
        endMinute: 720,
        participantCount: 3,
      },
    });
    expect(weekendQuote.data.quote.rentalFeeCents).toBe(56000);
  });

  it('3. 完整闭环：预约 -> 模拟支付 -> 审核通过 -> 录制完成 -> 部分扣押金退余款', async () => {
    const created = await req('/api/miniapp/bookings', {
      method: 'POST',
      token: user1Token,
      body: {
        studioId: paidStudioId,
        programId,
        hostIds,
        participantCount: 3,
        bookingDate: futureWorkday,
        startMinute: 600,
        endMinute: 720,
        userNote: '正常录制',
      },
    });
    expect(created.status).toBe(201);
    expect(created.data.booking.status).toBe('PENDING_PAYMENT');
    const bookingId = created.data.booking.id;
    const paymentNo = created.data.payment.paymentNo;

    const paid = await req(`/api/miniapp/bookings/payments/${paymentNo}/mock-pay`, {
      method: 'POST',
      token: user1Token,
    });
    expect(paid.status).toBe(200);
    expect(paid.data.booking.status).toBe('PENDING_REVIEW');
    expect(paid.data.booking.depositStatus).toBe('HELD');

    const approved = await req(`/api/admin/bookings/${bookingId}/review`, {
      method: 'POST',
      token: adminToken,
      body: { action: 'APPROVE', note: '欢迎录制' },
    });
    expect(approved.status).toBe(200);
    expect(approved.data.booking.status).toBe('APPROVED');

    const completed = await req(`/api/admin/bookings/${bookingId}/complete`, {
      method: 'POST',
      token: adminToken,
    });
    expect(completed.status).toBe(200);
    expect(completed.data.booking.status).toBe('COMPLETED');

    // 扣除 50 元（5000 分），退还 150 元（15000 分）
    const settled = await req(`/api/admin/bookings/${bookingId}/settle-deposit`, {
      method: 'POST',
      token: adminToken,
      body: { deductCents: 5000, reason: '防喷罩损坏' },
    });
    expect(settled.status).toBe(200);
    expect(settled.data.booking.depositStatus).toBe('PARTIALLY_REFUNDED');
    expect(settled.data.booking.depositDeductedCents).toBe(5000);
    expect(settled.data.booking.depositRefundedCents).toBe(15000);
  });

  it('4. 审核驳回自动全额退款并释放时段锁，他人可立即重订', async () => {
    const created = await req('/api/miniapp/bookings', {
      method: 'POST',
      token: user1Token,
      body: {
        studioId: paidStudioId,
        programId,
        hostIds,
        participantCount: 2,
        bookingDate: futureWorkday2,
        startMinute: 600,
        endMinute: 720,
      },
    });
    const bookingId = created.data.booking.id;
    await req(
      `/api/miniapp/bookings/payments/${created.data.payment.paymentNo}/mock-pay`,
      { method: 'POST', token: user1Token },
    );

    const rejected = await req(`/api/admin/bookings/${bookingId}/review`, {
      method: 'POST',
      token: adminToken,
      body: { action: 'REJECT', note: '临时设备调试' },
    });
    expect(rejected.status).toBe(200);
    expect(rejected.data.booking.status).toBe('REJECTED');
    expect(rejected.data.booking.depositStatus).toBe('REFUNDED');

    // 同一时段再次预约应成功
    const rebook = await req('/api/miniapp/bookings', {
      method: 'POST',
      token: user1Token,
      body: {
        studioId: paidStudioId,
        programId,
        hostIds,
        participantCount: 2,
        bookingDate: futureWorkday2,
        startMinute: 600,
        endMinute: 720,
      },
    });
    expect(rebook.status).toBe(201);

    // 顺带验证用户取消预览与执行
    const preview = await req(
      `/api/miniapp/bookings/${rebook.data.booking.id}/cancel-preview`,
      { token: user1Token },
    );
    expect(preview.status).toBe(200);
    const cancelled = await req(
      `/api/miniapp/bookings/${rebook.data.booking.id}/cancel`,
      { method: 'POST', token: user1Token, body: { reason: '行程变更' } },
    );
    expect(cancelled.status).toBe(200);
    expect(cancelled.data.booking.status).toBe('CANCELLED');
  });

  it('5. 免费+免押金预约跳过待支付直接进入待审核', async () => {
    const freeRes = await req('/api/miniapp/bookings', {
      method: 'POST',
      token: user1Token,
      body: {
        studioId: freeStudioId,
        programId,
        hostIds,
        participantCount: 2,
        bookingDate: futureWorkday,
        startMinute: 600,
        endMinute: 720,
      },
    });
    expect(freeRes.status).toBe(201);
    expect(freeRes.data.booking.status).toBe('PENDING_REVIEW');
    expect(freeRes.data.booking.depositStatus).toBe('NONE');
    expect(freeRes.data.payment).toBeNull();
  });

  it('6. 并发防超卖测试：同时抢订同一时段仅 1 个成功，另 1 个返回 409', async () => {
    const prog2 = await req('/api/miniapp/programs', {
      method: 'POST',
      token: user2Token,
      body: { name: '并发节目二' },
    });
    const host2 = await req('/api/miniapp/hosts', {
      method: 'POST',
      token: user2Token,
      body: { name: '并发主播二' },
    });

    const [r1, r2] = await Promise.all([
      req('/api/miniapp/bookings', {
        method: 'POST',
        token: user1Token,
        body: {
          studioId: paidStudioId,
          programId,
          hostIds,
          participantCount: 2,
          bookingDate: futureWeekend,
          startMinute: 720,
          endMinute: 840,
        },
      }),
      req('/api/miniapp/bookings', {
        method: 'POST',
        token: user2Token,
        body: {
          studioId: paidStudioId,
          programId: prog2.data.program.id,
          hostIds: [host2.data.host.id],
          participantCount: 2,
          bookingDate: futureWeekend,
          startMinute: 720,
          endMinute: 840,
        },
      }),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);
  });

  it('7. 支付超时自动释放时段锁', async () => {
    const res = await req('/api/miniapp/bookings', {
      method: 'POST',
      token: user1Token,
      body: {
        studioId: paidStudioId,
        programId,
        hostIds,
        participantCount: 2,
        bookingDate: futureWeekend,
        startMinute: 900,
        endMinute: 1020,
      },
    });
    expect(res.status).toBe(201);
    const id = res.data.booking.id;

    // 模拟已超时
    await prisma.booking.update({
      where: { id },
      data: { paymentExpiresAt: new Date(Date.now() - 60_000) },
    });

    const releasedCount = await releaseExpiredBookings(paidStudioId);
    expect(releasedCount).toBeGreaterThanOrEqual(1);

    const detail = await req(`/api/miniapp/bookings/${id}`, { token: user1Token });
    expect(detail.data.booking.status).toBe('EXPIRED');
    expect(detail.data.booking.depositStatus).toBe('CANCELLED');
  });
});
