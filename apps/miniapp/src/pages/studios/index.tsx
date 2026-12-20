import { Image, Text, View } from '@tarojs/components';
import Taro, { useDidShow } from '@tarojs/taro';
import { DepositMode, PricingMode, formatMoneyCents } from '@wavcalandar/shared';
import { useState } from 'react';
import { ensureLogin, request } from '../../services/api';
import './index.scss';

export default function StudiosPage() {
  const [filter, setFilter] = useState<'ALL' | 'PAID' | 'FREE'>('ALL');
  const [studios, setStudios] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const loadStudios = async (mode = filter) => {
    setLoading(true);
    try {
      await ensureLogin().catch(() => null);
      const query = mode === 'ALL' ? '' : `?pricingMode=${mode}`;
      const res = await request<{ items: any[] }>(`/api/miniapp/studios${query}`);
      setStudios(res.items || []);
    } catch (err) {
      Taro.showToast({
        title: err instanceof Error ? err.message : '加载失败',
        icon: 'none',
      });
    } finally {
      setLoading(false);
    }
  };

  useDidShow(() => {
    loadStudios(filter);
  });

  const handleFilter = (mode: 'ALL' | 'PAID' | 'FREE') => {
    setFilter(mode);
    loadStudios(mode);
  };

  return (
    <View>
      <View className='studios-header'>
        <View className='studios-title'>WavCalandar 录音间</View>
        <View className='studios-sub'>实时查看可用时段 · 在线登记节目主播与录制预约</View>
      </View>

      <View className='filter-row'>
        {[
          { key: 'ALL', label: '全部录音间' },
          { key: 'PAID', label: '按时收费' },
          { key: 'FREE', label: '免费开放' },
        ].map((item) => (
          <View
            key={item.key}
            className={`filter-pill ${filter === item.key ? 'filter-pill-active' : ''}`}
            onClick={() => handleFilter(item.key as any)}
          >
            {item.label}
          </View>
        ))}
      </View>

      <View className='page-container' style={{ paddingTop: '8px' }}>
        {loading && studios.length === 0 ? (
          <View className='card muted' style={{ textAlign: 'center' }}>
            正在加载录音间...
          </View>
        ) : studios.length === 0 ? (
          <View className='card muted' style={{ textAlign: 'center' }}>
            暂无符合条件的在架录音间
          </View>
        ) : (
          studios.map((s) => (
            <View
              key={s.id}
              className='card'
              onClick={() => Taro.navigateTo({ url: `/pages/studio-detail/index?id=${s.id}` })}
            >
              {s.coverUrl ? (
                <Image src={s.coverUrl} mode='aspectFill' className='studio-cover' />
              ) : null}

              <View style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ fontSize: '34px', fontWeight: 700 }}>{s.name}</Text>
                <Text className='badge badge-slate'>最多 {s.maxCapacity} 人</Text>
              </View>

              <View className='muted' style={{ marginTop: '8px' }}>
                {s.address || '专业声学录音空间'} · 最短 {s.minDurationMinutes / 60} 小时起订
              </View>

              <View className='tag-row'>
                {s.pricingMode === PricingMode.FREE ? (
                  <Text className='badge badge-green'>租金免费</Text>
                ) : (
                  <Text className='badge badge-indigo'>
                    平日 {formatMoneyCents(s.minWorkdayHourlyCents)}/h 起 · 假日{' '}
                    {formatMoneyCents(s.minHolidayHourlyCents)}/h 起
                  </Text>
                )}

                {s.depositMode === DepositMode.FREE ? (
                  <Text className='badge badge-slate'>免押金</Text>
                ) : s.depositMode === DepositMode.FIXED ? (
                  <Text className='badge badge-amber'>
                    押金 {formatMoneyCents(s.depositAmountCents)}
                  </Text>
                ) : (
                  <Text className='badge badge-amber'>押金 {s.depositPercent}%</Text>
                )}
              </View>

              <View style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '16px' }}>
                {(s.equipmentTags || []).slice(0, 4).map((tag: string, idx: number) => (
                  <Text key={idx} className='badge badge-slate'>
                    {tag}
                  </Text>
                ))}
              </View>

              <View className='price-bar'>
                <View>
                  {s.pricingMode === PricingMode.FREE ? (
                    <Text className='price-text' style={{ fontSize: '34px', color: '#059669' }}>
                      免费预约
                    </Text>
                  ) : (
                    <Text className='price-text' style={{ fontSize: '34px' }}>
                      {formatMoneyCents(s.minWorkdayHourlyCents)}
                      <Text className='muted'> /小时起</Text>
                    </Text>
                  )}
                </View>
                <Text className='badge badge-indigo' style={{ padding: '10px 24px', fontSize: '26px' }}>
                  查看时段
                </Text>
              </View>
            </View>
          ))
        )}
      </View>
    </View>
  );
}
