/**
 * variants.ts — CVA owns the class logic for the reusable chrome; UnoCSS +
 * Tachyons provide the atoms. Variants here, atoms there: change a look in one
 * place. The accent is a CSS var so a button inherits whatever game it's in.
 */
import { cva, type VariantProps } from 'class-variance-authority'

export const btn = cva(
  // base: functional atoms (tachyons-flavoured), accent via CSS var
  'inline-flex items-center justify-center gap-2 fw7 ttu tracked no-underline cursor-pointer select-none border-0 transition-transform duration-100 active:scale-95',
  {
    variants: {
      tone: {
        accent: 'bg-[var(--accent)] text-[var(--accent-ink)]',
        ghost: 'bg-transparent text-white ring-1 ring-white/25',
        ink: 'bg-[#14131a] text-white',
      },
      size: {
        sm: 'h-9 ph3 f6 br-pill',
        md: 'h-12 ph4 f5 br-pill',
        lg: 'h-14 ph5 f4 br-pill',
      },
      block: { true: 'w-full', false: '' },
    },
    defaultVariants: { tone: 'accent', size: 'md', block: false },
  },
)
export type BtnProps = VariantProps<typeof btn>

export const tile = cva(
  'relative db w-full tl pa0 cursor-pointer overflow-hidden transition-all duration-200',
  {
    variants: {
      state: {
        live: 'opacity-100',
        locked: 'opacity-60 cursor-not-allowed grayscale-[.35]',
      },
    },
    defaultVariants: { state: 'live' },
  },
)
export type TileProps = VariantProps<typeof tile>

export const panel = cva(
  'pointer-events-auto bg-[rgba(20,19,26,.62)] text-white br3 ba b--white-10',
  {
    variants: {
      pad: { sm: 'pa2', md: 'pa3', lg: 'pa4' },
      blur: { true: 'backdrop-blur', false: '' },
    },
    defaultVariants: { pad: 'md', blur: true },
  },
)
export type PanelProps = VariantProps<typeof panel>
