import { Text, View } from '@tarojs/components';
import Taro, { useDidShow } from '@tarojs/taro';
import {
  BOOKING_STATUS_META,
  BookingStatus,
  DEPOSIT_STATUS_META,
  DepositStatus,
  formatMoneyCents,
  minutesToHHmm,
} from '@wavcalandar/shared';
import { useState } from 'react';
import { ensureLogin, request } from '../../services/api';
import './index.scss';

const STATUS_TABS = [
  { key: '', label: '全部' },
  { key: BookingStatus.PENDING_PAYMENT, label: '待支付' },
  { key: BookingStatus.PENDING_REVIEW, label: '待审核' },
  { key: BookingStatus.APPROVED, label: '已通过' },
  { key: BookingStatus.COMPLETED, label: '已完成' },
  { key: BookingStatus.CANCELLED, label: '已取消' },
];

export default function BookingsPage() {
  const [statusFilter, setStatusFilter] = useState('');
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const loadBookings = async (status = statusFilter) => {
    setLoading(true);
    try {
      await ensureLogin();
      const query = status ? `?status=${status}` : '';
      const res = await request<{ items: any[] }>(`/api/miniapp/bookings${query}`);
      setItems(res.items || []);
    } catch (err) {
      Taro.showToast({ title: err instanceof Error ? err.message : '加载失败', icon: 'none' });
    } finally {
      setLoading(false);
    }
  };

  useDidShow(() => {
    loadBookings(statusFilter);
  });

  return (
    <View>
      <View className='tab-row'>
        {STATUS_TABS.map((t) => (
          <View
            key={t.key}
            className={`tab-item ${statusFilter === t.key ? 'tab-item-active' : ''}`}
            onClick={() => {
              setStatusFilter(t.key);
              loadBookings(t.key);
            }}
          >
            {t.label}
          </View>
        ))}
      </View>

      <View className='page-container' style={{ paddingTop: '12px' }}>
        {loading && items.length === 0 ? (
          <View className='card muted' style={{ textAlign: 'center' }}>
            加载预约记录中...
          </View>
        ) : items.length === 0 ? (
          <View className='card muted' style={{ textAlign: 'center' }}>
            暂无预约记录
          </View>
        ) : (
          items.map((b) => {
            const bMeta = BOOKING_STATUS_META[b.status as BookingStatus];
            const dMeta = DEPOSIT_STATUS_META[b.depositStatus as DepositStatus];
            return (
              <View
                key={b.id}
                className='card'
                onClick={() => Taro.navigateTo({ url: `/pages/booking-detail/index?id=${b.id}` })}
              >
                <View style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ fontSize: '30px', fontWeight: 700 }}>{b.studio?.name}</Text>
                  <Text
                    className={`badge ${
                      b.status === BookingStatus.APPROVED || b.status === BookingStatus.COMPLETED
                        ? 'badge-green'
                        : b.status === BookingStatus.PENDING_REVIEW ||
                          b.status === BookingStatus.PENDING_PAYMENT
                        ? 'badge-amber'
                        : b.status === BookingStatus.REJECTED
                        ? 'badge-red'
                        : 'badge-slate'
                    }`}
                  >
                    {bMeta?.label || b.status}
                  </Text>
                </View>

                <View className='muted' style={{ marginTop: '10px' }}>
                  {b.bookingDate} {minutesToHHmm(b.startMinute)}-{minutesToHHmm(b.endMinute)}
                </View>
                <View style={{ marginTop: '8px', fontSize: '26px', color: '#334155' }}>
                  节目：{b.programNameSnapshot} · {b.participantCount}人
                </View>

                <View
                  style={{
                    marginTop: '14px',
                    paddingTop: '12px',
                    borderTop: '2px solid #f1f5f9',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <Text className='badge badge-slate'>押金：{dMeta?.label || b.depositStatus}</Text>
                  <Text className='price-text'>{formatMoneyCents(b.totalFeeCents)}</Text>
                </View>
              </View>
            );
          })
        )}
      </View>
    </View>
  );
}
