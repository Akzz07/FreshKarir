import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';

const plusJakartaSans = localFont({
  src: './fonts/PlusJakartaSans-Latin.woff2',
  variable: '--font-sans',
  display: 'swap',
  weight: '400 800',
});

const jetbrainsMono = localFont({
  src: './fonts/JetBrainsMono-Latin.woff2',
  variable: '--font-mono',
  display: 'swap',
  weight: '400 500',
});

export const metadata: Metadata = {
  title: 'FreshCareer — Lamar dengan Fakta, Bukan Klaim',
  description:
    'Platform akselerator karier berbasis fakta dan Anti-Fabrikasi. Setiap butir CV dan surat lamaranmu bersumber dari pengalaman nyata di Story Vault.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id" className={`${plusJakartaSans.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-screen bg-app-bg text-app-text antialiased font-sans">
        {children}
      </body>
    </html>
  );
}
