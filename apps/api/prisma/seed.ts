import {
  BookingStatus,
  DayType,
  DepositMode,
  DepositStatus,
  PaymentStatus,
  PricingMode,
  StudioStatus,
  addDays,
  getChinaDateTime,
} from '@wavcalandar/shared';
import { hashPassword } from '../src/lib/crypto.js';
import { prisma } from '../src/lib/prisma.js';

async function main() {
  console.log('开始写入 WavCalandar 种子数据...');

  // 1. 默认管理员
  await prisma.adminUser.upsert({
    where: { username: 'admin' },
    update: {},
    create: {
      username: 'admin',
      passwordHash: hashPassword('admin123'),
      displayName: '工作室主理人',
      role: 'ADMIN',
    },
  });

  // 2. 示例小程序用户、节目与主播
  const user1 = await prisma.user.upsert({
    where: { openId: 'dev_user_xiaosheng' },
    update: {},
    create: {
      openId: 'dev_user_xiaosheng',
      nickname: '播客制作人小声',
      phone: '13800138001',
    },
  });

  const user2 = await prisma.user.upsert({
    where: { openId: 'dev_user_aning' },
    update: {},
    create: {
      openId: 'dev_user_aning',
      nickname: '独立主播阿宁',
      phone: '13800138002',
    },
  });

  let program1 = await prisma.program.findFirst({
    where: { userId: user1.id, name: '声波漫游 WaveTalk' },
  });
  if (!program1) {
    program1 = await prisma.program.create({
      data: {
        userId: user1.id,
        name: '声波漫游 WaveTalk',
        description: '聚焦独立音乐人与声音创作者的深度对谈播客',
        platformUrl: 'https://www.xiaoyuzhoufm.com',
      },
    });
  }

  let program2 = await prisma.program.findFirst({
    where: { userId: user2.id, name: '深夜电台 FM' },
  });
  if (!program2) {
    program2 = await prisma.program.create({
      data: {
        userId: user2.id,
        name: '深夜电台 FM',
        description: '城市夜归人与生活观察随笔',
      },
    });
  }

  let host1 = await prisma.host.findFirst({
    where: { userId: user1.id, name: '小声' },
  });
  if (!host1) {
    host1 = await prisma.host.create({
      data: { userId: user1.id, name: '小声', contact: '13800138001', bio: '主理人 / 制作人' },
    });
  }

  let host2 = await prisma.host.findFirst({
    where: { userId: user1.id, name: '林栖' },
  });
  if (!host2) {
    host2 = await prisma.host.create({
      data: { userId: user1.id, name: '林栖', contact: '13900139000', bio: '常驻联合主播' },
    });
  }

  let host3 = await prisma.host.findFirst({
    where: { userId: user2.id, name: '阿宁' },
  });
  if (!host3) {
    host3 = await prisma.host.create({
      data: { userId: user2.id, name: '阿宁', contact: '13800138002', bio: '独立播客主播' },
    });
  }

  // 3. 退费规则模板
  let standardPolicy = await prisma.refundPolicy.findFirst({
    where: { name: '标准阶梯退费' },
  });
  if (!standardPolicy) {
    standardPolicy = await prisma.refundPolicy.create({
      data: {
        name: '标准阶梯退费',
        description: '开录前 24 小时全退，12 小时退 50%，审核前随时全退，押金全额退还',
        fullRefundBeforeApproval: true,
        refundDepositOnCancel: true,
        isDefault: true,
        tiersJson: JSON.stringify([
          { minHoursBeforeStart: 24, rentalRefundPercent: 100 },
          { minHoursBeforeStart: 12, rentalRefundPercent: 50 },
        ]),
      },
    });
  }

  let flexiblePolicy = await prisma.refundPolicy.findFirst({
    where: { name: '宽松退费规则' },
  });
  if (!flexiblePolicy) {
    flexiblePolicy = await prisma.refundPolicy.create({
      data: {
        name: '宽松退费规则',
        description: '开录前 6 小时可全额退租金，2 小时内退 50%',
        fullRefundBeforeApproval: true,
        refundDepositOnCancel: true,
        isDefault: false,
        tiersJson: JSON.stringify([
          { minHoursBeforeStart: 6, rentalRefundPercent: 100 },
          { minHoursBeforeStart: 2, rentalRefundPercent: 50 },
        ]),
      },
    });
  }

  // 4. 2026-2027 法定节假日与常见日期覆写
  const holidays: Array<{ date: string; dayType: DayType; label: string }> = [
    { date: '2026-12-25', dayType: DayType.WEEKEND_HOLIDAY, label: '圣诞活动日' },
    { date: '2027-01-01', dayType: DayType.WEEKEND_HOLIDAY, label: '元旦' },
    { date: '2027-01-02', dayType: DayType.WEEKEND_HOLIDAY, label: '元旦假期' },
    { date: '2027-01-03', dayType: DayType.WEEKEND_HOLIDAY, label: '元旦假期' },
    { date: '2027-02-06', dayType: DayType.WEEKEND_HOLIDAY, label: '春节' },
    { date: '2027-02-07', dayType: DayType.WEEKEND_HOLIDAY, label: '春节假期' },
    { date: '2027-04-05', dayType: DayType.WEEKEND_HOLIDAY, label: '清明节' },
    { date: '2027-05-01', dayType: DayType.WEEKEND_HOLIDAY, label: '劳动节' },
    { date: '2027-10-01', dayType: DayType.WEEKEND_HOLIDAY, label: '国庆节' },
  ];

  for (const h of holidays) {
    await prisma.calendarDayOverride.upsert({
      where: { date: h.date },
      update: {},
      create: {
        date: h.date,
        dayType: h.dayType,
        label: h.label,
        source: 'PRESET',
      },
    });
  }

  // 5. 3 个典型录音间
  const studioA = await prisma.studio.upsert({
    where: { slug: 'studio-a-roundtable' },
    update: {},
    create: {
      name: 'A 厅 · 专业播客圆桌间',
      slug: 'studio-a-roundtable',
      description: '声学装修圆桌录制间，配备 4 支 Shure SM7B 动圈麦与 RØDECaster Pro II 调音台，适合多人深度对谈。',
      address: '创意园区 3 号楼 201 室',
      coverUrl: 'https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?auto=format&fit=crop&w=900&q=80',
      maxCapacity: 6,
      equipmentTagsJson: JSON.stringify(['Shure SM7B ×4', 'RØDECaster Pro II', '吸音声学装修', '实时监听']),
      status: StudioStatus.PUBLISHED,
      slotGranularityMinutes: 30,
      minDurationMinutes: 60,
      maxDurationMinutes: 360,
      minAdvanceHours: 1,
      maxAdvanceDays: 30,
      bufferMinutes: 30,
      pricingMode: PricingMode.PAID,
      depositMode: DepositMode.FIXED,
      depositAmountCents: 20000,
      depositPercent: 0,
      paymentTimeoutMinutes: 15,
      refundPolicyId: standardPolicy.id,
      timeRules: {
        create: [
          { dayType: DayType.WORKDAY, startMinute: 540, endMinute: 1080, hourlyPriceCents: 16000, isEnabled: true },
          { dayType: DayType.WORKDAY, startMinute: 1080, endMinute: 1320, hourlyPriceCents: 22000, isEnabled: true },
          { dayType: DayType.WEEKEND_HOLIDAY, startMinute: 600, endMinute: 1320, hourlyPriceCents: 28000, isEnabled: true },
        ],
      },
    },
  });

  await prisma.studio.upsert({
    where: { slug: 'studio-b-community' },
    update: {},
    create: {
      name: 'B 厅 · 社区公益录音室',
      slug: 'studio-b-community',
      description: '面向独立播客与社区创作者免费开放，仅需缴纳设备安全押金，录制结束确认设备完好后全额退还。',
      address: '创意园区 3 号楼 205 室',
      coverUrl: 'https://images.unsplash.com/photo-1590602847861-f357a9332bbc?auto=format&fit=crop&w=900&q=80',
      maxCapacity: 4,
      equipmentTagsJson: JSON.stringify(['RØDE PodMic ×4', 'Zoom P4', '隔音玻璃门']),
      status: StudioStatus.PUBLISHED,
      slotGranularityMinutes: 30,
      minDurationMinutes: 60,
      maxDurationMinutes: 240,
      minAdvanceHours: 1,
      maxAdvanceDays: 14,
      bufferMinutes: 0,
      pricingMode: PricingMode.FREE,
      depositMode: DepositMode.FIXED,
      depositAmountCents: 10000,
      depositPercent: 0,
      paymentTimeoutMinutes: 15,
      refundPolicyId: flexiblePolicy.id,
      timeRules: {
        create: [
          { dayType: DayType.WORKDAY, startMinute: 600, endMinute: 1260, hourlyPriceCents: 0, isEnabled: true },
          { dayType: DayType.WEEKEND_HOLIDAY, startMinute: 600, endMinute: 1200, hourlyPriceCents: 0, isEnabled: true },
        ],
      },
    },
  });

  await prisma.studio.upsert({
    where: { slug: 'studio-c-video-flagship' },
    update: {},
    create: {
      name: 'C 厅 · 旗舰视频播客棚',
      slug: 'studio-c-video-flagship',
      description: '三机位 4K 视频播客录制棚，含专业布光与提词器，免收押金。',
      address: '创意园区 3 号楼 301 室',
      coverUrl: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=900&q=80',
      maxCapacity: 8,
      equipmentTagsJson: JSON.stringify(['三机位 4K', 'Neumann U87', '专业影视灯光', '导播台']),
      status: StudioStatus.PUBLISHED,
      slotGranularityMinutes: 60,
      minDurationMinutes: 120,
      maxDurationMinutes: 480,
      minAdvanceHours: 2,
      maxAdvanceDays: 30,
      bufferMinutes: 60,
      pricingMode: PricingMode.PAID,
      depositMode: DepositMode.FREE,
      depositAmountCents: 0,
      depositPercent: 0,
      paymentTimeoutMinutes: 15,
      refundPolicyId: standardPolicy.id,
      timeRules: {
        create: [
          { dayType: DayType.WORKDAY, startMinute: 540, endMinute: 1320, hourlyPriceCents: 32000, isEnabled: true },
          { dayType: DayType.WEEKEND_HOLIDAY, startMinute: 540, endMinute: 1320, hourlyPriceCents: 42000, isEnabled: true },
        ],
      },
    },
  });

  // 6. 预置 2 条演示预约（1 条待审核 + 1 条已完成待退押金）
  const { dateStr: today } = getChinaDateTime(new Date());
  const tomorrow = addDays(today, 1);
  const yesterday = addDays(today, -1);

  const policySnapshotStr = JSON.stringify({
    id: standardPolicy.id,
    name: standardPolicy.name,
    fullRefundBeforeApproval: standardPolicy.fullRefundBeforeApproval,
    refundDepositOnCancel: standardPolicy.refundDepositOnCancel,
    tiers: JSON.parse(standardPolicy.tiersJson),
  });

  const existingDemo1 = await prisma.booking.findUnique({ where: { bookingNo: 'BKDEMO0001' } });
  if (!existingDemo1) {
    const b1 = await prisma.booking.create({
      data: {
        bookingNo: 'BKDEMO0001',
        studioId: studioA.id,
        userId: user1.id,
        programId: program1.id,
        programNameSnapshot: program1.name,
        participantCount: 3,
        bookingDate: tomorrow,
        startMinute: 600, // 10:00
        endMinute: 720, // 12:00
        durationMinutes: 120,
        dayTypeSnapshot: DayType.WORKDAY,
        rentalFeeCents: 32000,
        depositFeeCents: 20000,
        totalFeeCents: 52000,
        priceBreakdownJson: JSON.stringify([
          {
            startMinute: 600,
            endMinute: 720,
            label: '10:00-12:00',
            hourlyPriceCents: 16000,
            durationMinutes: 120,
            amountCents: 32000,
          },
        ]),
        policySnapshotJson: policySnapshotStr,
        status: BookingStatus.PENDING_REVIEW,
        depositStatus: DepositStatus.HELD,
        userNote: '需要提前 10 分钟试麦',
        hosts: {
          create: [
            { hostId: host1.id, hostNameSnapshot: host1.name },
            { hostId: host2.id, hostNameSnapshot: host2.name },
          ],
        },
        payments: {
          create: {
            paymentNo: 'PAYDEMO0001',
            provider: 'MOCK',
            amountCents: 52000,
            status: PaymentStatus.PAID,
            providerTxId: 'mock_tx_demo_1',
            paidAt: new Date(),
          },
        },
      },
    });
    await prisma.bookingSlotLock.createMany({
      data: [600, 630, 660, 690, 720].map((slotMinute) => ({
        studioId: studioA.id,
        bookingDate: tomorrow,
        slotMinute,
        bookingId: b1.id,
      })),
    });
  }

  const existingDemo2 = await prisma.booking.findUnique({ where: { bookingNo: 'BKDEMO0002' } });
  if (!existingDemo2) {
    await prisma.booking.create({
      data: {
        bookingNo: 'BKDEMO0002',
        studioId: studioA.id,
        userId: user2.id,
        programId: program2.id,
        programNameSnapshot: program2.name,
        participantCount: 2,
        bookingDate: yesterday,
        startMinute: 840, // 14:00
        endMinute: 960, // 16:00
        durationMinutes: 120,
        dayTypeSnapshot: DayType.WORKDAY,
        rentalFeeCents: 32000,
        depositFeeCents: 20000,
        totalFeeCents: 52000,
        priceBreakdownJson: JSON.stringify([
          {
            startMinute: 840,
            endMinute: 960,
            label: '14:00-16:00',
            hourlyPriceCents: 16000,
            durationMinutes: 120,
            amountCents: 32000,
          },
        ]),
        policySnapshotJson: policySnapshotStr,
        status: BookingStatus.COMPLETED,
        depositStatus: DepositStatus.HELD,
        userNote: '常规单期录制',
        hosts: {
          create: [{ hostId: host3.id, hostNameSnapshot: host3.name }],
        },
        payments: {
          create: {
            paymentNo: 'PAYDEMO0002',
            provider: 'MOCK',
            amountCents: 52000,
            status: PaymentStatus.PAID,
            providerTxId: 'mock_tx_demo_2',
            paidAt: new Date(Date.now() - 86400 * 1000),
          },
        },
      },
    });
  }

  console.log('WavCalandar 种子数据写入完成！');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
