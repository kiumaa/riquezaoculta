import Script from "next/script";
import type { Metadata, Viewport } from "next";
import { Geist_Mono, Inter } from "next/font/google";
import "./globals.css";
import { JourneyTracker } from "@/components/JourneyTracker";
import { AffiliateTracker } from "@/components/affiliate/AffiliateTracker";

// Inter (texto) e Geist Mono, auto-hospedadas pelo next/font; as variáveis ligam-se no tailwind.config.ts.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", display: "swap" });

const SITE_TITLE = "Riqueza Oculta: O Método";
// A promessa aprovada (texto exato), em português de Angola, com "tu".
const SITE_DESCRIPTION =
  "O método definitivo para parar de perder o dinheiro que já ganhas e pô-lo a render, em 30 dias, com o salário que tens hoje.";

export const metadata: Metadata = {
  metadataBase: new URL("https://riquezaoculta.vercel.app"),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  openGraph: {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    url: "https://riquezaoculta.vercel.app",
    siteName: "Riqueza Oculta",
    images: [{ url: "/og-image.png", width: 1200, height: 630, alt: SITE_TITLE }],
    locale: "pt_AO",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: ["/og-image.png"],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const pixelId = process.env.NEXT_PUBLIC_META_PIXEL_ID || process.env.FACEBOOK_PIXEL_ID || "1657596105292926";

  return (
    <html lang="pt" className={`${inter.variable} ${geistMono.variable}`}>
      <head>
        <Script id="meta-pixel" strategy="afterInteractive">
          {`
            !function(f,b,e,v,n,t,s)
            {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
            n.callMethod.apply(n,arguments):n.queue.push(arguments)};
            if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
            n.queue=[];t=b.createElement(e);t.async=!0;
            t.src=v;s=b.getElementsByTagName(e)[0];
            s.parentNode.insertBefore(t,s)}(window, document,'script',
            'https://connect.facebook.net/en_US/fbevents.js');
            fbq('init', '${pixelId}');
            fbq('track', 'PageView');
          `}
        </Script>
      </head>
      <body className="font-sans" suppressHydrationWarning>
        <noscript>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            height="1"
            width="1"
            style={{ display: "none" }}
            src={`https://www.facebook.com/tr?id=${pixelId}&ev=PageView&noscript=1`}
            alt=""
          />
        </noscript>
        <JourneyTracker />
        <AffiliateTracker />
        {children}
      </body>
    </html>
  );
}
