import localFont from 'next/font/local';

/** The whole Bangla font, for the Bangla page only. */
export const bangla = localFont({
  src: '../fonts/anek-bangla.woff2',
  weight: '100 800',
  variable: '--font-bangla',
  display: 'swap',
  adjustFontFallback: false,
  declarations: [{ prop: 'unicode-range', value: 'U+0964-0965, U+0980-09FE, U+200C-200D' }],
});
