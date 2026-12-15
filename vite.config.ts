import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { wsRelayPlugin } from './server/wsRelayPlugin'

const tunnelHost = process.env.VITE_TUNNEL_HOST
const useTunnelHmr = process.env.VITE_TUNNEL_HMR === '1'

export default defineConfig({
  plugins: [react(), wsRelayPlugin()],
  server: {
    host: useTunnelHmr ? true : '127.0.0.1',
    port: 5173,
    allowedHosts: ['.trycloudflare.com', ...(tunnelHost ? [tunnelHost] : [])],
    ...(useTunnelHmr ? { hmr: { clientPort: 443 } } : {}),
  },
})
