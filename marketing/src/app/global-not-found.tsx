import type { Metadata } from 'next';
import Link from 'next/link';
import './globals.css';
import { Document } from '@/components/Document';
import { banglaMini, overpass } from './fonts';

export const metadata: Metadata = { title: 'Page not found | Routewell', robots: { index: false } };

export default function NotFound() {
  return (
    <Document fonts={`${overpass.variable} ${banglaMini.variable}`}>
      <div className="page-head">
        <div className="wrap">
          <h1>This page is off route</h1>
          <p className="lead">The address has no page. It may have moved, or a letter is missing.</p>
          <div className="cta"><Link className="button" href="/">Go to the home page</Link><Link className="button line" href="/contact">Contact us</Link></div>
        </div>
      </div>
    </Document>
  );
}
