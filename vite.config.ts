import { createHash } from 'node:crypto'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

/**
 * Content Security Policy as a <meta> in the built page: the browser runs only this app's own scripts and
 * the inline ones in index.html, and sends data only to this site and Supabase. The hashes are counted at
 * build time, so editing index.html cannot leave them out of date. frame-ancestors works only as a header: see vercel.json.
 */
function contentSecurityPolicy(): Plugin {
  let supabase = ''
  return {
    name: 'content-security-policy',
    apply: 'build',
    configResolved(config) {
      const url = loadEnv(config.mode, config.envDir || config.root, 'VITE_').VITE_SUPABASE_URL
      if (url) supabase = new URL(url).origin
    },
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`)
        const policy = [
          "default-src 'self'",
          `script-src 'self' ${hashes.join(' ')}`,
          "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
          "font-src 'self' https://fonts.gstatic.com",
          "img-src 'self' data: blob: https:", // profile pictures come from the sign-in provider
          `connect-src 'self' ${supabase}`.trim(),
          "object-src 'none'",
          "base-uri 'self'",
          "form-action 'self'",
        ].join('; ')
        const charset = '<meta charset="UTF-8" />'
        if (!html.includes(charset)) throw new Error('index.html: no charset tag to put the security policy after')
        return html.replace(charset, () => `${charset}\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`)
      },
    },
  }
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    contentSecurityPolicy(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Витрати',
        short_name: 'Витрати',
        description: 'Персональний облік витрат',
        lang: 'uk',
        theme_color: '#0f766e',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        importScripts: ['push-sw.js'],
        navigateFallback: '/index.html',
        // index.html opens /?fresh=… when its files are missing: that request must reach the server.
        navigateFallbackDenylist: [/[?&]fresh=/],
        runtimeCaching: [
          {
            // Data reads from Supabase: fresh when online, last copy when offline. Deleted on sign-out (src/lib/cache.ts).
            urlPattern: ({ url, request }) => request.method === 'GET' && url.pathname.startsWith('/rest/v1/'),
            handler: 'NetworkFirst',
            options: { cacheName: 'supabase-data', networkTimeoutSeconds: 4, expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 30 } },
          },
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com',
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'google-fonts', expiration: { maxEntries: 20 } },
          },
        ],
      },
    }),
  ],
})
