// Ramp Pocket Arcade — Nuxt owns the DOM + routing; TresJS owns the 3D world.
// SPA mode: the WebGL canvas is client-only and we want zero SSR ceremony.
export default defineNuxtConfig({
  ssr: false,
  compatibilityDate: '2025-01-01',
  devtools: { enabled: true },

  modules: [
    '@tresjs/nuxt',
    '@unocss/nuxt',
    '@pinia/nuxt',
    '@vueuse/nuxt',
    'motion-v/nuxt',
  ],

  // Bare component names (no path prefix) — <SharedRig>, <Btn>, <ScoreCounter>…
  components: [{ path: '~/components', pathPrefix: false }],

  // Tachyons functional CSS loads alongside UnoCSS's dynamic utilities,
  // then our own tokens. Order matters: tachyons base, then uno, then app.
  css: ['tachyons/css/tachyons.min.css', '~/assets/app.css'],

  app: {
    head: {
      title: 'Ramp Pocket Arcade',
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        { name: 'description', content: 'Pocket finance games — beat the desk next to you.' },
      ],
    },
    // The DOM transition track. The 3D scene transitions independently inside Tres.
    pageTransition: { name: 'view', mode: 'out-in' },
  },

  runtimeConfig: {
    upstashUrl: process.env.UPSTASH_REDIS_REST_URL || '',
    upstashToken: process.env.UPSTASH_REDIS_REST_TOKEN || '',
  },

  typescript: { strict: true },
})
