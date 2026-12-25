import type { ReactNode } from 'react';
import { Footer } from './Footer';
import { Header } from './Header';

/** The whole page around the content. English and Bangla differ in language and font. */
export function Document({ bn = false, fonts, children }: { bn?: boolean; fonts: string; children: ReactNode }) {
  return (
    <html lang={bn ? 'bn' : 'en'} className={fonts} data-scroll-behavior="smooth">
      <body>
        <a className="skip" href="#main">{bn ? 'মূল লেখায় যান' : 'Skip to content'}</a>
        <Header bn={bn} />
        <main id="main">{children}</main>
        <Footer bn={bn} />
      </body>
    </html>
  );
}
