import { AudioOutlined, LockOutlined, UserOutlined } from '@ant-design/icons';
import { App, Button, Card, Form, Input, Typography } from 'antd';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiRequest, setAdminToken } from '../api/client';

export default function Login() {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);

  const onFinish = async (values: { username: string; password: string }) => {
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string }>('/api/admin/auth/login', {
        method: 'POST',
        body: values,
      });
      setAdminToken(res.token);
      message.success('登录成功');
      navigate('/');
    } catch (err) {
      message.error(err instanceof Error ? err.message : '登录失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-900 px-4">
      <Card className="w-full max-w-md shadow-2xl border-0">
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-indigo-600 text-white text-2xl mb-3">
            <AudioOutlined />
          </div>
          <Typography.Title level={3} style={{ marginBottom: 4 }}>
            WavCalandar 控制台
          </Typography.Title>
          <Typography.Text type="secondary">
            录音间排班、预约审核与押金结算系统
          </Typography.Text>
        </div>

        <Form layout="vertical" onFinish={onFinish} initialValues={{ username: 'admin', password: '' }}>
          <Form.Item
            name="username"
            label="管理员账号"
            rules={[{ required: true, message: '请输入管理员账号' }]}
          >
            <Input prefix={<UserOutlined />} placeholder="请输入账号" size="large" />
          </Form.Item>
          <Form.Item
            name="password"
            label="密码"
            rules={[{ required: true, message: '请输入密码' }]}
          >
            <Input.Password prefix={<LockOutlined />} placeholder="请输入密码" size="large" />
          </Form.Item>
          <Button type="primary" htmlType="submit" size="large" block loading={loading}>
            登录控制台
          </Button>
        </Form>

        <div className="mt-4 text-center text-xs text-slate-400">
          默认演示账号：admin / admin123
        </div>
      </Card>
    </div>
  );
}
