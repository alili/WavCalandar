import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  PayCircleOutlined,
  SoundOutlined,
} from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BOOKING_STATUS_META,
  BookingStatus,
  formatMoneyCents,
  minutesToHHmm,
} from '@wavcalandar/shared';
import {
  App,
  Button,
  Card,
  Col,
  Empty,
  Input,
  Modal,
  Row,
  Space,
  Statistic,
  Table,
  Tag,
  Typography,
} from 'antd';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiRequest } from '../api/client';

export default function Dashboard() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { message } = App.useApp();

  const [rejectModal, setRejectModal] = useState<{ open: boolean; bookingId: string }>({
    open: false,
    bookingId: '',
  });
  const [rejectNote, setRejectNote] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: () => apiRequest<any>('/api/admin/dashboard'),
  });

  const reviewMutation = useMutation({
    mutationFn: (payload: { id: string; action: 'APPROVE' | 'REJECT'; note?: string }) =>
      apiRequest(`/api/admin/bookings/${payload.id}/review`, {
        method: 'POST',
        body: { action: payload.action, note: payload.note || '' },
      }),
    onSuccess: (_, vars) => {
      message.success(vars.action === 'APPROVE' ? '已审核通过' : '已驳回并触发全额退款');
      setRejectModal({ open: false, bookingId: '' });
      setRejectNote('');
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['admin-bookings'] });
    },
    onError: (err: Error) => message.error(err.message),
  });

  const stats = data?.stats || {
    pendingReviewCount: 0,
    pendingDepositCount: 0,
    todayRecordingCount: 0,
    publishedStudioCount: 0,
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <Typography.Title level={4} style={{ margin: 0 }}>
            运营工作台
          </Typography.Title>
          <Typography.Text type="secondary">
            今日日期：{data?.today || '-'}（北京时间）
          </Typography.Text>
        </div>
        <Space>
          <Button onClick={() => navigate('/bookings')}>查看全部预约</Button>
          <Button type="primary" onClick={() => navigate('/studios/new')}>
            新建录音间
          </Button>
        </Space>
      </div>

      <Row gutter={[16, 16]}>
        <Col xs={12} md={6}>
          <Card hoverable onClick={() => navigate('/bookings?status=PENDING_REVIEW')}>
            <Statistic
              title="待审核预约"
              value={stats.pendingReviewCount}
              prefix={<ClockCircleOutlined className="text-indigo-600" />}
              valueStyle={{ color: stats.pendingReviewCount > 0 ? '#4f46e5' : undefined }}
            />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card hoverable onClick={() => navigate('/deposits')}>
            <Statistic
              title="待退还押金"
              value={stats.pendingDepositCount}
              prefix={<PayCircleOutlined className="text-amber-500" />}
              valueStyle={{ color: stats.pendingDepositCount > 0 ? '#d97706' : undefined }}
            />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card>
            <Statistic
              title="今日录制场次"
              value={stats.todayRecordingCount}
              prefix={<CheckCircleOutlined className="text-emerald-600" />}
            />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card hoverable onClick={() => navigate('/studios')}>
            <Statistic
              title="已上架录音间"
              value={stats.publishedStudioCount}
              prefix={<SoundOutlined className="text-sky-600" />}
            />
          </Card>
        </Col>
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
          <Card
            title="待审核预约（快捷处理）"
            extra={
              <Button type="link" onClick={() => navigate('/bookings')}>
                全部
              </Button>
            }
          >
            <Table
              rowKey="id"
              loading={isLoading}
              pagination={false}
              size="small"
              dataSource={data?.pendingReviews || []}
              locale={{ emptyText: <Empty description="暂无待审核预约" /> }}
              columns={[
                {
                  title: '录音间 / 日期时段',
                  render: (_, r: any) => (
                    <div>
                      <div className="font-medium text-slate-800">{r.studio?.name}</div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        {r.bookingDate} {minutesToHHmm(r.startMinute)}-{minutesToHHmm(r.endMinute)}
                      </div>
                    </div>
                  ),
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
                  title: '实付金额',
                  render: (_, r: any) => (
                    <span className="tabular-nums font-medium">
                      {formatMoneyCents(r.totalFeeCents)}
                    </span>
                  ),
                },
                {
                  title: '操作',
                  width: 150,
                  render: (_, r: any) => (
                    <Space size="small">
                      <Button
                        type="primary"
                        size="small"
                        loading={reviewMutation.isPending}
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
                    </Space>
                  ),
                },
              ]}
            />
          </Card>
        </Col>

        <Col xs={24} lg={10}>
          <Card title="今日录制排班">
            {(data?.todayBookings || []).length === 0 ? (
              <Empty description="今日暂无录制安排" />
            ) : (
              <div className="space-y-3">
                {(data?.todayBookings || []).map((b: any) => {
                  const meta = BOOKING_STATUS_META[b.status as BookingStatus] || {
                    label: b.status,
                    color: 'default',
                  };
                  return (
                    <div
                      key={b.id}
                      className="p-3 rounded-lg border border-slate-200 bg-white flex items-center justify-between"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-indigo-600 tabular-nums">
                            {minutesToHHmm(b.startMinute)}-{minutesToHHmm(b.endMinute)}
                          </span>
                          <span className="font-medium text-slate-800">{b.studio?.name}</span>
                        </div>
                        <div className="text-xs text-slate-500 mt-1">
                          节目：{b.programNameSnapshot} · {b.participantCount}人
                        </div>
                      </div>
                      <Tag color={meta.color}>{meta.label}</Tag>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </Col>
      </Row>

      <Modal
        title="驳回预约申请"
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
        <Typography.Paragraph type="secondary">
          驳回后将立即释放该时段，若用户已付款，系统将自动全额原路退还租金与押金。
        </Typography.Paragraph>
        <Input.TextArea
          rows={3}
          placeholder="请输入驳回原因（将展示给预约用户）"
          value={rejectNote}
          onChange={(e) => setRejectNote(e.target.value)}
        />
      </Modal>
    </div>
  );
}
