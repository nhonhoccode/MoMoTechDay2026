import type { Metadata } from 'next';
import './globals.css';
import Footer from '@/components/Footer';
import NavBar from '@/components/NavBar';
import { NO_FLASH_SCRIPT } from '@/lib/theme';

export const metadata: Metadata = {
  title: 'TrustLens',
  description:
    'Kiểm tra tin nhắn, đường dẫn, số điện thoại và ảnh chụp màn hình để phát hiện dấu hiệu lừa đảo trực tuyến.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: NO_FLASH_SCRIPT }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@300;400;500;600;700&family=Playfair+Display:wght@400;500&family=JetBrains+Mono:wght@400&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <NavBar />
        <main className="mx-auto w-full max-w-6xl px-5 pb-24 pt-10 sm:px-8">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
