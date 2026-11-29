import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    // Mapbox GL の ESM 配布コード本体は分割不能な大きなモジュールを含む。
    // gzip後は約452KBのため、このライブラリ単体に合わせて警告閾値を調整する。
    chunkSizeWarningLimit: 1800,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'react-vendor', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 30 },
            { name: 'map-vendor', test: /node_modules[\\/](mapbox-gl|@mapbox|@maplibre)[\\/]/, priority: 20 },
            { name: 'firebase-auth', test: /node_modules[\\/](@firebase[\\/]auth|firebase[\\/]auth)[\\/]/, priority: 30 },
            { name: 'firebase-firestore', test: /node_modules[\\/](@firebase[\\/]firestore|firebase[\\/]firestore)[\\/]/, priority: 30 },
            { name: 'firebase-core', test: /node_modules[\\/](@firebase[\\/]app|firebase[\\/]app)[\\/]/, priority: 25 },
            { name: 'firebase-vendor', test: /node_modules[\\/](@firebase|firebase)[\\/]/, priority: 20, maxSize: 400_000 },
            { name: 'vendor', test: /node_modules[\\/]/, maxSize: 400_000, priority: 10 },
          ],
        },
      },
    },
  },
})
