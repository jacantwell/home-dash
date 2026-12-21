import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata } from "next";
import Link from "next/link";
import Script from "next/script";
import "./globals.css";

import { AuthNav } from "@/components/auth-nav";

export const metadata: Metadata = {
  title: "home-dash",
  description: "Home dashboard: send messages to the LED board and more.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <ClerkProvider signInUrl="/sign-in" signUpUrl="/sign-up">
      <html lang="en" className="h-full">
        <body className="flex min-h-full flex-col">
          <header className="raw sitebar mx-auto w-full max-w-4xl px-4 pt-3">
            <nav className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <b>home-dash</b>
              <span aria-hidden>|</span>
              <Link href="/">index</Link>
              <span aria-hidden>&middot;</span>
              <Link href="/board">board</Link>
              <span aria-hidden>&middot;</span>
              <Link href="/etch">etch</Link>
              <span aria-hidden>&middot;</span>
              <Link href="/chatroom">chatroom</Link>
              <span aria-hidden>&middot;</span>
              <Link href="/sprites">sprites</Link>
              <span aria-hidden>&middot;</span>
              <Link href="/gallery">gallery</Link>
              <span aria-hidden>&middot;</span>
              <Link href="/rounds">rounds</Link>
              <span aria-hidden>&middot;</span>
              <Link href="/pubs">pubs</Link>
              <span aria-hidden>&middot;</span>
              <Link href="/terms">terms</Link>
              <AuthNav />
            </nav>
            <hr />
          </header>
          {children}
          <footer className="grass" aria-hidden />
          {process.env.VERCEL_ENV === "production" && (
            <Script src="https://mewes-space.xyz/webring/pigeon-webring.js" strategy="lazyOnload" />
          )}
        </body>
      </html>
    </ClerkProvider>
  );
}
