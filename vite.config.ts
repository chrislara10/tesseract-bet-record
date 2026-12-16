import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          firebase: ['firebase/app', 'firebase/auth', 'firebase/firestore'],
          charts: ['recharts'],
          xlsx: ['xlsx'],
          ocr: ['tesseract.js'],
          genai: ['@google/genai'],
        },
      },
    },
  },
  test: {
    environment: 'node',
  },
});
