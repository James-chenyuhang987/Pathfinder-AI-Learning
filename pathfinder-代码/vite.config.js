import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { fileURLToPath, URL } from 'node:url'

// https://vite.dev/config/
export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/',
  logLevel: 'error', // Suppress warnings, only show errors
  // Pre-bundle the on-demand PDF reader so its first use in development
  // cannot trigger a Vite reload and discard the learner's notes.
  optimizeDeps: { include: ['pdfjs-dist'] },
  plugins: [
    react(),
  ],
  server: {
    fs: { allow: ['.', fileURLToPath(new URL('../supabase/functions/_shared', import.meta.url))] },
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
});
