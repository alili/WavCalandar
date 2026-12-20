import { useQuery } from '@tanstack/react-query';
import {
  BOOKING_STATUS_META,
  BookingStatus,
  DEPOSIT_STATUS_META,
  DepositStatus,
  REFUND_TYPE_META,
  RefundType,
  formatMoneyCents,
  minutesToHHmm,
} from '@wavcalandar/shared';
import { Button, Card, Table, Tabs, Tag, Typography } from 'antd';
import { useState } from 'react';
import { apiRequest } from '../api/client';
import SettleDepositModal from '../components/SettleDepositModal';

export default function Deposits() {
  const [settleTarget, setSettleTarget] = useState<any | null>(null);

  const { data: heldBookings, isLoading: heldLoading } = useQuery({
    queryKey: ['admin-bookings', 'held-deposits'],
    queryFn: () =>
      apiRequest<{ items: any[] }>(`/api/admin/bookings?depositStatus=${DepositStatus.HELD}`),
  });

  const { data: paymentsData, isLoading: payLoading } = useQuery({
    queryKey: ['admin-payments'],
    queryFn: () => apiRequest<{ items: any[] }>('/api/admin/payments'),
  });

  const { data: refundsData, isLoading: refLoading } = useQuery({
    queryKey: ['admin-refunds'],
    queryFn: () => apiRequest<{ items: any[] }>('/api/admin/refunds'),
  });

  const pendingSettlements = (heldBookings?.items || []).filter(
    (b) => b.status === BookingStatus.COMPLETED || b.status === BookingStatus.NO_SHOW,
  );

  return (
    <div className="space-y-4">
      <div>
        <Typography.Title level={4} style={{ margin: 0 }}>
          押金退还与资金流水
        </Typography.Title>
        <Typography.Text type="secondary">
          录制结束后在此手动确认全额退押金或部分扣款，同时可追溯所有支付与退款流水
        </Typography.Text>
      </div>

      <Card>
        <Tabs
          items={[
            {
              key: 'pending',
              label: `待手动退押金 (${pendingSettlements.length})`,
              children: (
                <Table
                  rowKey="id"
                  loading={heldLoading}
                  dataSource={pendingSettlements}
                  pagination={false}
                  columns={[
                    {
                      title: '预约单号 / 节目',
                      render: (_, r: any) => (
                        <div>
                          <div className="font-medium tabular-nums">{r.bookingNo}</div>
                          <div className="text-xs text-slate-500">
                            {r.studio?.name} · {r.programNameSnapshot}
                          </div>
                        </div>
                      ),
                    },
                    {
                      title: '录制日期时段',
                      render: (_, r: any) => (
                        <span className="tabular-nums text-xs">
                          {r.bookingDate} {minutesToHHmm(r.startMinute)}-{minutesToHHmm(r.endMinute)}
                        </span>
                      ),
                    },
                    {
                      title: '录制结果',
                      render: (_, r: any) => {
                        const meta = BOOKING_STATUS_META[r.status as BookingStatus];
                        return <Tag color={meta?.color}>{meta?.label || r.status}</Tag>;
                      },
                    },
                    {
                      title: '托管押金',
                      render: (_, r: any) => (
                        <span className="font-semibold text-indigo-600 tabular-nums">
                          {formatMoneyCents(r.depositFeeCents)}
                        </span>
                      ),
                    },
                    {
                      title: '押金状态',
                      render: (_, r: any) => {
                        const meta = DEPOSIT_STATUS_META[r.depositStatus as DepositStatus];
                        return <Tag color={meta?.color}>{meta?.label}</Tag>;
                      },
                    },
                    {
                      title: '操作',
                      width: 120,
                      render: (_, r: any) => (
                        <Button type="primary" size="small" onClick={() => setSettleTarget(r)}>
                          确认退押金
                        </Button>
                      ),
                    },
                  ]}
                />
              ),
            },
            {
              key: 'refunds',
              label: '退款流水',
              children: (
                <Table
                  rowKey="id"
                  loading={refLoading}
                  dataSource={refundsData?.items || []}
                  columns={[
                    { title: '退款单号', dataIndex: 'refundNo' },
                    {
                      title: '关联预约',
                      render: (_, r: any) => (
                        <div>
                          <div className="tabular-nums">{r.booking?.bookingNo}</div>
                          <div className="text-xs text-slate-500">
                            {r.booking?.studio?.name} · {r.booking?.programNameSnapshot}
                          </div>
                        </div>
                      ),
                    },
                    {
                      title: '退款类型',
                      render: (_, r: any) => (
                        <Tag>{REFUND_TYPE_META[r.type as RefundType]?.label || r.type}</Tag>
                      ),
                    },
                    {
                      title: '退款明细',
                      render: (_, r: any) => (
                        <div className="tabular-nums text-xs">
                          <div className="font-semibold text-emerald-600">
                            总退 {formatMoneyCents(r.totalRefundCents)}
                          </div>
                          <div className="text-slate-500">
                            租金 {formatMoneyCents(r.rentalRefundCents)} + 押金{' '}
                            {formatMoneyCents(r.depositRefundCents)}
                          </div>
                        </div>
                      ),
                    },
                    { title: '说明', dataIndex: 'reason' },
                  ]}
                />
              ),
            },
            {
              key: 'payments',
              label: '支付流水',
              children: (
                <Table
                  rowKey="id"
                  loading={payLoading}
                  dataSource={paymentsData?.items || []}
                  columns={[
                    { title: '支付单号', dataIndex: 'paymentNo' },
                    {
                      title: '关联预约',
                      render: (_, r: any) => (
                        <div>
                          <div className="tabular-nums">{r.booking?.bookingNo}</div>
                          <div className="text-xs text-slate-500">
                            {r.booking?.studio?.name} · {r.booking?.user?.nickname}
                          </div>
                        </div>
                      ),
                    },
                    {
                      title: '金额',
                      render: (_, r: any) => (
                        <span className="font-semibold tabular-nums">
                          {formatMoneyCents(r.amountCents)}
                        </span>
                      ),
                    },
                    {
                      title: '渠道 / 状态',
                      render: (_, r: any) => (
                        <span>
                          <Tag>{r.provider}</Tag>
                          <Tag color={r.status === 'PAID' ? 'success' : 'default'}>{r.status}</Tag>
                        </span>
                      ),
                    },
                  ]}
                />
              ),
            },
          ]}
        />
      </Card>

      <SettleDepositModal booking={settleTarget} onClose={() => setSettleTarget(null)} />
    </div>
  );
}
