import type { Metadata } from "next";
import { COPY } from "@/lib/copy";
import "./globals.css";

export const metadata: Metadata = {
  title: "입장 번역기",
  description: COPY.subtitle,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
