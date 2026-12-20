import { useMutation, useQueryClient } from '@tanstack/react-query';
import { formatMoneyCents, minutesToHHmm } from '@wavcalandar/shared';
import { App, Input, InputNumber, Modal, Radio, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { apiRequest } from '../api/client';

interface SettleDepositModalProps {
  booking: any | null;
  onClose: () => void;
}

export default function SettleDepositModal({ booking, onClose }: SettleDepositModalProps) {
  const { message } = App.useApp();
  const queryClient = useQueryClient();

  const [mode, setMode] = useState<'FULL' | 'DEDUCT'>('FULL');
  const [deductYuan, setDeductYuan] = useState<number>(0);
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (booking) {
      setMode('FULL');
      setDeductYuan(0);
      setReason('');
    }
  }, [booking]);

  const depositCents = booking?.depositFeeCents || 0;
  const deductCents = mode === 'FULL' ? 0 : Math.round(deductYuan * 100);
  const refundCents = Math.max(0, depositCents - deductCents);

  const settleMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/admin/bookings/${booking.id}/settle-deposit`, {
        method: 'POST',
        body: { deductCents, reason },
      }),
    onSuccess: () => {
      message.success(
        deductCents === 0 ? '已全额退还押金' : `押金结算完成（实退 ${formatMoneyCents(refundCents)}）`,
      );
      queryClient.invalidateQueries({ queryKey: ['admin-bookings'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['admin-refunds'] });
      onClose();
    },
    onError: (err: Error) => message.error(err.message),
  });

  if (!booking) return null;

  return (
    <Modal
      title="手动确认退还押金"
      open={Boolean(booking)}
      onCancel={onClose}
      onOk={() => {
        if (deductCents > depositCents || deductCents < 0) {
          message.warning('扣款金额超出押金总额');
          return;
        }
        if (deductCents > 0 && !reason.trim()) {
          message.warning('扣除押金时请填写扣款说明');
          return;
        }
        settleMutation.mutate();
      }}
      confirmLoading={settleMutation.isPending}
      okText="确认结算押金"
    >
      <div className="space-y-4">
        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-sm space-y-1">
          <div>
            <span className="text-slate-500">预约单号：</span>
            <span className="font-medium tabular-nums">{booking.bookingNo}</span>
          </div>
          <div>
            <span className="text-slate-500">录音间 / 节目：</span>
            <span>
              {booking.studio?.name} · {booking.programNameSnapshot}
            </span>
          </div>
          <div>
            <span className="text-slate-500">录制时段：</span>
            <span className="tabular-nums">
              {booking.bookingDate} {minutesToHHmm(booking.startMinute)}-{minutesToHHmm(booking.endMinute)}
            </span>
          </div>
          <div>
            <span className="text-slate-500">托管押金总额：</span>
            <span className="font-semibold text-indigo-600 tabular-nums">
              {formatMoneyCents(depositCents)}
            </span>
          </div>
        </div>

        <Radio.Group
          value={mode}
          onChange={(e) => {
            setMode(e.target.value);
            if (e.target.value === 'FULL') setDeductYuan(0);
          }}
        >
          <Radio value="FULL">设备完好，全额退还押金</Radio>
          <Radio value="DEDUCT">扣除部分或全部押金</Radio>
        </Radio.Group>

        {mode === 'DEDUCT' && (
          <div className="space-y-3">
            <div>
              <Typography.Text className="block mb-1">扣除金额（元）</Typography.Text>
              <InputNumber
                min={0.01}
                max={depositCents / 100}
                step={10}
                value={deductYuan}
                onChange={(v) => setDeductYuan(Number(v || 0))}
                style={{ width: '100%' }}
                addonAfter="元"
              />
            </div>
            <div>
              <Typography.Text className="block mb-1">扣款原因（必填）</Typography.Text>
              <Input.TextArea
                rows={3}
                placeholder="例如：麦克风防喷罩损坏 / 严重超时占用"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
          </div>
        )}

        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-between">
          <span className="text-emerald-800 font-medium">预计原路退还押金：</span>
          <span className="text-lg font-bold text-emerald-700 tabular-nums">
            {formatMoneyCents(refundCents)}
          </span>
        </div>
      </div>
    </Modal>
  );
}
