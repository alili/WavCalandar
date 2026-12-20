import { EditOutlined, PlusOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DayType,
  DepositMode,
  PricingMode,
  STUDIO_STATUS_META,
  StudioStatus,
  formatMoneyCents,
} from '@wavcalandar/shared';
import { App, Button, Card, Space, Switch, Table, Tag, Typography } from 'antd';
import { useNavigate } from 'react-router-dom';
import { apiRequest } from '../api/client';

export default function Studios() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { message } = App.useApp();

  const { data, isLoading } = useQuery({
    queryKey: ['admin-studios'],
    queryFn: () => apiRequest<{ items: any[] }>('/api/admin/studios'),
  });

  const toggleStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: StudioStatus }) =>
      apiRequest(`/api/admin/studios/${id}/status`, {
        method: 'PATCH',
        body: { status },
      }),
    onSuccess: (_, vars) => {
      message.success(vars.status === StudioStatus.PUBLISHED ? '录音间已上架' : '录音间已下架');
      queryClient.invalidateQueries({ queryKey: ['admin-studios'] });
    },
    onError: (err: Error) => message.error(err.message),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <Typography.Title level={4} style={{ margin: 0 }}>
            录音间管理
          </Typography.Title>
          <Typography.Text type="secondary">
            配置录音间可用时段、工作日/周末假日差异化价格、预约时长与押金退费规则
          </Typography.Text>
        </div>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => navigate('/studios/new')}>
          新建录音间
        </Button>
      </div>

      <Card>
        <Table
          rowKey="id"
          loading={isLoading}
          dataSource={data?.items || []}
          pagination={false}
          columns={[
            {
              title: '录音间名称',
              render: (_, r) => (
                <div className="flex items-center gap-3">
                  {r.coverUrl ? (
                    <img
                      src={r.coverUrl}
                      alt={r.name}
                      className="w-14 h-10 object-cover rounded border border-slate-200"
                    />
                  ) : (
                    <div className="w-14 h-10 rounded bg-slate-100 flex items-center justify-center text-xs text-slate-400">
                      无图
                    </div>
                  )}
                  <div>
                    <div className="font-semibold text-slate-800">{r.name}</div>
                    <div className="text-xs text-slate-500">
                      {r.address || '未填写地址'} · 最多 {r.maxCapacity} 人
                    </div>
                  </div>
                </div>
              ),
            },
            {
              title: '收费与押金策略',
              render: (_, r) => {
                const workdayRules = (r.timeRules || []).filter(
                  (t: any) => t.dayType === DayType.WORKDAY && t.isEnabled,
                );
                const holidayRules = (r.timeRules || []).filter(
                  (t: any) => t.dayType === DayType.WEEKEND_HOLIDAY && t.isEnabled,
                );
                const minWorkday = workdayRules.length
                  ? Math.min(...workdayRules.map((t: any) => t.hourlyPriceCents))
                  : null;
                const minHoliday = holidayRules.length
                  ? Math.min(...holidayRules.map((t: any) => t.hourlyPriceCents))
                  : null;

                return (
                  <div className="space-y-1 text-xs">
                    <div>
                      {r.pricingMode === PricingMode.FREE ? (
                        <Tag color="green">租金免费</Tag>
                      ) : (
                        <span className="tabular-nums text-slate-700">
                          平日 {minWorkday !== null ? `${formatMoneyCents(minWorkday)}/h 起` : '未配'} ·
                          假日 {minHoliday !== null ? `${formatMoneyCents(minHoliday)}/h 起` : '未配'}
                        </span>
                      )}
                    </div>
                    <div>
                      {r.depositMode === DepositMode.FREE && <Tag>免押金</Tag>}
                      {r.depositMode === DepositMode.FIXED && (
                        <Tag color="blue">固定押金 {formatMoneyCents(r.depositAmountCents)}</Tag>
                      )}
                      {r.depositMode === DepositMode.PERCENTAGE && (
                        <Tag color="purple">租金 {r.depositPercent}% 押金</Tag>
                      )}
                    </div>
                  </div>
                );
              },
            },
            {
              title: '时长规则',
              render: (_, r) => (
                <div className="text-xs text-slate-600 tabular-nums">
                  <div>
                    粒度 {r.slotGranularityMinutes} 分 · 缓冲 {r.bufferMinutes} 分
                  </div>
                  <div>
                    单次 {r.minDurationMinutes / 60}h ~ {r.maxDurationMinutes / 60}h
                  </div>
                </div>
              ),
            },
            {
              title: '退费模板',
              render: (_, r) => <Tag>{r.refundPolicy?.name || '默认规则'}</Tag>,
            },
            {
              title: '上架状态',
              render: (_, r) => {
                const isPublished = r.status === StudioStatus.PUBLISHED;
                const meta = STUDIO_STATUS_META[r.status as StudioStatus] || {
                  label: r.status,
                  color: 'default',
                };
                return (
                  <Space>
                    <Switch
                      checked={isPublished}
                      loading={toggleStatusMutation.isPending}
                      onChange={(checked) =>
                        toggleStatusMutation.mutate({
                          id: r.id,
                          status: checked ? StudioStatus.PUBLISHED : StudioStatus.UNPUBLISHED,
                        })
                      }
                    />
                    <Tag color={meta.color}>{meta.label}</Tag>
                  </Space>
                );
              },
            },
            {
              title: '操作',
              width: 110,
              render: (_, r) => (
                <Button
                  type="link"
                  icon={<EditOutlined />}
                  onClick={() => navigate(`/studios/${r.id}`)}
                >
                  配置
                </Button>
              ),
            },
          ]}
        />
      </Card>
    </div>
  );
}
