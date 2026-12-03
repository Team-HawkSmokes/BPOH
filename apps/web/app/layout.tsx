import type { Metadata, Viewport } from 'next'
import { Inter } from 'next/font/google'
import type { ReactNode } from 'react'
import { ToastProvider } from '@/components/ui/Toast'
import { OfflineBanner } from '@/components/system/OfflineBanner'
import './globals.css'

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '700'],
  display: 'swap',
  variable: '--font-inter',
})

export const metadata: Metadata = {
  title: {
    default: 'RemoteBPO Hub: verified remote BPO jobs',
    template: '%s · RemoteBPO Hub',
  },
  description: 'Find verified remote BPO opportunities matched to your language, shift, tools, and remote workspace.',
}

export const viewport: Viewport = {
  themeColor: '#122327',
  width: 'device-width',
  initialScale: 1,
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body>
        <ToastProvider>
          <OfflineBanner />
          {children}
        </ToastProvider>
      </body>
    </html>
  )
}
