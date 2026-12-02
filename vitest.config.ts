import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'node',
    include: ['server/src/**/*.test.ts', 'web/src/**/*.test.ts', 'web/src/**/*.test.tsx'],
    exclude: ['**/node_modules/**', '**/dist/**', '**/build/**', '**/coverage/**'],
    coverage: {
      provider: 'v8',
      reportsDirectory: './server/coverage',
      reporter: ['lcov', 'text', 'html'],
      include: ['server/src/**/*.{ts,tsx}', 'web/src/**/*.{ts,tsx}'],
      exclude: [
        '**/node_modules/**',
        '**/dist/**',
        '**/build/**',
        '**/coverage/**',
        '**/*.test.ts',
        '**/*.test.tsx',
        '**/env.ts',
        '**/db/index.ts',
      ],
    },
  },
});
