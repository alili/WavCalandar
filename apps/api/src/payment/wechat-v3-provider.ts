import { AppError } from '../lib/errors.js';
import type {
  CreateOrderInput,
  CreateOrderResult,
  PaymentProvider,
  RefundInput,
  RefundResult,
  WebhookEvent,
} from './provider.js';

export interface WechatPayV3Config {
  appId: string;
  mchId: string;
  serialNo: string;
  privateKeyPem: string;
  apiV3Key: string;
  notifyUrl: string;
}

/**
 * 微信支付 v3 适配器骨架：填齐商户环境变量后即可接入正式 JSAPI 下单与原路退款。
 */
export class WechatPayV3Provider implements PaymentProvider {
  readonly name = 'WECHAT_V3' as const;

  constructor(private readonly config: WechatPayV3Config) {}

  private ensureConfigured(): void {
    if (
      !this.config.appId ||
      !this.config.mchId ||
      !this.config.privateKeyPem ||
      !this.config.apiV3Key
    ) {
      throw new AppError(
        '微信支付 v3 商户参数未配置完整，请检查 WECHAT_MCH_ID / WECHAT_PRIVATE_KEY / WECHAT_API_V3_KEY',
        500,
        'WECHAT_PAY_NOT_CONFIGURED',
      );
    }
  }

  async createJsapiOrder(_input: CreateOrderInput): Promise<CreateOrderResult> {
    this.ensureConfigured();
    // TODO: 使用商户私钥对请求体进行 SHA256-RSA 签名，调用 POST https://api.mch.weixin.qq.com/v3/pay/transactions/jsapi
    throw new AppError('微信支付 v3 正式网关需在部署时启用真实商户证书', 501, 'NOT_IMPLEMENTED');
  }

  async refund(_input: RefundInput): Promise<RefundResult> {
    this.ensureConfigured();
    // TODO: 调用 POST https://api.mch.weixin.qq.com/v3/refund/domestic/refunds
    throw new AppError('微信支付 v3 正式退款需在部署时启用真实商户证书', 501, 'NOT_IMPLEMENTED');
  }

  async verifyWebhook(_headers: Record<string, string>, _rawBody: string): Promise<WebhookEvent> {
    this.ensureConfigured();
    // TODO: 校验 Wechatpay-Signature 并使用 apiV3Key 解密 AEAD_AES_256_GCM 通知体
    throw new AppError('微信支付 v3 回调验签需在部署时启用真实商户证书', 501, 'NOT_IMPLEMENTED');
  }
}
