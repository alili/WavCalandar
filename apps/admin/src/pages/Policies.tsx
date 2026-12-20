import { DeleteOutlined, EditOutlined, PlusOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatRefundPolicySummary } from '@wavcalandar/shared';
import {
  App,
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
} from 'antd';
import { useState } from 'react';
import { apiRequest } from '../api/client';

export default function Policies() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [form] = Form.useForm();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-policies'],
    queryFn: () => apiRequest<{ items: any[] }>('/api/admin/refund-policies'),
  });

  const saveMutation = useMutation({
    mutationFn: (values: any) => {
      const payload = {
        name: values.name,
        description: values.description || '',
        fullRefundBeforeApproval: Boolean(values.fullRefundBeforeApproval),
        refundDepositOnCancel: Boolean(values.refundDepositOnCancel),
        isDefault: Boolean(values.isDefault),
        tiers: (values.tiers || []).map((t: any) => ({
          minHoursBeforeStart: Number(t.minHoursBeforeStart),
          rentalRefundPercent: Number(t.rentalRefundPercent),
        })),
      };
      return editingId
        ? apiRequest(`/api/admin/refund-policies/${editingId}`, {
            method: 'PUT',
            body: payload,
          })
        : apiRequest('/api/admin/refund-policies', {
            method: 'POST',
            body: payload,
          });
    },
    onSuccess: () => {
      message.success('退费规则已保存');
      setModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ['admin-policies'] });
    },
    onError: (err: Error) => message.error(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/api/admin/refund-policies/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      message.success('已删除');
      queryClient.invalidateQueries({ queryKey: ['admin-policies'] });
    },
    onError: (err: Error) => message.error(err.message),
  });

  const openCreate = () => {
    setEditingId(null);
    form.setFieldsValue({
      name: '',
      description: '',
      fullRefundBeforeApproval: true,
      refundDepositOnCancel: true,
      isDefault: false,
      tiers: [
        { minHoursBeforeStart: 24, rentalRefundPercent: 100 },
        { minHoursBeforeStart: 12, rentalRefundPercent: 50 },
      ],
    });
    setModalOpen(true);
  };

  const openEdit = (record: any) => {
    setEditingId(record.id);
    form.setFieldsValue({
      name: record.name,
      description: record.description,
      fullRefundBeforeApproval: record.fullRefundBeforeApproval,
      refundDepositOnCancel: record.refundDepositOnCancel,
      isDefault: record.isDefault,
      tiers: record.tiers || [],
    });
    setModalOpen(true);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <Typography.Title level={4} style={{ margin: 0 }}>
            退费规则模板
          </Typography.Title>
          <Typography.Text type="secondary">
            配置按开录前剩余小时数退还租金的阶梯比例与押金退还策略，预约下单时自动快照固化
          </Typography.Text>
        </div>
        <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
          新建退费规则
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
              title: '模板名称',
              render: (_, r: any) => (
                <div>
                  <div className="font-semibold">
                    {r.name} {r.isDefault && <Tag color="indigo">默认</Tag>}
                  </div>
                  <div className="text-xs text-slate-500">{r.description}</div>
                </div>
              ),
            },
            {
              title: '规则明细预览',
              render: (_, r: any) => (
                <ul className="m-0 pl-4 text-xs text-slate-600 space-y-0.5">
                  {formatRefundPolicySummary(r).map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              ),
            },
            {
              title: '操作',
              width: 140,
              render: (_, r: any) => (
                <Space>
                  <Button type="link" size="small" icon={<EditOutlined />} onClick={() => openEdit(r)}>
                    编辑
                  </Button>
                  <Popconfirm
                    title="确定删除该退费规则？"
                    onConfirm={() => deleteMutation.mutate(r.id)}
                  >
                    <Button type="link" size="small" danger icon={<DeleteOutlined />}>
                      删除
                    </Button>
                  </Popconfirm>
                </Space>
              ),
            },
          ]}
        />
      </Card>

      <Modal
        title={editingId ? '编辑退费规则' : '新建退费规则'}
        width={620}
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={saveMutation.isPending}
      >
        <Form form={form} layout="vertical" onFinish={(v) => saveMutation.mutate(v)}>
          <Form.Item
            name="name"
            label="规则名称"
            rules={[{ required: true, message: '请输入规则名称' }]}
          >
            <Input placeholder="例如：标准阶梯退费" />
          </Form.Item>
          <Form.Item name="description" label="规则说明">
            <Input placeholder="简要描述该规则适用场景" />
          </Form.Item>

          <Space size="large" className="mb-4">
            <Form.Item
              name="fullRefundBeforeApproval"
              label="审核前取消全额退"
              valuePropName="checked"
              style={{ marginBottom: 0 }}
            >
              <Switch />
            </Form.Item>
            <Form.Item
              name="refundDepositOnCancel"
              label="取消时押金全额退还"
              valuePropName="checked"
              style={{ marginBottom: 0 }}
            >
              <Switch />
            </Form.Item>
            <Form.Item
              name="isDefault"
              label="设为默认模板"
              valuePropName="checked"
              style={{ marginBottom: 0 }}
            >
              <Switch />
            </Form.Item>
          </Space>

          <Typography.Text strong className="block mb-2">
            租金阶梯退费档位（按开录前剩余小时数匹配）
          </Typography.Text>
          <Form.List name="tiers">
            {(fields, { add, remove }) => (
              <div className="space-y-2">
                {fields.map(({ key, name, ...restField }) => (
                  <div key={key} className="flex items-center gap-3">
                    <span>开录前 ≥</span>
                    <Form.Item
                      {...restField}
                      name={[name, 'minHoursBeforeStart']}
                      rules={[{ required: true }]}
                      style={{ marginBottom: 0 }}
                    >
                      <InputNumber min={0} max={720} addonAfter="小时" />
                    </Form.Item>
                    <span>退还租金</span>
                    <Form.Item
                      {...restField}
                      name={[name, 'rentalRefundPercent']}
                      rules={[{ required: true }]}
                      style={{ marginBottom: 0 }}
                    >
                      <InputNumber min={0} max={100} addonAfter="%" />
                    </Form.Item>
                    <Button type="text" danger icon={<DeleteOutlined />} onClick={() => remove(name)} />
                  </div>
                ))}
                <Button type="dashed" onClick={() => add({ minHoursBeforeStart: 6, rentalRefundPercent: 50 })} block icon={<PlusOutlined />}>
                  添加阶梯档位
                </Button>
              </div>
            )}
          </Form.List>
        </Form>
      </Modal>
    </div>
  );
}
