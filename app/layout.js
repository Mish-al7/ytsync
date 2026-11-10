import './globals.css';

export const metadata = {
  title: 'WatchTogether',
  description: 'Watch YouTube videos in sync with friends, with chat and voice.',
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0f1115',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
