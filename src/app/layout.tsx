import type { Metadata } from "next";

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
      <body style={{ fontFamily: "system-ui, -apple-system, sans-serif", margin: 0, padding: 0 }}>
        {children}
      </body>
    </html>
  );
}
