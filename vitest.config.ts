import { defineConfig } from 'vitest/config';

// The first test of each file also starts the app: under 2 s alone, over 20 s on a busy machine.
export default defineConfig({ test: { testTimeout: 60_000 } });
