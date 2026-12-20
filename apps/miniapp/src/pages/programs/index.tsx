import { Button, Input, Text, View } from '@tarojs/components';
import Taro, { useDidShow } from '@tarojs/taro';
import { useState } from 'react';
import { ensureLogin, request } from '../../services/api';

export default function ProgramsPage() {
  const [items, setItems] = useState<any[]>([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  const loadList = async () => {
    await ensureLogin();
    const res = await request<{ items: any[] }>('/api/miniapp/programs');
    setItems(res.items || []);
  };

  useDidShow(() => {
    loadList().catch(() => null);
  });

  const handleAdd = async () => {
    if (!name.trim()) {
      Taro.showToast({ title: '请输入节目名称', icon: 'none' });
      return;
    }
    try {
      await request('/api/miniapp/programs', {
        method: 'POST',
        data: { name: name.trim(), description: description.trim() },
      });
      setName('');
      setDescription('');
      Taro.showToast({ title: '节目已登记', icon: 'success' });
      loadList();
    } catch (err) {
      Taro.showToast({ title: err instanceof Error ? err.message : '添加失败', icon: 'none' });
    }
  };

  const handleDelete = async (id: string) => {
    await request(`/api/miniapp/programs/${id}`, { method: 'DELETE' });
    Taro.showToast({ title: '已移除', icon: 'success' });
    loadList();
  };

  return (
    <View className='page-container'>
      <View className='card'>
        <View className='section-title'>登记新节目</View>
        <Input
          className='input-box'
          style={{ marginBottom: '14px' }}
          placeholder='节目名称（如：声波漫游）'
          value={name}
          onInput={(e) => setName(e.detail.value)}
        />
        <Input
          className='input-box'
          style={{ marginBottom: '18px' }}
          placeholder='节目简介（选填）'
          value={description}
          onInput={(e) => setDescription(e.detail.value)}
        />
        <Button className='btn-primary' onClick={handleAdd}>
          添加节目
        </Button>
      </View>

      <View className='section-title'>已登记节目 ({items.length})</View>
      {items.map((p) => (
        <View
          key={p.id}
          className='card'
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
        >
          <View>
            <View style={{ fontSize: '30px', fontWeight: 600 }}>{p.name}</View>
            {p.description && <View className='muted'>{p.description}</View>}
          </View>
          <Text className='badge badge-red' onClick={() => handleDelete(p.id)}>
            删除
          </Text>
        </View>
      ))}
    </View>
  );
}
