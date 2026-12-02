import type { Metadata } from 'next';
import './globals.css';
import DuotoneDefs from '@/components/DuotoneDefs';
import Footer from '@/components/Footer';
import NavBar from '@/components/NavBar';
import { NO_FLASH_SCRIPT } from '@/lib/theme';

export const metadata: Metadata = {
  title: 'An Tâm AI - Xác minh trước, chuyển tiền sau',
  description:
    'Xác minh yêu cầu chuyển tiền, đối chiếu phản hồi và kiểm tra dấu hiệu lừa đảo.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: NO_FLASH_SCRIPT }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@300;400;500;600;700;800&family=JetBrains+Mono:wght@400&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <DuotoneDefs />
        <NavBar />
        <main className="mx-auto w-full max-w-6xl px-5 pb-24 pt-10 sm:px-8">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
