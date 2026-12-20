import { ArrowLeftOutlined, DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DayType,
  DepositMode,
  PricingMode,
  StudioStatus,
  minutesToHHmm,
  validateTimeRulesNoOverlap,
} from '@wavcalandar/shared';
import {
  App,
  Button,
  Card,
  Col,
  DatePicker,
  Divider,
  Form,
  Input,
  InputNumber,
  Radio,
  Row,
  Select,
  Space,
  Switch,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import dayjs from 'dayjs';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { apiRequest } from '../api/client';

interface EditableRule {
  key: string;
  dayType: 'WORKDAY' | 'WEEKEND_HOLIDAY';
  startMinute: number;
  endMinute: number;
  hourlyPriceYuan: number;
  isEnabled: boolean;
}

export default function StudioEditor() {
  const { id } = useParams();
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const [form] = Form.useForm();

  const pricingMode = Form.useWatch('pricingMode', form) || PricingMode.PAID;
  const depositMode = Form.useWatch('depositMode', form) || DepositMode.FIXED;
  const granularity = Form.useWatch('slotGranularityMinutes', form) || 30;

  const [rules, setRules] = useState<EditableRule[]>([
    {
      key: 'w1',
      dayType: 'WORKDAY',
      startMinute: 540,
      endMinute: 1080,
      hourlyPriceYuan: 160,
      isEnabled: true,
    },
    {
      key: 'w2',
      dayType: 'WORKDAY',
      startMinute: 1080,
      endMinute: 1320,
      hourlyPriceYuan: 220,
      isEnabled: true,
    },
    {
      key: 'h1',
      dayType: 'WEEKEND_HOLIDAY',
      startMinute: 600,
      endMinute: 1320,
      hourlyPriceYuan: 280,
      isEnabled: true,
    },
  ]);

  const [blackoutDraft, setBlackoutDraft] = useState({
    date: dayjs().add(1, 'day'),
    startMinute: 540,
    endMinute: 720,
    reason: '',
  });

  const { data: policiesData } = useQuery({
    queryKey: ['admin-policies'],
    queryFn: () => apiRequest<{ items: any[] }>('/api/admin/refund-policies'),
  });

  const { data: studioData, isLoading: studioLoading } = useQuery({
    queryKey: ['admin-studio', id],
    queryFn: () => apiRequest<{ studio: any }>(`/api/admin/studios/${id}`),
    enabled: !isNew,
  });

  useEffect(() => {
    if (studioData?.studio) {
      const s = studioData.studio;
      form.setFieldsValue({
        name: s.name,
        address: s.address,
        description: s.description,
        coverUrl: s.coverUrl,
        maxCapacity: s.maxCapacity,
        equipmentTagsText: (s.equipmentTags || []).join(', '),
        status: s.status,
        slotGranularityMinutes: s.slotGranularityMinutes,
        minDurationMinutes: s.minDurationMinutes,
        maxDurationMinutes: s.maxDurationMinutes,
        minAdvanceHours: s.minAdvanceHours,
        maxAdvanceDays: s.maxAdvanceDays,
        bufferMinutes: s.bufferMinutes,
        pricingMode: s.pricingMode,
        depositMode: s.depositMode,
        depositAmountYuan: Number((s.depositAmountCents / 100).toFixed(2)),
        depositPercent: s.depositPercent,
        paymentTimeoutMinutes: s.paymentTimeoutMinutes,
        refundPolicyId: s.refundPolicyId,
      });

      if (Array.isArray(s.timeRules)) {
        setRules(
          s.timeRules.map((r: any, idx: number) => ({
            key: r.id || `rule-${idx}`,
            dayType: r.dayType,
            startMinute: r.startMinute,
            endMinute: r.endMinute,
            hourlyPriceYuan: Number((r.hourlyPriceCents / 100).toFixed(2)),
            isEnabled: r.isEnabled,
          })),
        );
      }
    }
  }, [studioData, form]);

  const timeOptions = useMemo(() => {
    const step = granularity === 60 ? 60 : 30;
    const opts: Array<{ value: number; label: string }> = [];
    for (let m = 0; m <= 1440; m += step) {
      opts.push({ value: m, label: minutesToHHmm(m) });
    }
    return opts;
  }, [granularity]);

  const saveMutation = useMutation({
    mutationFn: async (values: any) => {
      const payload = {
        name: values.name,
        address: values.address || '',
        description: values.description || '',
        coverUrl: values.coverUrl || '',
        maxCapacity: Number(values.maxCapacity),
        equipmentTags: (values.equipmentTagsText || '')
          .split(/[,，]/)
          .map((s: string) => s.trim())
          .filter(Boolean),
        status: values.status || StudioStatus.DRAFT,
        slotGranularityMinutes: Number(values.slotGranularityMinutes),
        minDurationMinutes: Number(values.minDurationMinutes),
        maxDurationMinutes: Number(values.maxDurationMinutes),
        minAdvanceHours: Number(values.minAdvanceHours),
        maxAdvanceDays: Number(values.maxAdvanceDays),
        bufferMinutes: Number(values.bufferMinutes),
        pricingMode: values.pricingMode,
        depositMode: values.depositMode,
        depositAmountCents:
          values.depositMode === DepositMode.FIXED
            ? Math.round(Number(values.depositAmountYuan || 0) * 100)
            : 0,
        depositPercent:
          values.depositMode === DepositMode.PERCENTAGE ? Number(values.depositPercent || 0) : 0,
        paymentTimeoutMinutes: Number(values.paymentTimeoutMinutes),
        refundPolicyId: values.refundPolicyId || null,
      };

      const mappedRules = rules.map((r) => ({
        dayType: r.dayType,
        startMinute: r.startMinute,
        endMinute: r.endMinute,
        hourlyPriceCents:
          values.pricingMode === PricingMode.FREE ? 0 : Math.round(r.hourlyPriceYuan * 100),
        isEnabled: r.isEnabled,
      }));

      const overlapErr = validateTimeRulesNoOverlap(
        mappedRules,
        payload.slotGranularityMinutes,
      );
      if (overlapErr) {
        throw new Error(overlapErr);
      }

      const savedStudio = isNew
        ? await apiRequest<{ studio: any }>('/api/admin/studios', {
            method: 'POST',
            body: payload,
          })
        : await apiRequest<{ studio: any }>(`/api/admin/studios/${id}`, {
            method: 'PUT',
            body: payload,
          });

      const targetId = savedStudio.studio.id;
      await apiRequest(`/api/admin/studios/${targetId}/time-rules`, {
        method: 'PUT',
        body: { rules: mappedRules },
      });

      return savedStudio.studio;
    },
    onSuccess: (studio) => {
      message.success('录音间配置已保存');
      queryClient.invalidateQueries({ queryKey: ['admin-studios'] });
      queryClient.invalidateQueries({ queryKey: ['admin-studio', studio.id] });
      if (isNew) {
        navigate(`/studios/${studio.id}`, { replace: true });
      }
    },
    onError: (err: Error) => message.error(err.message),
  });

  const addBlackoutMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/admin/studios/${id}/blackouts`, {
        method: 'POST',
        body: {
          date: blackoutDraft.date.format('YYYY-MM-DD'),
          startMinute: blackoutDraft.startMinute,
          endMinute: blackoutDraft.endMinute,
          reason: blackoutDraft.reason,
        },
      }),
    onSuccess: () => {
      message.success('已添加屏蔽时段');
      setBlackoutDraft((prev) => ({ ...prev, reason: '' }));
      queryClient.invalidateQueries({ queryKey: ['admin-studio', id] });
    },
    onError: (err: Error) => message.error(err.message),
  });

  const deleteBlackoutMutation = useMutation({
    mutationFn: (blackoutId: string) =>
      apiRequest(`/api/admin/studios/${id}/blackouts/${blackoutId}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      message.success('已移除屏蔽时段');
      queryClient.invalidateQueries({ queryKey: ['admin-studio', id] });
    },
  });

  const renderRuleTable = (dayType: 'WORKDAY' | 'WEEKEND_HOLIDAY') => {
    const filtered = rules.filter((r) => r.dayType === dayType);
    return (
      <div className="space-y-3">
        <div className="flex justify-between items-center">
          <Typography.Text type="secondary">
            {dayType === DayType.WORKDAY
              ? '适用于普通工作日（周一至周五及调休上班日）'
              : '适用于周六日与控制台标记的法定节假日'}
          </Typography.Text>
          <Button
            size="small"
            icon={<PlusOutlined />}
            onClick={() =>
              setRules((prev) => [
                ...prev,
                {
                  key: `r-${Date.now()}`,
                  dayType,
                  startMinute: 540,
                  endMinute: 1080,
                  hourlyPriceYuan: dayType === 'WORKDAY' ? 160 : 240,
                  isEnabled: true,
                },
              ])
            }
          >
            新增时段
          </Button>
        </div>

        <Table
          rowKey="key"
          pagination={false}
          size="small"
          dataSource={filtered}
          columns={[
            {
              title: '开始时间',
              render: (_, r) => (
                <Select
                  style={{ width: 110 }}
                  value={r.startMinute}
                  options={timeOptions.slice(0, -1)}
                  onChange={(v) =>
                    setRules((prev) =>
                      prev.map((item) => (item.key === r.key ? { ...item, startMinute: v } : item)),
                    )
                  }
                />
              ),
            },
            {
              title: '结束时间',
              render: (_, r) => (
                <Select
                  style={{ width: 110 }}
                  value={r.endMinute}
                  options={timeOptions.slice(1)}
                  onChange={(v) =>
                    setRules((prev) =>
                      prev.map((item) => (item.key === r.key ? { ...item, endMinute: v } : item)),
                    )
                  }
                />
              ),
            },
            {
              title: '每小时价格（元/小时）',
              render: (_, r) =>
                pricingMode === PricingMode.FREE ? (
                  <Tag color="green">免费开放（¥0）</Tag>
                ) : (
                  <InputNumber
                    min={0}
                    step={10}
                    value={r.hourlyPriceYuan}
                    addonAfter="元/h"
                    onChange={(v) =>
                      setRules((prev) =>
                        prev.map((item) =>
                          item.key === r.key ? { ...item, hourlyPriceYuan: Number(v ?? 0) } : item,
                        ),
                      )
                    }
                  />
                ),
            },
            {
              title: '启用',
              width: 80,
              render: (_, r) => (
                <Switch
                  size="small"
                  checked={r.isEnabled}
                  onChange={(checked) =>
                    setRules((prev) =>
                      prev.map((item) =>
                        item.key === r.key ? { ...item, isEnabled: checked } : item,
                      ),
                    )
                  }
                />
              ),
            },
            {
              title: '操作',
              width: 70,
              render: (_, r) => (
                <Button
                  type="text"
                  danger
                  icon={<DeleteOutlined />}
                  onClick={() => setRules((prev) => prev.filter((item) => item.key !== r.key))}
                />
              ),
            },
          ]}
        />
      </div>
    );
  };

  return (
    <div className="space-y-4 pb-10">
      <div className="flex items-center justify-between">
        <Space>
          <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/studios')}>
            返回列表
          </Button>
          <Typography.Title level={4} style={{ margin: 0 }}>
            {isNew ? '新建录音间' : `编辑录音间：${studioData?.studio?.name || ''}`}
          </Typography.Title>
        </Space>
        <Button
          type="primary"
          size="large"
          loading={saveMutation.isPending}
          onClick={() => form.submit()}
        >
          保存全部配置
        </Button>
      </div>

      <Form
        form={form}
        layout="vertical"
        onFinish={(values) => saveMutation.mutate(values)}
        disabled={studioLoading}
        initialValues={{
          maxCapacity: 4,
          status: StudioStatus.PUBLISHED,
          slotGranularityMinutes: 30,
          minDurationMinutes: 60,
          maxDurationMinutes: 360,
          minAdvanceHours: 1,
          maxAdvanceDays: 30,
          bufferMinutes: 30,
          pricingMode: PricingMode.PAID,
          depositMode: DepositMode.FIXED,
          depositAmountYuan: 200,
          depositPercent: 30,
          paymentTimeoutMinutes: 15,
        }}
      >
        <Row gutter={[16, 16]}>
          <Col xs={24} lg={12}>
            <Card title="1. 基础信息" className="h-full">
              <Form.Item
                name="name"
                label="录音间名称"
                rules={[{ required: true, message: '请输入录音间名称' }]}
              >
                <Input placeholder="例如：A 厅 · 专业播客圆桌间" />
              </Form.Item>
              <Row gutter={12}>
                <Col span={12}>
                  <Form.Item name="address" label="房间位置/门牌号">
                    <Input placeholder="例如：3 号楼 201 室" />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item
                    name="maxCapacity"
                    label="最大录制人数"
                    rules={[{ required: true }]}
                  >
                    <InputNumber min={1} max={50} style={{ width: '100%' }} addonAfter="人" />
                  </Form.Item>
                </Col>
              </Row>
              <Form.Item name="coverUrl" label="封面图 URL">
                <Input placeholder="https://..." />
              </Form.Item>
              <Form.Item name="equipmentTagsText" label="设备标签（逗号分隔）">
                <Input placeholder="Shure SM7B ×4, RØDECaster Pro II, 吸音声学装修" />
              </Form.Item>
              <Form.Item name="description" label="录音间简介">
                <Input.TextArea rows={3} placeholder="介绍设备亮点、声学条件、交通指引等" />
              </Form.Item>
              <Form.Item name="status" label="上架状态">
                <Radio.Group>
                  <Radio.Button value={StudioStatus.PUBLISHED}>已上架</Radio.Button>
                  <Radio.Button value={StudioStatus.UNPUBLISHED}>暂下架</Radio.Button>
                  <Radio.Button value={StudioStatus.DRAFT}>草稿</Radio.Button>
                </Radio.Group>
              </Form.Item>
            </Card>
          </Col>

          <Col xs={24} lg={12}>
            <Card title="2. 时长、付费、押金与退费规则" className="h-full">
              <Row gutter={12}>
                <Col span={8}>
                  <Form.Item name="slotGranularityMinutes" label="时间片粒度">
                    <Select
                      options={[
                        { value: 30, label: '30 分钟' },
                        { value: 60, label: '60 分钟' },
                      ]}
                    />
                  </Form.Item>
                </Col>
                <Col span={8}>
                  <Form.Item name="minDurationMinutes" label="最短预约时长">
                    <Select
                      options={[
                        { value: 30, label: '30 分钟 (0.5h)' },
                        { value: 60, label: '60 分钟 (1h)' },
                        { value: 90, label: '90 分钟 (1.5h)' },
                        { value: 120, label: '120 分钟 (2h)' },
                      ]}
                    />
                  </Form.Item>
                </Col>
                <Col span={8}>
                  <Form.Item name="maxDurationMinutes" label="最长预约时长">
                    <Select
                      options={[
                        { value: 120, label: '2 小时' },
                        { value: 180, label: '3 小时' },
                        { value: 240, label: '4 小时' },
                        { value: 360, label: '6 小时' },
                        { value: 480, label: '8 小时' },
                        { value: 720, label: '12 小时' },
                      ]}
                    />
                  </Form.Item>
                </Col>
              </Row>

              <Row gutter={12}>
                <Col span={8}>
                  <Form.Item name="bufferMinutes" label="换场缓冲时长">
                    <Select
                      options={[
                        { value: 0, label: '无缓冲' },
                        { value: 30, label: '30 分钟' },
                        { value: 60, label: '60 分钟' },
                      ]}
                    />
                  </Form.Item>
                </Col>
                <Col span={8}>
                  <Form.Item name="minAdvanceHours" label="最少提前预约">
                    <InputNumber min={0} max={72} style={{ width: '100%' }} addonAfter="小时" />
                  </Form.Item>
                </Col>
                <Col span={8}>
                  <Form.Item name="maxAdvanceDays" label="最多可约未来">
                    <InputNumber min={1} max={180} style={{ width: '100%' }} addonAfter="天" />
                  </Form.Item>
                </Col>
              </Row>

              <Divider style={{ margin: '12px 0' }} />

              <Row gutter={12}>
                <Col span={12}>
                  <Form.Item name="pricingMode" label="租金收费方式">
                    <Radio.Group>
                      <Radio.Button value={PricingMode.PAID}>按时段收费</Radio.Button>
                      <Radio.Button value={PricingMode.FREE}>免费开放</Radio.Button>
                    </Radio.Group>
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item name="depositMode" label="押金收取方式">
                    <Select
                      options={[
                        { value: DepositMode.FREE, label: '免押金' },
                        { value: DepositMode.FIXED, label: '固定金额押金' },
                        { value: DepositMode.PERCENTAGE, label: '按租金比例押金' },
                      ]}
                    />
                  </Form.Item>
                </Col>
              </Row>

              {depositMode === DepositMode.FIXED && (
                <Form.Item name="depositAmountYuan" label="固定押金金额（元）">
                  <InputNumber min={1} step={50} style={{ width: '100%' }} addonAfter="元" />
                </Form.Item>
              )}
              {depositMode === DepositMode.PERCENTAGE && (
                <Form.Item name="depositPercent" label="押金占租金比例（%）">
                  <InputNumber min={1} max={200} style={{ width: '100%' }} addonAfter="%" />
                </Form.Item>
              )}

              <Row gutter={12}>
                <Col span={12}>
                  <Form.Item name="refundPolicyId" label="关联阶梯退费规则">
                    <Select
                      allowClear
                      placeholder="请选择退费规则模板"
                      options={(policiesData?.items || []).map((p: any) => ({
                        value: p.id,
                        label: p.isDefault ? `${p.name}（默认）` : p.name,
                      }))}
                    />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item name="paymentTimeoutMinutes" label="待支付锁单超时">
                    <InputNumber min={5} max={120} style={{ width: '100%' }} addonAfter="分钟" />
                  </Form.Item>
                </Col>
              </Row>
            </Card>
          </Col>
        </Row>

        <Card title="3. 可用时段与工作日/节假日差异化价格" className="mt-4">
          <Tabs
            items={[
              { key: 'WORKDAY', label: '工作日时段与价格', children: renderRuleTable('WORKDAY') },
              {
                key: 'WEEKEND_HOLIDAY',
                label: '周末 / 节假日时段与价格',
                children: renderRuleTable('WEEKEND_HOLIDAY'),
              },
            ]}
          />
        </Card>
      </Form>

      {!isNew && (
        <Card title="4. 临时维护 / 屏蔽时段">
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <DatePicker
              value={blackoutDraft.date}
              onChange={(d) => d && setBlackoutDraft((prev) => ({ ...prev, date: d }))}
            />
            <Select
              style={{ width: 105 }}
              value={blackoutDraft.startMinute}
              options={timeOptions.slice(0, -1)}
              onChange={(v) => setBlackoutDraft((prev) => ({ ...prev, startMinute: v }))}
            />
            <span>至</span>
            <Select
              style={{ width: 105 }}
              value={blackoutDraft.endMinute}
              options={timeOptions.slice(1)}
              onChange={(v) => setBlackoutDraft((prev) => ({ ...prev, endMinute: v }))}
            />
            <Input
              style={{ width: 240 }}
              placeholder="屏蔽原因（如：设备调试/内部录制）"
              value={blackoutDraft.reason}
              onChange={(e) => setBlackoutDraft((prev) => ({ ...prev, reason: e.target.value }))}
            />
            <Button
              type="primary"
              ghost
              loading={addBlackoutMutation.isPending}
              onClick={() => {
                if (!blackoutDraft.reason.trim()) {
                  message.warning('请填写屏蔽原因');
                  return;
                }
                addBlackoutMutation.mutate();
              }}
            >
              添加屏蔽
            </Button>
          </div>

          <Table
            rowKey="id"
            size="small"
            pagination={false}
            dataSource={studioData?.studio?.blackouts || []}
            columns={[
              { title: '日期', dataIndex: 'date', width: 130 },
              {
                title: '屏蔽时段',
                render: (_, r: any) => `${minutesToHHmm(r.startMinute)} - ${minutesToHHmm(r.endMinute)}`,
              },
              { title: '原因', dataIndex: 'reason' },
              {
                title: '操作',
                width: 80,
                render: (_, r: any) => (
                  <Button
                    type="link"
                    danger
                    size="small"
                    onClick={() => deleteBlackoutMutation.mutate(r.id)}
                  >
                    移除
                  </Button>
                ),
              },
            ]}
          />
        </Card>
      )}
    </div>
  );
}
