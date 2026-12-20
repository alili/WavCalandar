import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DAY_TYPE_META, DayType, resolveDayType } from '@wavcalandar/shared';
import { App, Button, Calendar, Card, Input, Modal, Radio, Space, Tag, Typography } from 'antd';
import dayjs, { Dayjs } from 'dayjs';
import { useMemo, useState } from 'react';
import { apiRequest } from '../api/client';

export default function CalendarPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();

  const [currentMonth, setCurrentMonth] = useState<Dayjs>(dayjs());
  const [editingDate, setEditingDate] = useState<string | null>(null);
  const [selectedType, setSelectedType] = useState<DayType>(DayType.WEEKEND_HOLIDAY);
  const [label, setLabel] = useState('');

  const monthStr = currentMonth.format('YYYY-MM');

  const { data } = useQuery({
    queryKey: ['admin-calendar', monthStr],
    queryFn: () =>
      apiRequest<{ items: any[] }>(`/api/admin/calendar-overrides?month=${monthStr}`),
  });

  const overrideMap = useMemo(() => {
    const map: Record<string, { dayType: DayType; label: string }> = {};
    for (const item of data?.items || []) {
      map[item.date] = { dayType: item.dayType as DayType, label: item.label };
    }
    return map;
  }, [data]);

  const saveMutation = useMutation({
    mutationFn: () =>
      apiRequest('/api/admin/calendar-overrides', {
        method: 'PUT',
        body: { date: editingDate, dayType: selectedType, label },
      }),
    onSuccess: () => {
      message.success('日期类型已更新');
      setEditingDate(null);
      queryClient.invalidateQueries({ queryKey: ['admin-calendar'] });
    },
    onError: (err: Error) => message.error(err.message),
  });

  const resetMutation = useMutation({
    mutationFn: (dateStr: string) =>
      apiRequest(`/api/admin/calendar-overrides/${dateStr}`, { method: 'DELETE' }),
    onSuccess: () => {
      message.success('已恢复自然日默认');
      setEditingDate(null);
      queryClient.invalidateQueries({ queryKey: ['admin-calendar'] });
    },
  });

  const handleSelect = (date: Dayjs) => {
    const dateStr = date.format('YYYY-MM-DD');
    const existing = overrideMap[dateStr];
    setEditingDate(dateStr);
    setSelectedType(existing?.dayType || resolveDayType(dateStr));
    setLabel(existing?.label || '');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Typography.Title level={4} style={{ margin: 0 }}>
            节假日与营业日历
          </Typography.Title>
          <Typography.Text type="secondary">
            点击任意日期可手动覆写为「工作日（调休补班）」「周末/节假日」或「闭馆停业」，直接影响所有录音间当日计价与可约状态
          </Typography.Text>
        </div>
        <Space>
          <Tag color="blue">工作日</Tag>
          <Tag color="orange">周末/节假日</Tag>
          <Tag color="red">闭馆停业</Tag>
        </Space>
      </div>

      <Card>
        <Calendar
          value={currentMonth}
          onPanelChange={(val) => setCurrentMonth(val)}
          onSelect={(val, info) => {
            if (info.source === 'date') handleSelect(val);
          }}
          cellRender={(current, info) => {
            if (info.type !== 'date') return null;
            const dateStr = current.format('YYYY-MM-DD');
            const ov = overrideMap[dateStr];
            const dayType = resolveDayType(dateStr, overrideMap);
            const meta = DAY_TYPE_META[dayType];
            return (
              <div className="space-y-1">
                <Tag color={meta.color} style={{ fontSize: 11, margin: 0 }}>
                  {ov?.label || meta.shortLabel}
                </Tag>
                {ov && (
                  <div className="text-[10px] text-slate-400">已覆写</div>
                )}
              </div>
            );
          }}
        />
      </Card>

      <Modal
        title={`设置日期类型 · ${editingDate || ''}`}
        open={Boolean(editingDate)}
        onCancel={() => setEditingDate(null)}
        footer={[
          editingDate && overrideMap[editingDate] ? (
            <Button
              key="reset"
              onClick={() => editingDate && resetMutation.mutate(editingDate)}
              loading={resetMutation.isPending}
            >
              恢复自然日默认
            </Button>
          ) : null,
          <Button key="cancel" onClick={() => setEditingDate(null)}>
            取消
          </Button>,
          <Button
            key="save"
            type="primary"
            onClick={() => saveMutation.mutate()}
            loading={saveMutation.isPending}
          >
            保存覆写
          </Button>,
        ]}
      >
        <div className="space-y-4">
          <div>
            <Typography.Text className="block mb-2">选择当日类型</Typography.Text>
            <Radio.Group
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value)}
            >
              <Radio.Button value={DayType.WORKDAY}>工作日（含调休补班）</Radio.Button>
              <Radio.Button value={DayType.WEEKEND_HOLIDAY}>周末/节假日</Radio.Button>
              <Radio.Button value={DayType.CLOSED}>闭馆停业</Radio.Button>
            </Radio.Group>
          </div>
          <div>
            <Typography.Text className="block mb-1">节日/备注名称（可选）</Typography.Text>
            <Input
              placeholder="例如：春节假期 / 调休上班 / 周年庆闭馆"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
