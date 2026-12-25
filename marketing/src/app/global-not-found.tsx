import type { Metadata } from 'next';
import './globals.css';
import { City } from '@/components/City';
import { Document } from '@/components/Document';
import { banglaMini, onest } from './fonts';

export const metadata: Metadata = { title: 'Page not found | Routewell', robots: { index: false } };

export default function NotFound() {
  return (
    <Document fonts={`${onest.variable} ${banglaMini.variable}`}>
      <div className="page-head alone">
        <City view="at-head at-lost" first />
        <div className="wrap"><div className="panel">
          <h1>Page not found</h1>
          <p className="lead">The page may have moved, or the address is incomplete.</p>
          <div className="cta"><a className="button" href="/">Go to the home page</a><a className="button line" href="/contact">Contact us</a></div>
        </div></div>
      </div>
    </Document>
  );
}
