import type { Viewport } from 'next';
import '../../globals.css';
import { Document } from '@/components/Document';
import { onest } from '../../fonts';
import { bangla } from '../../fonts-bn';

export const viewport: Viewport = { themeColor: '#0d443e' };

export default function Layout({ children }: LayoutProps<'/bn'>) {
  return <Document bn fonts={`${onest.variable} ${bangla.variable}`}>{children}</Document>;
}
