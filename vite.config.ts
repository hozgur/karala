import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { nonogramApi } from './server/api.ts';

export default defineConfig({
  plugins: [react(), nonogramApi()],
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
