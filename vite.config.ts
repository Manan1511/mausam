import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv } from 'vite'
import { parseListenPort } from './server/config.js'

export function resolveServerProxyTarget(environment: Record<string, string | undefined>): string {
  return `http://127.0.0.1:${parseListenPort(environment.PORT)}`
}

export default defineConfig(({ mode }) => {
  const fileEnvironment = loadEnv(mode, process.cwd(), '')
  const environment = { ...fileEnvironment, ...process.env }
  return {
    plugins: [react(), tailwindcss()],
    server: {
      port: parseListenPort(environment.VITE_PORT ?? '5173'),
      strictPort: true,
      proxy: {
        '/api': {
          target: resolveServerProxyTarget(environment),
          changeOrigin: false,
        },
      },
    },
    build: {
      outDir: 'dist/client',
      emptyOutDir: true,
    },
  }
})
