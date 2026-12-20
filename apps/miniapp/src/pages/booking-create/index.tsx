import { Button, Input, Text, Textarea, View } from '@tarojs/components';
import Taro, { useRouter } from '@tarojs/taro';
import { DAY_TYPE_META, DayType, formatMoneyCents, minutesToHHmm } from '@wavcalandar/shared';
import { useEffect, useState } from 'react';
import { ensureLogin, request } from '../../services/api';
import './index.scss';

export default function BookingCreatePage() {
  const router = useRouter();
  const studioId = router.params.studioId || '';
  const bookingDate = router.params.date || '';
  const startMinute = Number(router.params.start || 0);
  const endMinute = Number(router.params.end || 0);

  const [studio, setStudio] = useState<any>(null);
  const [quote, setQuote] = useState<any>(null);
  const [programs, setPrograms] = useState<any[]>([]);
  const [hosts, setHosts] = useState<any[]>([]);

  const [selectedProgramId, setSelectedProgramId] = useState('');
  const [selectedHostIds, setSelectedHostIds] = useState<string[]>([]);
  const [participantCount, setParticipantCount] = useState(1);
  const [userNote, setUserNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // 快捷新增节目/主播弹窗
  const [quickModal, setQuickModal] = useState<'PROGRAM' | 'HOST' | null>(null);
  const [quickName, setQuickName] = useState('');
  const [quickExtra, setQuickExtra] = useState('');

  // 模拟支付弹窗
  const [paySheet, setPaySheet] = useState<{ bookingId: string; paymentNo: string; amountCents: number } | null>(null);

  const loadBaseData = async () => {
    await ensureLogin();
    const [studioRes, quoteRes, progRes, hostRes] = await Promise.all([
      request<{ studio: any }>(`/api/miniapp/studios/${studioId}`),
      request<{ quote: any }>(`/api/miniapp/studios/${studioId}/quote`, {
        method: 'POST',
        data: { bookingDate, startMinute, endMinute, participantCount: 1 },
      }),
      request<{ items: any[] }>('/api/miniapp/programs'),
      request<{ items: any[] }>('/api/miniapp/hosts'),
    ]);
    setStudio(studioRes.studio);
    setQuote(quoteRes.quote);
    setPrograms(progRes.items || []);
    setHosts(hostRes.items || []);
    if (progRes.items?.length && !selectedProgramId) {
      setSelectedProgramId(progRes.items[0].id);
    }
    if (hostRes.items?.length && selectedHostIds.length === 0) {
      setSelectedHostIds([hostRes.items[0].id]);
    }
  };

  useEffect(() => {
    if (!studioId || !bookingDate) return;
    loadBaseData().catch((err) => {
      Taro.showToast({ title: err.message || '加载失败', icon: 'none' });
    });
  }, [studioId, bookingDate]);

  const toggleHost = (id: string) => {
    setSelectedHostIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleQuickCreate = async () => {
    if (!quickName.trim()) {
      Taro.showToast({ title: '请填写名称', icon: 'none' });
      return;
    }
    try {
      if (quickModal === 'PROGRAM') {
        const res = await request<{ program: any }>('/api/miniapp/programs', {
          method: 'POST',
          data: { name: quickName.trim(), description: quickExtra.trim() },
        });
        setPrograms((prev) => [res.program, ...prev]);
        setSelectedProgramId(res.program.id);
      } else if (quickModal === 'HOST') {
        const res = await request<{ host: any }>('/api/miniapp/hosts', {
          method: 'POST',
          data: { name: quickName.trim(), contact: quickExtra.trim() },
        });
        setHosts((prev) => [res.host, ...prev]);
        setSelectedHostIds((prev) => [...prev, res.host.id]);
      }
      setQuickModal(null);
      setQuickName('');
      setQuickExtra('');
    } catch (err) {
      Taro.showToast({ title: err instanceof Error ? err.message : '创建失败', icon: 'none' });
    }
  };

  const handleSubmit = async () => {
    if (!selectedProgramId) {
      Taro.showToast({ title: '请选择或新建节目', icon: 'none' });
      return;
    }
    if (selectedHostIds.length === 0) {
      Taro.showToast({ title: '请至少选择 1 位主播', icon: 'none' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await request<{ booking: any; payment: any }>('/api/miniapp/bookings', {
        method: 'POST',
        data: {
          studioId,
          programId: selectedProgramId,
          hostIds: selectedHostIds,
          participantCount,
          bookingDate,
          startMinute,
          endMinute,
          userNote,
        },
      });

      if (!res.payment || res.booking.totalFeeCents === 0) {
        Taro.showToast({ title: '预约已提交，等待审核', icon: 'success' });
        setTimeout(() => {
          Taro.redirectTo({ url: `/pages/booking-detail/index?id=${res.booking.id}` });
        }, 600);
      } else {
        setPaySheet({
          bookingId: res.booking.id,
          paymentNo: res.payment.paymentNo,
          amountCents: res.payment.amountCents,
        });
      }
    } catch (err) {
      Taro.showToast({ title: err instanceof Error ? err.message : '提交失败', icon: 'none' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleMockPay = async () => {
    if (!paySheet) return;
    try {
      await request(`/api/miniapp/bookings/payments/${paySheet.paymentNo}/mock-pay`, {
        method: 'POST',
      });
      Taro.showToast({ title: '支付成功，等待审核', icon: 'success' });
      const targetId = paySheet.bookingId;
      setPaySheet(null);
      setTimeout(() => {
        Taro.redirectTo({ url: `/pages/booking-detail/index?id=${targetId}` });
      }, 600);
    } catch (err) {
      Taro.showToast({ title: err instanceof Error ? err.message : '支付失败', icon: 'none' });
    }
  };

  return (
    <View className='page-container'>
      <View className='card'>
        <View style={{ fontSize: '32px', fontWeight: 700 }}>{studio?.name || '录音间'}</View>
        <View className='muted' style={{ marginTop: '8px' }}>
          {bookingDate} {minutesToHHmm(startMinute)}-{minutesToHHmm(endMinute)}
          {quote?.dayType ? `（${DAY_TYPE_META[quote.dayType as DayType]?.label}）` : ''}
        </View>
      </View>

      <View className='card'>
        <View style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <Text className='section-title' style={{ marginBottom: 0 }}>
            1. 登记录制节目
          </Text>
          <Text
            className='badge badge-indigo'
            onClick={() => {
              setQuickName('');
              setQuickExtra('');
              setQuickModal('PROGRAM');
            }}
          >
            + 新建节目
          </Text>
        </View>

        {programs.length === 0 ? (
          <View className='muted'>暂无节目档案，请先点击右上角「+ 新建节目」</View>
        ) : (
          <View className='chip-list'>
            {programs.map((p) => (
              <View
                key={p.id}
                className={`select-chip ${selectedProgramId === p.id ? 'select-chip-active' : ''}`}
                onClick={() => setSelectedProgramId(p.id)}
              >
                {p.name}
              </View>
            ))}
          </View>
        )}
      </View>

      <View className='card'>
        <View style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <Text className='section-title' style={{ marginBottom: 0 }}>
            2. 选择参与主播（可多选）
          </Text>
          <Text
            className='badge badge-indigo'
            onClick={() => {
              setQuickName('');
              setQuickExtra('');
              setQuickModal('HOST');
            }}
          >
            + 新建主播
          </Text>
        </View>

        {hosts.length === 0 ? (
          <View className='muted'>暂无主播档案，请先点击右上角「+ 新建主播」</View>
        ) : (
          <View className='chip-list'>
            {hosts.map((h) => (
              <View
                key={h.id}
                className={`select-chip ${selectedHostIds.includes(h.id) ? 'select-chip-active' : ''}`}
                onClick={() => toggleHost(h.id)}
              >
                {h.name}
              </View>
            ))}
          </View>
        )}
      </View>

      <View className='card'>
        <View style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <View>
            <View className='section-title' style={{ marginBottom: '4px' }}>
              3. 录制人数
            </View>
            <View className='muted'>上限 {studio?.maxCapacity || 1} 人</View>
          </View>
          <View className='stepper'>
            <View
              className='stepper-btn'
              onClick={() => setParticipantCount((c) => Math.max(1, c - 1))}
            >
              -
            </View>
            <View className='stepper-val'>{participantCount}</View>
            <View
              className='stepper-btn'
              onClick={() =>
                setParticipantCount((c) => Math.min(studio?.maxCapacity || 10, c + 1))
              }
            >
              +
            </View>
          </View>
        </View>

        <View style={{ marginTop: '24px' }}>
          <View className='section-title'>4. 录制备注（选填）</View>
          <Textarea
            className='input-box'
            style={{ minHeight: '120px' }}
            placeholder='例如：需提前 10 分钟调试设备 / 需要嘉宾无线麦'
            value={userNote}
            onInput={(e) => setUserNote(e.detail.value)}
          />
        </View>
      </View>

      {quote && (
        <View className='card'>
          <View className='section-title'>费用明细</View>
          {(quote.priceBreakdown || []).map((item: any, idx: number) => (
            <View
              key={idx}
              style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '26px' }}
            >
              <Text className='muted'>
                {item.label}（{formatMoneyCents(item.hourlyPriceCents)}/h）
              </Text>
              <Text>{formatMoneyCents(item.amountCents)}</Text>
            </View>
          ))}
          <View style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '26px' }}>
            <Text className='muted'>设备押金（录制完好后手动退还）</Text>
            <Text>{formatMoneyCents(quote.depositFeeCents)}</Text>
          </View>
          <View
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              paddingTop: '14px',
              borderTop: '2px solid #f1f5f9',
              fontSize: '32px',
              fontWeight: 700,
            }}
          >
            <Text>合计应付</Text>
            <Text className='price-text'>{formatMoneyCents(quote.totalFeeCents)}</Text>
          </View>
        </View>
      )}

      <Button className='btn-primary' loading={submitting} onClick={handleSubmit}>
        {quote?.totalFeeCents === 0 ? '提交预约（免支付直通审核）' : '确认预约并支付'}
      </Button>

      {quickModal && (
        <View className='modal-mask'>
          <View className='modal-card'>
            <View className='section-title'>
              {quickModal === 'PROGRAM' ? '新建节目档案' : '新建主播档案'}
            </View>
            <Input
              className='input-box'
              style={{ marginBottom: '16px' }}
              placeholder={quickModal === 'PROGRAM' ? '请输入节目名称' : '请输入主播姓名/昵称'}
              value={quickName}
              onInput={(e) => setQuickName(e.detail.value)}
            />
            <Input
              className='input-box'
              style={{ marginBottom: '24px' }}
              placeholder={quickModal === 'PROGRAM' ? '节目简介（选填）' : '联系方式（选填）'}
              value={quickExtra}
              onInput={(e) => setQuickExtra(e.detail.value)}
            />
            <View style={{ display: 'flex', gap: '16px' }}>
              <Button className='btn-outline' style={{ flex: 1 }} onClick={() => setQuickModal(null)}>
                取消
              </Button>
              <Button className='btn-primary' style={{ flex: 1 }} onClick={handleQuickCreate}>
                保存
              </Button>
            </View>
          </View>
        </View>
      )}

      {paySheet && (
        <View className='modal-mask'>
          <View className='modal-card'>
            <View className='section-title'>确认支付预约费用</View>
            <View className='muted' style={{ marginBottom: '12px' }}>
              支付单号：{paySheet.paymentNo}
            </View>
            <View className='price-text' style={{ fontSize: '44px', marginBottom: '24px' }}>
              {formatMoneyCents(paySheet.amountCents)}
            </View>
            <View style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <Button className='btn-primary' onClick={handleMockPay}>
                模拟微信支付成功
              </Button>
              <Button
                className='btn-outline'
                onClick={() => {
                  const id = paySheet.bookingId;
                  setPaySheet(null);
                  Taro.redirectTo({ url: `/pages/booking-detail/index?id=${id}` });
                }}
              >
                稍后在预约详情支付
              </Button>
            </View>
          </View>
        </View>
      )}
    </View>
  );
}
