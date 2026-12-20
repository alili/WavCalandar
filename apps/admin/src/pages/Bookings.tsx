import { SearchOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BOOKING_STATUS_META,
  BookingStatus,
  DAY_TYPE_META,
  DEPOSIT_STATUS_META,
  DayType,
  DepositStatus,
  formatMoneyCents,
  formatRefundPolicySummary,
  minutesToHHmm,
} from '@wavcalandar/shared';
import {
  App,
  Button,
  Card,
  DatePicker,
  Descriptions,
  Divider,
  Drawer,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import dayjs from 'dayjs';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { apiRequest } from '../api/client';
import SettleDepositModal from '../components/SettleDepositModal';

export default function Bookings() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { message } = App.useApp();

  const [statusFilter, setStatusFilter] = useState<string>(searchParams.get('status') || '');
  const [studioId, setStudioId] = useState<string>('');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [keyword, setKeyword] = useState<string>('');

  const [selectedBooking, setSelectedBooking] = useState<any | null>(null);
  const [settleTarget, setSettleTarget] = useState<any | null>(null);
  const [rejectModal, setRejectModal] = useState<{ open: boolean; bookingId: string }>({
    open: false,
    bookingId: '',
  });
  const [rejectNote, setRejectNote] = useState('');

  const { data: studiosData } = useQuery({
    queryKey: ['admin-studios'],
    queryFn: () => apiRequest<{ items: any[] }>('/api/admin/studios'),
  });

  const queryStr = new URLSearchParams({
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(studioId ? { studioId } : {}),
    ...(dateFilter ? { date: dateFilter } : {}),
    ...(keyword ? { keyword } : {}),
  }).toString();

  const { data, isLoading } = useQuery({
    queryKey: ['admin-bookings', queryStr],
    queryFn: () => apiRequest<{ items: any[] }>(`/api/admin/bookings?${queryStr}`),
  });

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-bookings'] });
    queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
  };

  const reviewMutation = useMutation({
    mutationFn: (payload: { id: string; action: 'APPROVE' | 'REJECT'; note?: string }) =>
      apiRequest(`/api/admin/bookings/${payload.id}/review`, {
        method: 'POST',
        body: { action: payload.action, note: payload.note || '' },
      }),
    onSuccess: (_, vars) => {
      message.success(vars.action === 'APPROVE' ? '审核通过' : '已驳回并全额退款');
      setRejectModal({ open: false, bookingId: '' });
      setRejectNote('');
      setSelectedBooking(null);
      refreshAll();
    },
    onError: (err: Error) => message.error(err.message),
  });

  const outcomeMutation = useMutation({
    mutationFn: ({ id, type }: { id: string; type: 'complete' | 'no-show' }) =>
      apiRequest(`/api/admin/bookings/${id}/${type}`, { method: 'POST' }),
    onSuccess: (_, vars) => {
      message.success(vars.type === 'complete' ? '已确认录制完成' : '已标记爽约');
      setSelectedBooking(null);
      refreshAll();
    },
    onError: (err: Error) => message.error(err.message),
  });

  return (
    <div className="space-y-4">
      <div>
        <Typography.Title level={4} style={{ margin: 0 }}>
          预约管理与审核
        </Typography.Title>
        <Typography.Text type="secondary">
          审核用户提交的录制预约、确认录制完成状态，并管理押金结算
        </Typography.Text>
      </div>

      <Card>
        <Tabs
          activeKey={statusFilter}
          onChange={(k) => {
            setStatusFilter(k);
            if (k) setSearchParams({ status: k });
            else setSearchParams({});
          }}
          items={[
            { key: '', label: '全部预约' },
            { key: BookingStatus.PENDING_REVIEW, label: '待审核' },
            { key: BookingStatus.APPROVED, label: '已通过' },
            { key: BookingStatus.COMPLETED, label: '已完成' },
            { key: BookingStatus.PENDING_PAYMENT, label: '待支付' },
            { key: BookingStatus.REJECTED, label: '已驳回' },
            { key: BookingStatus.CANCELLED, label: '已取消' },
          ]}
        />

        <div className="flex flex-wrap gap-3 mb-4">
          <Select
            allowClear
            placeholder="全部录音间"
            style={{ width: 200 }}
            value={studioId || undefined}
            onChange={(v) => setStudioId(v || '')}
            options={(studiosData?.items || []).map((s: any) => ({
              value: s.id,
              label: s.name,
            }))}
          />
          <DatePicker
            placeholder="按录制日期筛选"
            value={dateFilter ? dayjs(dateFilter) : null}
            onChange={(d) => setDateFilter(d ? d.format('YYYY-MM-DD') : '')}
          />
          <Input
            allowClear
            prefix={<SearchOutlined />}
            placeholder="搜索单号 / 节目名 / 用户名"
            style={{ width: 240 }}
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
          />
        </div>

        <Table
          rowKey="id"
          loading={isLoading}
          dataSource={data?.items || []}
          pagination={{ pageSize: 12 }}
          columns={[
            {
              title: '单号 / 预约人',
              render: (_, r: any) => (
                <div>
                  <div className="font-medium tabular-nums">{r.bookingNo}</div>
                  <div className="text-xs text-slate-500">{r.user?.nickname}</div>
                </div>
              ),
            },
            {
              title: '录音间 / 录制时间',
              render: (_, r: any) => {
                const dayMeta = DAY_TYPE_META[r.dayTypeSnapshot as DayType];
                return (
                  <div>
                    <div className="font-medium">{r.studio?.name}</div>
                    <div className="text-xs text-slate-600 tabular-nums">
                      {r.bookingDate} {minutesToHHmm(r.startMinute)}-{minutesToHHmm(r.endMinute)}{' '}
                      {dayMeta && <Tag color={dayMeta.color}>{dayMeta.shortLabel}</Tag>}
                    </div>
                  </div>
                );
              },
            },
            {
              title: '节目 / 主播 / 人数',
              render: (_, r: any) => (
                <div>
                  <div className="font-medium">{r.programNameSnapshot}</div>
                  <div className="text-xs text-slate-500">
                    {(r.hosts || []).map((h: any) => h.hostNameSnapshot).join('、')} ·{' '}
                    {r.participantCount}人
                  </div>
                </div>
              ),
            },
            {
              title: '费用（租金 / 押金）',
              render: (_, r: any) => (
                <div className="text-xs tabular-nums">
                  <div>租金 {formatMoneyCents(r.rentalFeeCents)}</div>
                  <div>押金 {formatMoneyCents(r.depositFeeCents)}</div>
                </div>
              ),
            },
            {
              title: '预约 / 押金状态',
              render: (_, r: any) => {
                const bMeta = BOOKING_STATUS_META[r.status as BookingStatus];
                const dMeta = DEPOSIT_STATUS_META[r.depositStatus as DepositStatus];
                return (
                  <Space direction="vertical" size={2}>
                    <Tag color={bMeta?.color}>{bMeta?.label || r.status}</Tag>
                    <Tag color={dMeta?.color}>{dMeta?.label || r.depositStatus}</Tag>
                  </Space>
                );
              },
            },
            {
              title: '操作',
              width: 220,
              render: (_, r: any) => (
                <Space wrap size="small">
                  <Button size="small" onClick={() => setSelectedBooking(r)}>
                    详情
                  </Button>
                  {r.status === BookingStatus.PENDING_REVIEW && (
                    <>
                      <Button
                        type="primary"
                        size="small"
                        onClick={() => reviewMutation.mutate({ id: r.id, action: 'APPROVE' })}
                      >
                        通过
                      </Button>
                      <Button
                        danger
                        size="small"
                        onClick={() => setRejectModal({ open: true, bookingId: r.id })}
                      >
                        驳回
                      </Button>
                    </>
                  )}
                  {r.status === BookingStatus.APPROVED && (
                    <>
                      <Button
                        type="primary"
                        ghost
                        size="small"
                        onClick={() => outcomeMutation.mutate({ id: r.id, type: 'complete' })}
                      >
                        完成录制
                      </Button>
                      <Button
                        size="small"
                        onClick={() => outcomeMutation.mutate({ id: r.id, type: 'no-show' })}
                      >
                        爽约
                      </Button>
                    </>
                  )}
                  {(r.status === BookingStatus.COMPLETED || r.status === BookingStatus.NO_SHOW) &&
                    r.depositStatus === DepositStatus.HELD && (
                      <Button
                        type="primary"
                        size="small"
                        onClick={() => setSettleTarget(r)}
                      >
                        退押金
                      </Button>
                    )}
                </Space>
              ),
            },
          ]}
        />
      </Card>

      <Drawer
        title={`预约详情 · ${selectedBooking?.bookingNo || ''}`}
        width={560}
        open={Boolean(selectedBooking)}
        onClose={() => setSelectedBooking(null)}
      >
        {selectedBooking && (
          <div className="space-y-4">
            <Descriptions column={2} bordered size="small">
              <Descriptions.Item label="录音间" span={2}>
                {selectedBooking.studio?.name}
              </Descriptions.Item>
              <Descriptions.Item label="日期时段" span={2}>
                {selectedBooking.bookingDate} {minutesToHHmm(selectedBooking.startMinute)}-
                {minutesToHHmm(selectedBooking.endMinute)}（{selectedBooking.durationMinutes / 60}小时）
              </Descriptions.Item>
              <Descriptions.Item label="节目名称">
                {selectedBooking.programNameSnapshot}
              </Descriptions.Item>
              <Descriptions.Item label="录制人数">
                {selectedBooking.participantCount} 人
              </Descriptions.Item>
              <Descriptions.Item label="参与主播" span={2}>
                {(selectedBooking.hosts || []).map((h: any) => h.hostNameSnapshot).join('、')}
              </Descriptions.Item>
              <Descriptions.Item label="预约用户">
                {selectedBooking.user?.nickname}
              </Descriptions.Item>
              <Descriptions.Item label="用户备注">
                {selectedBooking.userNote || '-'}
              </Descriptions.Item>
              <Descriptions.Item label="租金费用">
                {formatMoneyCents(selectedBooking.rentalFeeCents)}
              </Descriptions.Item>
              <Descriptions.Item label="押金金额">
                {formatMoneyCents(selectedBooking.depositFeeCents)}
              </Descriptions.Item>
              <Descriptions.Item label="合计实付" span={2}>
                <span className="font-semibold text-indigo-600">
                  {formatMoneyCents(selectedBooking.totalFeeCents)}
                </span>
              </Descriptions.Item>
            </Descriptions>

            {selectedBooking.priceBreakdown?.length > 0 && (
              <div>
                <Typography.Text strong>分时段计价明细</Typography.Text>
                <div className="mt-2 space-y-1 text-xs bg-slate-50 p-3 rounded border border-slate-200">
                  {selectedBooking.priceBreakdown.map((p: any, idx: number) => (
                    <div key={idx} className="flex justify-between tabular-nums">
                      <span>
                        {p.label}（{formatMoneyCents(p.hourlyPriceCents)}/h × {p.durationMinutes}分）
                      </span>
                      <span>{formatMoneyCents(p.amountCents)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selectedBooking.policySnapshot?.name && (
              <div>
                <Typography.Text strong>
                  下单时退费规则快照：{selectedBooking.policySnapshot.name}
                </Typography.Text>
                <ul className="mt-1 pl-5 text-xs text-slate-600 space-y-1">
                  {formatRefundPolicySummary(selectedBooking.policySnapshot).map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </div>
            )}

            {selectedBooking.refunds?.length > 0 && (
              <div>
                <Divider style={{ margin: '12px 0' }} />
                <Typography.Text strong>退款记录</Typography.Text>
                <div className="mt-2 space-y-2">
                  {selectedBooking.refunds.map((rf: any) => (
                    <div
                      key={rf.id}
                      className="p-2.5 rounded border border-slate-200 text-xs flex justify-between"
                    >
                      <div>
                        <div className="font-medium tabular-nums">{rf.refundNo}</div>
                        <div className="text-slate-500">{rf.reason}</div>
                      </div>
                      <div className="text-right tabular-nums">
                        <div className="font-semibold text-emerald-600">
                          +{formatMoneyCents(rf.totalRefundCents)}
                        </div>
                        <div className="text-slate-400">
                          租金 {formatMoneyCents(rf.rentalRefundCents)} / 押金{' '}
                          {formatMoneyCents(rf.depositRefundCents)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Drawer>

      <Modal
        title="驳回预约"
        open={rejectModal.open}
        onCancel={() => {
          setRejectModal({ open: false, bookingId: '' });
          setRejectNote('');
        }}
        onOk={() => {
          if (!rejectNote.trim()) {
            message.warning('请填写驳回原因');
            return;
          }
          reviewMutation.mutate({
            id: rejectModal.bookingId,
            action: 'REJECT',
            note: rejectNote,
          });
        }}
        confirmLoading={reviewMutation.isPending}
        okText="确认驳回并全额退款"
        okButtonProps={{ danger: true }}
      >
        <Input.TextArea
          rows={3}
          placeholder="请输入驳回原因"
          value={rejectNote}
          onChange={(e) => setRejectNote(e.target.value)}
        />
      </Modal>

      <SettleDepositModal booking={settleTarget} onClose={() => setSettleTarget(null)} />
    </div>
  );
}
