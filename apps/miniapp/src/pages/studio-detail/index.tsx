import { Button, ScrollView, Text, View } from '@tarojs/components';
import Taro, { useRouter } from '@tarojs/taro';
import {
  DAY_TYPE_META,
  DayType,
  DepositMode,
  PricingMode,
  SlotState,
  formatMoneyCents,
  formatRefundPolicySummary,
  getWeekday,
  minutesToHHmm,
} from '@wavcalandar/shared';
import { useEffect, useMemo, useState } from 'react';
import { request } from '../../services/api';
import './index.scss';

const WEEKDAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export default function StudioDetailPage() {
  const router = useRouter();
  const studioId = router.params.id || '';

  const [studio, setStudio] = useState<any>(null);
  const [upcomingDays, setUpcomingDays] = useState<any[]>([]);
  const [selectedDate, setSelectedDate] = useState('');
  const [availability, setAvailability] = useState<any>(null);

  const [rangeStart, setRangeStart] = useState<number | null>(null);
  const [rangeEnd, setRangeEnd] = useState<number | null>(null);
  const [quote, setQuote] = useState<any>(null);
  const [quoteErr, setQuoteErr] = useState('');

  useEffect(() => {
    if (!studioId) return;
    request<{ studio: any; upcomingDays: any[] }>(`/api/miniapp/studios/${studioId}`)
      .then((res) => {
        setStudio(res.studio);
        setUpcomingDays(res.upcomingDays || []);
        const firstOpen =
          (res.upcomingDays || []).find((d: any) => d.dayType !== DayType.CLOSED) ||
          res.upcomingDays?.[0];
        if (firstOpen) {
          setSelectedDate(firstOpen.date);
        }
      })
      .catch((err) => {
        Taro.showToast({ title: err.message || '加载失败', icon: 'none' });
      });
  }, [studioId]);

  useEffect(() => {
    if (!studioId || !selectedDate) return;
    setRangeStart(null);
    setRangeEnd(null);
    setQuote(null);
    setQuoteErr('');
    request<any>(`/api/miniapp/studios/${studioId}/availability?date=${selectedDate}`)
      .then((res) => setAvailability(res))
      .catch((err) => {
        Taro.showToast({ title: err.message || '获取时段失败', icon: 'none' });
      });
  }, [studioId, selectedDate]);

  useEffect(() => {
    if (!studioId || !selectedDate || rangeStart === null || rangeEnd === null) {
      setQuote(null);
      setQuoteErr('');
      return;
    }
    const duration = rangeEnd - rangeStart;
    if (studio && duration < studio.minDurationMinutes) {
      setQuote(null);
      setQuoteErr(`单次预约最短需 ${studio.minDurationMinutes / 60} 小时，请继续选择结束时间`);
      return;
    }
    if (studio && duration > studio.maxDurationMinutes) {
      setQuote(null);
      setQuoteErr(`单次预约最长不超过 ${studio.maxDurationMinutes / 60} 小时`);
      return;
    }
    request<{ quote: any }>(`/api/miniapp/studios/${studioId}/quote`, {
      method: 'POST',
      data: {
        bookingDate: selectedDate,
        startMinute: rangeStart,
        endMinute: rangeEnd,
        participantCount: 1,
      },
    })
      .then((res) => {
        setQuote(res.quote);
        setQuoteErr('');
      })
      .catch((err) => {
        setQuote(null);
        setQuoteErr(err.message || '所选时段不符合规则');
      });
  }, [studioId, selectedDate, rangeStart, rangeEnd]);

  const slots: any[] = availability?.slots || [];

  const handleSlotTap = (slot: any) => {
    if (slot.state !== SlotState.AVAILABLE) {
      Taro.showToast({ title: '该时段暂不可选', icon: 'none' });
      return;
    }

    // 首次点击或重置起点
    if (rangeStart === null || (rangeStart !== null && rangeEnd !== null && rangeEnd - rangeStart > slot.endMinute - slot.startMinute)) {
      setRangeStart(slot.startMinute);
      setRangeEnd(slot.endMinute);
      return;
    }

    // 如果再次点击同一个单格，取消选择
    if (slot.startMinute === rangeStart && slot.endMinute === rangeEnd) {
      setRangeStart(null);
      setRangeEnd(null);
      return;
    }

    // 点在起点之前，重置为新起点
    if (slot.startMinute < rangeStart) {
      setRangeStart(slot.startMinute);
      setRangeEnd(slot.endMinute);
      return;
    }

    // 校验连续区间内无不可用片
    const granularity = availability?.slotGranularityMinutes || 30;
    for (let m = rangeStart; m <= slot.startMinute; m += granularity) {
      const target = slots.find((s) => s.startMinute === m);
      if (!target || target.state !== SlotState.AVAILABLE) {
        Taro.showToast({ title: '所选区间包含不可用时段，已重设起点', icon: 'none' });
        setRangeStart(slot.startMinute);
        setRangeEnd(slot.endMinute);
        return;
      }
    }
    setRangeEnd(slot.endMinute);
  };

  const workdaySummary = useMemo(() => {
    if (!studio) return '';
    if (studio.pricingMode === PricingMode.FREE) return '免费开放';
    const list = (studio.timeRules || []).filter((r: any) => r.dayType === DayType.WORKDAY);
    return list
      .map(
        (r: any) =>
          `${minutesToHHmm(r.startMinute)}-${minutesToHHmm(r.endMinute)} ${formatMoneyCents(
            r.hourlyPriceCents,
          )}/h`,
      )
      .join('；');
  }, [studio]);

  const holidaySummary = useMemo(() => {
    if (!studio) return '';
    if (studio.pricingMode === PricingMode.FREE) return '免费开放';
    const list = (studio.timeRules || []).filter(
      (r: any) => r.dayType === DayType.WEEKEND_HOLIDAY,
    );
    return list
      .map(
        (r: any) =>
          `${minutesToHHmm(r.startMinute)}-${minutesToHHmm(r.endMinute)} ${formatMoneyCents(
            r.hourlyPriceCents,
          )}/h`,
      )
      .join('；');
  }, [studio]);

  if (!studio) {
    return (
      <View className='page-container muted' style={{ textAlign: 'center', marginTop: '80px' }}>
        加载录音间信息中...
      </View>
    );
  }

  return (
    <View className='page-container'>
      <View className='card'>
        <View style={{ fontSize: '36px', fontWeight: 700, marginBottom: '8px' }}>
          {studio.name}
        </View>
        <View className='muted' style={{ marginBottom: '14px' }}>
          {studio.address} · 最多 {studio.maxCapacity} 人 · 最短 {studio.minDurationMinutes / 60}h /
          最长 {studio.maxDurationMinutes / 60}h
        </View>
        <View style={{ fontSize: '26px', color: '#334155', lineHeight: 1.5 }}>
          {studio.description}
        </View>

        <View
          style={{
            marginTop: '18px',
            padding: '16px',
            borderRadius: '14px',
            background: '#f8fafc',
            fontSize: '24px',
            lineHeight: 1.6,
          }}
        >
          <View>
            <Text style={{ fontWeight: 600 }}>工作日价格：</Text>
            <Text>{workdaySummary || '未开放'}</Text>
          </View>
          <View>
            <Text style={{ fontWeight: 600 }}>周末/假日价格：</Text>
            <Text>{holidaySummary || '未开放'}</Text>
          </View>
          <View>
            <Text style={{ fontWeight: 600 }}>押金规则：</Text>
            <Text>
              {studio.depositMode === DepositMode.FREE
                ? '免押金'
                : studio.depositMode === DepositMode.FIXED
                ? `固定押金 ${formatMoneyCents(studio.depositAmountCents)}（录制完好后手动退还）`
                : `租金 ${studio.depositPercent}% 作为押金`}
            </Text>
          </View>
        </View>
      </View>

      <View className='section-title'>1. 选择录制日期</View>
      <ScrollView scrollX className='date-scroll'>
        {upcomingDays.map((d) => {
          const isActive = d.date === selectedDate;
          const meta = DAY_TYPE_META[d.dayType as DayType];
          const weekday = WEEKDAY_NAMES[getWeekday(d.date)];
          return (
            <View
              key={d.date}
              className={`date-chip ${isActive ? 'date-chip-active' : ''}`}
              onClick={() => setSelectedDate(d.date)}
            >
              <Text style={{ fontSize: '22px', color: '#64748b' }}>{weekday}</Text>
              <Text style={{ fontSize: '28px', fontWeight: 700, margin: '4px 0' }}>
                {d.date.slice(5)}
              </Text>
              <Text
                className={`badge ${
                  d.dayType === DayType.CLOSED
                    ? 'badge-red'
                    : d.dayType === DayType.WEEKEND_HOLIDAY
                    ? 'badge-amber'
                    : 'badge-indigo'
                }`}
              >
                {d.label || meta?.shortLabel}
              </Text>
            </View>
          );
        })}
      </ScrollView>

      <View className='card'>
        <View style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <Text className='section-title' style={{ marginBottom: 0 }}>
            2. 选择连续录制时段
          </Text>
          <Text className='muted'>点起点与终点连选</Text>
        </View>

        {availability?.dayType === DayType.CLOSED ? (
          <View className='muted' style={{ textAlign: 'center', padding: '40px 0' }}>
            当日闭馆停业，请选择其他日期
          </View>
        ) : slots.length === 0 ? (
          <View className='muted' style={{ textAlign: 'center', padding: '40px 0' }}>
            当日暂无可用时段
          </View>
        ) : (
          <View className='slot-grid'>
            {slots.map((s) => {
              const isSelected =
                rangeStart !== null &&
                rangeEnd !== null &&
                s.startMinute >= rangeStart &&
                s.endMinute <= rangeEnd;
              const isAvailable = s.state === SlotState.AVAILABLE;

              return (
                <View
                  key={s.startMinute}
                  className={`slot-cell ${
                    isSelected
                      ? 'slot-cell-selected'
                      : !isAvailable
                      ? 'slot-cell-disabled'
                      : ''
                  }`}
                  onClick={() => handleSlotTap(s)}
                >
                  <View style={{ fontSize: '24px', fontWeight: 600 }}>{s.label}</View>
                  <View style={{ fontSize: '20px', marginTop: '4px', opacity: 0.85 }}>
                    {!isAvailable
                      ? s.state === SlotState.BOOKED
                        ? '已约'
                        : s.state === SlotState.BLACKOUT
                        ? '维护'
                        : '不可选'
                      : studio.pricingMode === PricingMode.FREE
                      ? '免费'
                      : `${formatMoneyCents(s.hourlyPriceCents)}/h`}
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </View>

      {studio.refundPolicy && (
        <View className='card'>
          <View className='section-title'>退费规则（{studio.refundPolicy.name}）</View>
          {formatRefundPolicySummary(studio.refundPolicy).map((line, i) => (
            <View key={i} className='muted' style={{ marginBottom: '6px' }}>
              · {line}
            </View>
          ))}
        </View>
      )}

      <View className='bottom-bar'>
        <View style={{ flex: 1, paddingRight: '16px' }}>
          {quote ? (
            <View>
              <View style={{ fontSize: '24px', color: '#475569' }}>
                {minutesToHHmm(quote.startMinute)}-{minutesToHHmm(quote.endMinute)}（
                {quote.durationMinutes / 60}h）
              </View>
              <View className='price-text' style={{ fontSize: '32px' }}>
                合计 {formatMoneyCents(quote.totalFeeCents)}
                <Text className='muted' style={{ fontWeight: 400, marginLeft: '8px' }}>
                  (含押金 {formatMoneyCents(quote.depositFeeCents)})
                </Text>
              </View>
            </View>
          ) : (
            <View className='muted' style={{ color: quoteErr ? '#dc2626' : '#64748b' }}>
              {quoteErr || `请先选择连续时段（至少 ${studio.minDurationMinutes / 60} 小时）`}
            </View>
          )}
        </View>

        <Button
          className='btn-primary'
          disabled={!quote}
          style={{ width: '240px', opacity: quote ? 1 : 0.5 }}
          onClick={() => {
            if (!quote) return;
            Taro.navigateTo({
              url: `/pages/booking-create/index?studioId=${studio.id}&date=${selectedDate}&start=${quote.startMinute}&end=${quote.endMinute}`,
            });
          }}
        >
          登记预约
        </Button>
      </View>
    </View>
  );
}
