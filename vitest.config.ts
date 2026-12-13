import { defineConfig } from 'vitest/config'
import path from 'path'

export default defineConfig({
  resolve: {
    alias: { '@': path.resolve(__dirname, 'src') },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // Pin the machine time zone so local-time helpers behave the same on every
    // laptop and in CI. Pacific-time logic is still exercised explicitly.
    env: { TZ: 'UTC' },
  },
})
