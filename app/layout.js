import { Roboto } from 'next/font/google';
import './globals.css';

// next/font downloads the font at build time and serves it from this app,
// so visitors' browsers never call Google Fonts.
const roboto = Roboto({
  subsets: ['latin'],
  weight: ['400', '500', '700'],
  variable: '--font-roboto',
  display: 'swap',
});

export const metadata = {
  title: 'ytsync',
  description: 'Watch YouTube videos in sync with friends, with live chat and voice.',
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#ffffff',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={roboto.variable}>
      <body>{children}</body>
    </html>
  );
}
