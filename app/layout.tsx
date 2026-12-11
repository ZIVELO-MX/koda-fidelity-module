import type { Metadata } from 'next'
import localFont from 'next/font/local'
import { Analytics } from '@vercel/analytics/next'
import { ServiceWorkerRegister } from '@/components/service-worker-register'
import { ThemeProvider } from '@/components/theme-provider'
import { Toaster } from '@/components/ui/sonner'
import { siteConfig } from '@/lib/site-config'
import { isAmplifyDeployment } from '@/lib/config'
import './globals.css'

// Switzer es la tipografía del ADN de KODA. Vive en Fontshare, no en Google
// Fonts, así que se sirve desde el propio proyecto.
const switzer = localFont({
  src: [
    { path: '../public/fonts/switzer-400.woff2', weight: '400', style: 'normal' },
    { path: '../public/fonts/switzer-500.woff2', weight: '500', style: 'normal' },
    { path: '../public/fonts/switzer-600.woff2', weight: '600', style: 'normal' },
    { path: '../public/fonts/switzer-700.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-switzer',
  display: 'swap',
  fallback: ['-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'ui-sans-serif'],
})

// Para cifras que se alinean en columna.
const jetbrains = localFont({
  src: '../public/fonts/jetbrains-mono-latin.woff2',
  weight: '100 800',
  variable: '--font-jetbrains',
  display: 'swap',
  // Sin precarga: la mono solo se usa en las cifras del panel, y se precargaba
  // también en la landing, que no tiene una sola. Se descarga cuando alguna
  // pantalla la pide.
  preload: false,
})

// Playfair en cursiva es el acento del diseño aprobado de la landing. No se
// usa en el panel: ahí manda Switzer sola.
const playfair = localFont({
  src: '../public/fonts/playfair-display-latin-700-italic.woff2',
  style: 'italic',
  weight: '700',
  variable: '--font-playfair',
  display: 'swap',
})

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: {
    default: siteConfig.metaTitle,
    template: `%s | ${siteConfig.name}`,
  },
  description: siteConfig.description,
  keywords: siteConfig.keywords,
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      {
        url: '/icon-light-32x32.png',
        media: '(prefers-color-scheme: light)',
      },
      {
        url: '/icon-dark-32x32.png',
        media: '(prefers-color-scheme: dark)',
      },
      {
        url: '/icon.svg',
        type: 'image/svg+xml',
      },
    ],
    apple: '/apple-icon.png',
  },
  openGraph: {
    title: siteConfig.metaTitle,
    description: siteConfig.description,
    url: siteConfig.url,
    siteName: siteConfig.name,
    locale: siteConfig.locale,
    type: 'website',
    images: [
      {
        url: siteConfig.ogImage,
        width: 1200,
        height: 630,
        alt: siteConfig.name,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: siteConfig.metaTitle,
    description: siteConfig.description,
    images: [siteConfig.ogImage],
    creator: siteConfig.creator,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  other: {
    'theme-color': siteConfig.defaultBrandColor,
  },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  // data-scroll-behavior: el CSS declara scroll-behavior smooth, y sin este
  // atributo Next lo aplica también al cambiar de ruta, donde el desplazamiento
  // suave hasta el inicio se ve como un salto raro.
  return (
    <html lang="es-MX" className="bg-background" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body className={`${switzer.variable} ${jetbrains.variable} ${playfair.variable} font-sans antialiased`}>
        <ThemeProvider attribute="class" defaultTheme="light" disableTransitionOnChange>
          {children}
          <Toaster richColors closeButton position="bottom-right" />
        </ThemeProvider>
        <ServiceWorkerRegister />
        {process.env.NODE_ENV === 'production' && !isAmplifyDeployment && process.env.KODA_LOCAL_ENVIRONMENT !== 'true' && <Analytics />}
      </body>
    </html>
  )
}
