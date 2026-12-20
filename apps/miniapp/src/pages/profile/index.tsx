import { Button, Text, View } from '@tarojs/components';
import Taro, { useDidShow } from '@tarojs/taro';
import { useState } from 'react';
import { ensureLogin, request } from '../../services/api';

export default function ProfilePage() {
  const [user, setUser] = useState<any>(null);
  const [devUsers, setDevUsers] = useState<any[]>([]);

  const loadProfile = async () => {
    try {
      const u = await ensureLogin();
      setUser(u);
      const devs = await request<{ users: any[] }>('/api/miniapp/auth/dev-users');
      setDevUsers(devs.users || []);
    } catch {
      // 忽略
    }
  };

  useDidShow(() => {
    loadProfile();
  });

  const switchAccount = async (openId: string) => {
    try {
      const u = await ensureLogin(openId);
      setUser(u);
      Taro.showToast({ title: `已切换为：${u.nickname}`, icon: 'success' });
    } catch (err) {
      Taro.showToast({ title: err instanceof Error ? err.message : '切换失败', icon: 'none' });
    }
  };

  return (
    <View className='page-container'>
      <View className='card' style={{ background: 'linear-gradient(135deg, #312e81, #4f46e5)', color: '#fff' }}>
        <View style={{ fontSize: '36px', fontWeight: 700 }}>{user?.nickname || '播客创作者'}</View>
        <View style={{ fontSize: '24px', color: '#c7d2fe', marginTop: '8px' }}>
          账号标识：{user?.openId || '-'}
        </View>
      </View>

      <View className='card'>
        <View className='section-title'>创作者档案管理</View>
        <View style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <Button
            className='btn-outline'
            onClick={() => Taro.navigateTo({ url: '/pages/programs/index' })}
          >
            我的节目档案（登记 / 管理）
          </Button>
          <Button
            className='btn-outline'
            onClick={() => Taro.navigateTo({ url: '/pages/hosts/index' })}
          >
            我的主播档案（登记 / 管理）
          </Button>
        </View>
      </View>

      {devUsers.length > 0 && (
        <View className='card'>
          <View className='section-title'>开发测试 · 切换演示用户</View>
          <View className='muted' style={{ marginBottom: '16px' }}>
            用于验证多用户节目/主播数据隔离与并发防超卖
          </View>
          <View style={{ display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
            {devUsers.map((du) => (
              <Text
                key={du.id}
                className={`badge ${user?.id === du.id ? 'badge-indigo' : 'badge-slate'}`}
                style={{ padding: '10px 20px', fontSize: '26px' }}
                onClick={() => switchAccount(du.openId)}
              >
                {du.nickname}
              </Text>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}
