import { Prisma } from '@prisma/client';
import { QuoteValidationError } from '@wavcalandar/shared';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { ZodError } from 'zod';
import { AppError } from './lib/errors.js';
import { getPaymentProvider } from './payment/index.js';
import { adminAuthRoutes } from './routes/admin/auth.js';
import { adminBookingRoutes } from './routes/admin/bookings.js';
import { adminCalendarRoutes } from './routes/admin/calendar.js';
import { adminPolicyRoutes } from './routes/admin/policies.js';
import { adminStudioRoutes } from './routes/admin/studios.js';
import { miniappAuthRoutes } from './routes/miniapp/auth.js';
import { miniappBookingRoutes } from './routes/miniapp/bookings.js';
import { miniappHostRoutes } from './routes/miniapp/hosts.js';
import { miniappProgramRoutes } from './routes/miniapp/programs.js';
import { miniappStudioRoutes } from './routes/miniapp/studios.js';
import { confirmPayment } from './services/booking.service.js';

export function createApp() {
  const app = new Hono();

  app.use(
    '/api/*',
    cors({
      origin: '*',
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization'],
    }),
  );

  app.onError((err, c) => {
    if (err instanceof AppError) {
      return c.json({ error: err.message, code: err.code }, err.statusCode as 400);
    }
    if (err instanceof QuoteValidationError) {
      const status =
        err.code === 'SLOT_BOOKED' || err.code === 'BUFFER_CONFLICT' ? 409 : 400;
      return c.json({ error: err.message, code: err.code }, status);
    }
    if (err instanceof ZodError) {
      const firstIssue = err.issues[0];
      return c.json(
        {
          error: firstIssue?.message || '请求参数校验失败',
          code: 'VALIDATION_ERROR',
          issues: err.issues,
        },
        400,
      );
    }
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return c.json({ error: '数据冲突或已被占用', code: 'CONFLICT' }, 409);
    }
    console.error('[API Error]', err);
    return c.json({ error: '服务器内部错误', code: 'INTERNAL_ERROR' }, 500);
  });

  app.get('/api/health', (c) => c.json({ ok: true, service: 'wavcalandar-api' }));

  // 微信支付回调统一入口
  app.post('/api/webhooks/payment', async (c) => {
    const rawBody = await c.req.text();
    const headers: Record<string, string> = {};
    c.req.raw.headers.forEach((v, k) => {
      headers[k.toLowerCase()] = v;
    });
    const event = await getPaymentProvider().verifyWebhook(headers, rawBody);
    if (event.type === 'PAYMENT_SUCCEEDED') {
      await confirmPayment({
        paymentNo: event.paymentNo,
        providerTxId: event.providerTxId,
        amountCents: event.amountCents,
      });
    }
    return c.json({ code: 'SUCCESS' });
  });

  // 控制台路由
  app.route('/api/admin/auth', adminAuthRoutes);
  app.route('/api/admin/studios', adminStudioRoutes);
  app.route('/api/admin/refund-policies', adminPolicyRoutes);
  app.route('/api/admin/calendar-overrides', adminCalendarRoutes);
  app.route('/api/admin', adminBookingRoutes);

  // 小程序路由
  app.route('/api/miniapp/auth', miniappAuthRoutes);
  app.route('/api/miniapp/studios', miniappStudioRoutes);
  app.route('/api/miniapp/programs', miniappProgramRoutes);
  app.route('/api/miniapp/hosts', miniappHostRoutes);
  app.route('/api/miniapp/bookings', miniappBookingRoutes);

  return app;
}
