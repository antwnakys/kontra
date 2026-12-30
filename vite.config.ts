import { defineConfig } from 'vitest/config';

export default defineConfig({
  // A GitHub project page lives at https://<user>.github.io/<repo>/, so every
  // asset URL needs the repository name in front of it.
  base: '/kontra/',
  // Some tests simulate minutes of driving, which takes a while on slow machines.
  test: { testTimeout: 40000 },
  build: {
    // Rapier ships its WebAssembly inside the JS file, so one chunk is large.
    chunkSizeWarningLimit: 6000,
  },
});
