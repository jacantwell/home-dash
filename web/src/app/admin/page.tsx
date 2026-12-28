import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Window } from "@/components/xp";
import { isAdmin } from "@/lib/admin";

import { AccountsClient } from "./accounts-client";

export const metadata: Metadata = { robots: { index: false } };

// Hides the page from everyone else; the backend does the real check.
export default async function AdminPage() {
  const { userId } = await auth();
  if (!isAdmin(userId)) notFound();
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-2 py-4 sm:px-4 sm:py-6">
      <Window title="User Accounts" icon="user">
        <AccountsClient />
      </Window>
    </main>
  );
}
