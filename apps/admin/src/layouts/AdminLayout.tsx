import {
  AudioOutlined,
  CalendarOutlined,
  DashboardOutlined,
  LogoutOutlined,
  PayCircleOutlined,
  SafetyCertificateOutlined,
  ScheduleOutlined,
} from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Button, Layout, Menu, Space, Typography } from 'antd';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { apiRequest, clearAdminToken } from '../api/client';

const { Header, Sider, Content } = Layout;

export default function AdminLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(false);

  const { data: meData } = useQuery({
    queryKey: ['admin-me'],
    queryFn: () => apiRequest<{ admin: { displayName: string; username: string } }>('/api/admin/auth/me'),
  });

  const selectedKey = (() => {
    const p = location.pathname;
    if (p.startsWith('/studios')) return '/studios';
    if (p.startsWith('/bookings')) return '/bookings';
    if (p.startsWith('/deposits')) return '/deposits';
    if (p.startsWith('/policies')) return '/policies';
    if (p.startsWith('/calendar')) return '/calendar';
    return '/';
  })();

  const menuItems = [
    { key: '/', icon: <DashboardOutlined />, label: '运营工作台' },
    { key: '/studios', icon: <AudioOutlined />, label: '录音间管理' },
    { key: '/bookings', icon: <ScheduleOutlined />, label: '预约与审核' },
    { key: '/deposits', icon: <PayCircleOutlined />, label: '押金与流水' },
    { key: '/policies', icon: <SafetyCertificateOutlined />, label: '退费规则' },
    { key: '/calendar', icon: <CalendarOutlined />, label: '节假日日历' },
  ];

  const handleLogout = () => {
    clearAdminToken();
    navigate('/login');
  };

  return (
    <Layout className="min-h-screen">
      <Sider
        width={220}
        theme="dark"
        style={{ background: '#0f172a' }}
        breakpoint="lg"
        collapsedWidth={64}
        onCollapse={(val) => setCollapsed(val)}
      >
        <div className="h-16 flex items-center justify-center px-3 border-b border-slate-800 overflow-hidden">
          <div className="flex items-center gap-2.5 text-white font-semibold text-base tracking-tight whitespace-nowrap">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-indigo-600 text-white shrink-0">
              <AudioOutlined />
            </span>
            {!collapsed && <span>WavCalandar</span>}
          </div>
        </div>
        <Menu
          theme="dark"
          mode="inline"
          selectedKeys={[selectedKey]}
          items={menuItems}
          onClick={({ key }) => navigate(key)}
          style={{ background: '#0f172a', marginTop: 8 }}
        />
      </Sider>
      <Layout>
        <Header
          className="bg-white border-b border-slate-200 px-6 flex items-center justify-between"
          style={{ height: 60, lineHeight: '60px' }}
        >
          <Typography.Text strong className="text-slate-700 text-base">
            录音间预约管理控制台
          </Typography.Text>
          <Space>
            <Typography.Text type="secondary">
              {meData?.admin?.displayName || '管理员'}
            </Typography.Text>
            <Button
              type="text"
              icon={<LogoutOutlined />}
              onClick={handleLogout}
              size="small"
            >
              退出
            </Button>
          </Space>
        </Header>
        <Content className="p-6 bg-slate-50 min-h-[calc(100vh-60px)]">
          <div className="max-w-[1360px] mx-auto">
            <Outlet />
          </div>
        </Content>
      </Layout>
    </Layout>
  );
}
