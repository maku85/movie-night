import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ServiceWorkerRegistration } from "@/components/layout/service-worker-registration";
import { ZodConfig } from "@/components/layout/zod-config";

import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "Movie Night", template: "%s · Movie Night" },
  description: "La serata cinema del tuo gruppo di amici: proponi, estrai, guarda.",
  icons: {
    icon: [
      { url: "/icons/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon.ico", sizes: "any" },
    ],
    apple: "/icons/apple",
  },
};

export const viewport: Viewport = {
  themeColor: "#12141c",
  colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="it"
      className={`${geistSans.variable} ${geistMono.variable} dark h-full antialiased`}
    >
      <body className="flex min-h-full flex-col overflow-x-clip">
        <ZodConfig />
        {children}
        <ServiceWorkerRegistration />
      </body>
    </html>
  );
}
