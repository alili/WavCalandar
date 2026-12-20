export interface CreateOrderInput {
  paymentNo: string;
  bookingNo: string;
  amountCents: number;
  description: string;
  openId: string;
}

export interface CreateOrderResult {
  provider: 'MOCK' | 'WECHAT_V3';
  prepayPayload: Record<string, string>;
}

export interface RefundInput {
  refundNo: string;
  paymentNo: string;
  providerTxId: string;
  totalAmountCents: number;
  refundAmountCents: number;
  reason: string;
}

export interface RefundResult {
  status: 'SUCCESS' | 'PENDING' | 'FAILED';
  providerRefundId: string;
}

export interface WebhookEvent {
  type: 'PAYMENT_SUCCEEDED' | 'PAYMENT_FAILED';
  paymentNo: string;
  providerTxId: string;
  amountCents: number;
}

export interface PaymentProvider {
  readonly name: 'MOCK' | 'WECHAT_V3';
  createJsapiOrder(input: CreateOrderInput): Promise<CreateOrderResult>;
  refund(input: RefundInput): Promise<RefundResult>;
  verifyWebhook(headers: Record<string, string>, rawBody: string): Promise<WebhookEvent>;
}
