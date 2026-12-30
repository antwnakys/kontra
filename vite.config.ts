import { defineConfig } from 'vite';

export default defineConfig({
  // A GitHub project page lives at https://<user>.github.io/<repo>/, so every
  // asset URL needs the repository name in front of it.
  base: '/kontra/',
  build: {
    // Rapier ships its WebAssembly inside the JS file, so one chunk is large.
    chunkSizeWarningLimit: 6000,
  },
});
