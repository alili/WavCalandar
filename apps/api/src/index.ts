import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { releaseExpiredBookings } from './services/expiry.service.js';

const port = Number(process.env.PORT || 3001);
const app = createApp();

const timer = setInterval(() => {
  releaseExpiredBookings().catch((err) => {
    console.error('[Expiry Worker Error]', err);
  });
}, 60 * 1000);
timer.unref();

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`WavCalandar API running at http://localhost:${info.port}`);
});
