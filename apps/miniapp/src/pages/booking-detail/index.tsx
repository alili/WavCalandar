import { Button, Text, View } from '@tarojs/components';
import Taro, { useRouter } from '@tarojs/taro';
import {
  BOOKING_STATUS_META,
  BookingStatus,
  DEPOSIT_STATUS_META,
  DepositStatus,
  formatMoneyCents,
  minutesToHHmm,
} from '@wavcalandar/shared';
import { useEffect, useState } from 'react';
import { request } from '../../services/api';

export default function BookingDetailPage() {
  const router = useRouter();
  const bookingId = router.params.id || '';
  const [booking, setBooking] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const loadDetail = async () => {
    if (!bookingId) return;
    setLoading(true);
    try {
      const res = await request<{ booking: any }>(`/api/miniapp/bookings/${bookingId}`);
      setBooking(res.booking);
    } catch (err) {
      Taro.showToast({ title: err instanceof Error ? err.message : '加载失败', icon: 'none' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDetail();
  }, [bookingId]);

  const handlePayNow = async () => {
    try {
      const payRes = await request<{ payment: any }>(`/api/miniapp/bookings/${bookingId}/pay`, {
        method: 'POST',
      });
      await request(`/api/miniapp/bookings/payments/${payRes.payment.paymentNo}/mock-pay`, {
        method: 'POST',
      });
      Taro.showToast({ title: '支付成功，等待审核', icon: 'success' });
      loadDetail();
    } catch (err) {
      Taro.showToast({ title: err instanceof Error ? err.message : '支付失败', icon: 'none' });
    }
  };

  const handleCancel = async () => {
    try {
      const { preview } = await request<{ preview: any }>(
        `/api/miniapp/bookings/${bookingId}/cancel-preview`,
      );
      const modalRes = await Taro.showModal({
        title: '确认取消预约？',
        content: `${preview.matchedRuleText}。预计退还租金 ${formatMoneyCents(
          preview.rentalRefundCents,
        )}，退还押金 ${formatMoneyCents(preview.depositRefundCents)}，合计退还 ${formatMoneyCents(
          preview.totalRefundCents,
        )}。`,
        confirmText: '确认取消',
        confirmColor: '#dc2626',
      });
      if (!modalRes.confirm) return;

      await request(`/api/miniapp/bookings/${bookingId}/cancel`, {
        method: 'POST',
        data: { reason: '用户主动取消' },
      });
      Taro.showToast({ title: '预约已取消', icon: 'success' });
      loadDetail();
    } catch (err) {
      Taro.showToast({ title: err instanceof Error ? err.message : '取消失败', icon: 'none' });
    }
  };

  if (loading || !booking) {
    return (
      <View className='page-container muted' style={{ textAlign: 'center', marginTop: '80px' }}>
        加载预约详情中...
      </View>
    );
  }

  const bMeta = BOOKING_STATUS_META[booking.status as BookingStatus];
  const dMeta = DEPOSIT_STATUS_META[booking.depositStatus as DepositStatus];
  const canCancel =
    booking.status === BookingStatus.PENDING_PAYMENT ||
    booking.status === BookingStatus.PENDING_REVIEW ||
    booking.status === BookingStatus.APPROVED;

  return (
    <View className='page-container'>
      <View className='card'>
        <View style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ fontSize: '36px', fontWeight: 700 }}>{bMeta?.label || booking.status}</Text>
          <Text className='muted'>单号 {booking.bookingNo}</Text>
        </View>
        {booking.reviewNote && (
          <View style={{ marginTop: '12px', fontSize: '26px', color: '#475569' }}>
            审核备注：{booking.reviewNote}
          </View>
        )}
      </View>

      <View className='card'>
        <View className='section-title'>录制信息</View>
        <View style={{ lineHeight: 1.8, fontSize: '28px' }}>
          <View>录音间：{booking.studio?.name}</View>
          <View>
            时间：{booking.bookingDate} {minutesToHHmm(booking.startMinute)}-
            {minutesToHHmm(booking.endMinute)}
          </View>
          <View>节目：{booking.programNameSnapshot}</View>
          <View>
            主播：{(booking.hosts || []).map((h: any) => h.hostNameSnapshot).join('、')}
          </View>
          <View>人数：{booking.participantCount} 人</View>
          {booking.userNote && <View>备注：{booking.userNote}</View>}
        </View>
      </View>

      <View className='card'>
        <View className='section-title'>费用与押金状态</View>
        <View style={{ lineHeight: 1.8, fontSize: '28px' }}>
          <View style={{ display: 'flex', justifyContent: 'space-between' }}>
            <Text className='muted'>租金费用</Text>
            <Text>{formatMoneyCents(booking.rentalFeeCents)}</Text>
          </View>
          <View style={{ display: 'flex', justifyContent: 'space-between' }}>
            <Text className='muted'>设备押金</Text>
            <Text>{formatMoneyCents(booking.depositFeeCents)}</Text>
          </View>
          <View style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
            <Text>合计金额</Text>
            <Text className='price-text'>{formatMoneyCents(booking.totalFeeCents)}</Text>
          </View>
          <View style={{ display: 'flex', justifyContent: 'space-between', marginTop: '12px' }}>
            <Text className='muted'>押金状态</Text>
            <Text className='badge badge-indigo'>{dMeta?.label || booking.depositStatus}</Text>
          </View>
          {booking.depositSettleReason && (
            <View className='muted' style={{ marginTop: '8px' }}>
              押金结算说明：{booking.depositSettleReason}
              {booking.depositDeductedCents > 0
                ? `（已扣 ${formatMoneyCents(booking.depositDeductedCents)}，退还 ${formatMoneyCents(
                    booking.depositRefundedCents,
                  )}）`
                : ''}
            </View>
          )}
        </View>
      </View>

      {booking.refunds?.length > 0 && (
        <View className='card'>
          <View className='section-title'>退款明细</View>
          {booking.refunds.map((rf: any) => (
            <View
              key={rf.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                padding: '10px 0',
                borderBottom: '2px solid #f1f5f9',
                fontSize: '26px',
              }}
            >
              <View>
                <View>{rf.refundNo}</View>
                <View className='muted'>{rf.reason}</View>
              </View>
              <Text style={{ color: '#059669', fontWeight: 700 }}>
                +{formatMoneyCents(rf.totalRefundCents)}
              </Text>
            </View>
          ))}
        </View>
      )}

      <View style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {booking.status === BookingStatus.PENDING_PAYMENT && (
          <Button className='btn-primary' onClick={handlePayNow}>
            模拟微信支付 ({formatMoneyCents(booking.totalFeeCents)})
          </Button>
        )}
        {canCancel && (
          <Button className='btn-danger-outline' onClick={handleCancel}>
            取消预约
          </Button>
        )}
      </View>
    </View>
  );
}
