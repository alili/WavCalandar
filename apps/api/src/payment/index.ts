import { MockPaymentProvider } from './mock-provider.js';
import type { PaymentProvider } from './provider.js';
import { WechatPayV3Provider } from './wechat-v3-provider.js';

export function getPaymentProvider(): PaymentProvider {
  const mode = (process.env.PAYMENT_PROVIDER || 'MOCK').toUpperCase();
  if (mode === 'WECHAT_V3') {
    return new WechatPayV3Provider({
      appId: process.env.WECHAT_APP_ID || '',
      mchId: process.env.WECHAT_MCH_ID || '',
      serialNo: process.env.WECHAT_CERT_SERIAL_NO || '',
      privateKeyPem: process.env.WECHAT_PRIVATE_KEY || '',
      apiV3Key: process.env.WECHAT_API_V3_KEY || '',
      notifyUrl: process.env.WECHAT_NOTIFY_URL || '',
    });
  }
  return new MockPaymentProvider();
}
