import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "The Little Table | Cafe",
  description: "A thoughtful little cafe menu. Order from your table.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
