import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    env: {
      DATABASE_URL: 'file:./test.db',
      JWT_SECRET: 'test-jwt-secret',
      PAYMENT_PROVIDER: 'MOCK',
      ENABLE_DEV_AUTH: 'true',
    },
    hookTimeout: 30000,
    testTimeout: 30000,
  },
});
