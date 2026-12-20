import { randomUUID } from 'node:crypto';
import type {
  CreateOrderInput,
  CreateOrderResult,
  PaymentProvider,
  RefundInput,
  RefundResult,
  WebhookEvent,
} from './provider.js';

export class MockPaymentProvider implements PaymentProvider {
  readonly name = 'MOCK' as const;

  async createJsapiOrder(input: CreateOrderInput): Promise<CreateOrderResult> {
    return {
      provider: 'MOCK',
      prepayPayload: {
        mode: 'MOCK',
        paymentNo: input.paymentNo,
        bookingNo: input.bookingNo,
        amountCents: String(input.amountCents),
        description: input.description,
        timeStamp: String(Math.floor(Date.now() / 1000)),
        nonceStr: randomUUID().replace(/-/g, ''),
        package: `prepay_id=mock_${input.paymentNo}`,
        signType: 'RSA',
        paySign: 'mock_signature',
      },
    };
  }

  async refund(input: RefundInput): Promise<RefundResult> {
    return {
      status: 'SUCCESS',
      providerRefundId: `mock_rf_${input.refundNo}`,
    };
  }

  async verifyWebhook(_headers: Record<string, string>, rawBody: string): Promise<WebhookEvent> {
    const parsed = JSON.parse(rawBody) as {
      paymentNo: string;
      amountCents: number;
      success?: boolean;
    };
    return {
      type: parsed.success === false ? 'PAYMENT_FAILED' : 'PAYMENT_SUCCEEDED',
      paymentNo: parsed.paymentNo,
      providerTxId: `mock_tx_${parsed.paymentNo}`,
      amountCents: parsed.amountCents,
    };
  }
}
