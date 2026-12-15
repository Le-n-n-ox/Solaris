import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { SolarisProvider } from "@/components/SolarisProvider";
import { ThemeProvider, THEME_INIT_SCRIPT } from "@/components/ThemeProvider";

const display = localFont({
  src: "./fonts/bricolage-latin.woff2",
  variable: "--fd",
  display: "swap",
});

const body = localFont({
  src: "./fonts/archivo-latin.woff2",
  variable: "--fb",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Solaris Grid AI — IEEE KSYP 2026",
  description:
    "Forecast-driven solar mini-grid energy management: priority optimizer, flexible e-boda charging, and explainable AI decisions. Simulation demo.",
};

export default function RootLayout({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <html lang="en" data-theme="forest" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className={`${display.variable} ${body.variable} font-body antialiased`}>
        <ThemeProvider>
          <SolarisProvider>{children}</SolarisProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
