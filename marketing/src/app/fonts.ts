import localFont from 'next/font/local';

/** Overpass comes from the letters on road signs, and the product uses it too. */
export const overpass = localFont({
  src: '../fonts/overpass.woff2',
  weight: '100 900',
  variable: '--font-overpass',
  display: 'swap',
});

/** English pages need only the taka sign and a few Bangla words of the driver app: a small cut of the font. */
export const banglaMini = localFont({
  src: '../fonts/anek-bangla-mini.woff2',
  weight: '400 800',
  variable: '--font-bangla',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: 'unicode-range', value: 'U+0964-0965, U+0980-09FE, U+200C-200D' }],
});
