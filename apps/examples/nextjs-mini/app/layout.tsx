import "@satrain/styles/satrain.css";
import "./globals.css";
import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Satrain · mini editor",
  icons: { icon: "data:," },
  description: "The smallest useful Satrain setup in Next.js.",
};

export default function RootLayout({ children }: { children: ReactNode }): React.JSX.Element {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
