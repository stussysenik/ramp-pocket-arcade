import { defineConfig, presetWind3, presetAttributify, transformerDirectives, transformerVariantGroup } from 'unocss'

// UnoCSS sits *alongside* Tachyons: Tachyons gives the timeless functional
// classes (pa3, f1, tc, dib…), Uno gives dynamic/arbitrary utilities and our
// design tokens. The per-game accent is a CSS var so a single registry value
// re-themes a whole game's chrome.
export default defineConfig({
  presets: [
    presetWind3(),
    presetAttributify(),
  ],
  transformers: [
    transformerDirectives(),
    transformerVariantGroup(),
  ],
  theme: {
    colors: {
      ink: '#14131a',
      paper: '#f5f4f0',
      accent: 'var(--accent)',
      'accent-ink': 'var(--accent-ink)',
    },
    fontFamily: {
      mono: 'ui-monospace, "SF Mono", "Cascadia Code", Menlo, monospace',
    },
  },
  shortcuts: {
    // The arcade's reusable chrome — kept here so games stay declarative.
    'fill-screen': 'fixed inset-0 w-full h-full',
    'flex-center': 'flex items-center justify-center',
    'accent-chip': 'inline-flex items-center justify-center rounded-full bg-accent text-accent-ink',
  },
  safelist: [
    // accent-driven classes are set via CSS var, but keep these for dynamic tiles
    'opacity-0', 'opacity-100',
  ],
})
