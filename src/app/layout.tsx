import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Proctored Coding Assessment",
  description: "Take-home proctored coding assessment platform",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
