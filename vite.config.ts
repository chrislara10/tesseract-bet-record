import { publicPages } from './scripts/publicPages';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss(), publicPages()],
  optimizeDeps: { include: ['xlsx'] },
  build: {
    rollupOptions: {
      input: { main: 'index.html', calculator: 'src/calculator.ts' },
      output: {
        manualChunks(id) {
          if (id.includes('src/data/seedData.json')) return 'seed-data';
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('@firebase/firestore') || id.includes('firebase/firestore')) {
            return 'firebase-firestore';
          }
          if (id.includes('@firebase/') || id.includes('/firebase/')) {
            return 'firebase-auth';
          }
          if (id.includes('recharts') || id.includes('d3-') || id.includes('victory-vendor')) {
            return 'charts';
          }
          if (id.includes('xlsx')) return 'xlsx';
          if (id.includes('tesseract.js')) return 'ocr';
          if (id.includes('@google/genai')) return 'genai';
          if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/scheduler/')) {
            return 'react-vendor';
          }
          return undefined;
        },
      },
    },
  },
  test: {
    environment: 'node',
  },
});
