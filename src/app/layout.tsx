import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Noto_Sans_KR, Noto_Serif_KR } from "next/font/google";
import { COPY } from "@/lib/copy";
import "./globals.css";

// 한글 글리프는 unicode-range 조각으로 필요한 만큼만 받는다. 미리 받는 건 라틴 조각뿐.
const sans = Noto_Sans_KR({ subsets: ["latin"], variable: "--font-noto-sans", display: "swap" });
const serif = Noto_Serif_KR({ subsets: ["latin"], variable: "--font-noto-serif", display: "swap" });

export const metadata: Metadata = {
  title: COPY.serviceName,
  description: COPY.subtitle,
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf9f5" },
    { media: "(prefers-color-scheme: dark)", color: "#181715" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={`${sans.variable} ${serif.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <header className="mx-auto flex h-14 w-full max-w-md items-center px-5">
          <Link href="/" className="flex items-center gap-2.5 font-serif text-[22px] font-medium tracking-[-0.01em] text-ink">
            <span aria-hidden className="size-2.5 rounded-full bg-accent" />
            {COPY.serviceName}
          </Link>
        </header>
        {children}
      </body>
    </html>
  );
}
