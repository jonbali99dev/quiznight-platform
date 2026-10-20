import type { Metadata } from "next";
import "@fontsource/lato/latin-400.css";
import "@fontsource/lato/latin-700.css";
import "@fontsource/creepster/latin-400.css";
import "./globals.css";
export const metadata: Metadata = {
  title: "SlurpsUp Studio",
  icons: { icon: "/brand/slurpsup-spoon.svg" },
  description: "Create presentations and host interactive quizzes.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
