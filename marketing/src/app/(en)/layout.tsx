import type { Viewport } from 'next';
import '../globals.css';
import { Document } from '@/components/Document';
import { banglaMini, onest } from '../fonts';

export const viewport: Viewport = { themeColor: '#0d443e' };

export default function Layout({ children }: LayoutProps<'/'>) {
  return <Document fonts={`${onest.variable} ${banglaMini.variable}`}>{children}</Document>;
}
