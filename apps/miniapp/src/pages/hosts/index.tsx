import { Button, Input, Text, View } from '@tarojs/components';
import Taro, { useDidShow } from '@tarojs/taro';
import { useState } from 'react';
import { ensureLogin, request } from '../../services/api';

export default function HostsPage() {
  const [items, setItems] = useState<any[]>([]);
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');

  const loadList = async () => {
    await ensureLogin();
    const res = await request<{ items: any[] }>('/api/miniapp/hosts');
    setItems(res.items || []);
  };

  useDidShow(() => {
    loadList().catch(() => null);
  });

  const handleAdd = async () => {
    if (!name.trim()) {
      Taro.showToast({ title: '请输入主播姓名', icon: 'none' });
      return;
    }
    try {
      await request('/api/miniapp/hosts', {
        method: 'POST',
        data: { name: name.trim(), contact: contact.trim() },
      });
      setName('');
      setContact('');
      Taro.showToast({ title: '主播已登记', icon: 'success' });
      loadList();
    } catch (err) {
      Taro.showToast({ title: err instanceof Error ? err.message : '添加失败', icon: 'none' });
    }
  };

  const handleDelete = async (id: string) => {
    await request(`/api/miniapp/hosts/${id}`, { method: 'DELETE' });
    Taro.showToast({ title: '已移除', icon: 'success' });
    loadList();
  };

  return (
    <View className='page-container'>
      <View className='card'>
        <View className='section-title'>登记新主播</View>
        <Input
          className='input-box'
          style={{ marginBottom: '14px' }}
          placeholder='主播姓名 / 昵称'
          value={name}
          onInput={(e) => setName(e.detail.value)}
        />
        <Input
          className='input-box'
          style={{ marginBottom: '18px' }}
          placeholder='联系方式（选填）'
          value={contact}
          onInput={(e) => setContact(e.detail.value)}
        />
        <Button className='btn-primary' onClick={handleAdd}>
          添加主播
        </Button>
      </View>

      <View className='section-title'>已登记主播 ({items.length})</View>
      {items.map((h) => (
        <View
          key={h.id}
          className='card'
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
        >
          <View>
            <View style={{ fontSize: '30px', fontWeight: 600 }}>{h.name}</View>
            {h.contact && <View className='muted'>联系：{h.contact}</View>}
          </View>
          <Text className='badge badge-red' onClick={() => handleDelete(h.id)}>
            删除
          </Text>
        </View>
      ))}
    </View>
  );
}
