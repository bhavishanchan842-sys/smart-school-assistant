import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Alvas Smart School Assistant",
  description: "Human-in-the-loop school management, substitutions, and privacy-first student interventions",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-slate-50 text-slate-900">{children}</body>
    </html>
  );
}
