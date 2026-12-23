import Navigation from "@/components/navigation";
import "./globals.css";
import { cn } from "@/lib/utils";
import { Inter, Geist } from "next/font/google";
import Footer from "@/components/footer/footer";
import { ThemeProvider } from "@/components/theme/theme-provider"
import Banner from "@/components/banner/banner";
import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';
import { ToastProvider } from "@/components/ui/toast";
import { getAnnouncements } from "@/lib/announcements";
import type { Metadata, Viewport } from "next";
import { LIMITMAS_THEME, limitmasThemeScript } from "@/lib/limitmas";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";

const geist = Geist({subsets:['latin'],variable:'--font-sans'});
const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE_NAME} | Tell City, IN`,
    template: `%s | ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  authors: [{ name: "Limitless Cheer & Gymnastics LLC" }],
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    locale: "en_US",
    title: `${SITE_NAME} | Tell City, IN`,
    description: SITE_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
  },
  icons: {
    icon: [
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  themeColor: "#9217cf",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const announcements = await getAnnouncements().catch(() => []);

  return (
    // data-scroll-behavior turns smooth scrolling off while changing pages.
    // Without it, a new page can open part way down, under the menus.
    <html lang="en" data-scroll-behavior="smooth" className={cn("font-sans", geist.variable)} suppressHydrationWarning>
      <body className={inter.className}>
        <script dangerouslySetInnerHTML={{ __html: limitmasThemeScript }} />
        <ThemeProvider
          attribute="class"
          defaultTheme={LIMITMAS_THEME}
          enableSystem
        >
          <ToastProvider>
            <Banner announcements={announcements} />
            <Navigation />
            {children}
            <Footer />
          </ToastProvider>
        </ThemeProvider>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
