"use client";

import { useAuth } from "@clerk/nextjs";
import { type FormEvent, useEffect, useState } from "react";

import { Button, StatusBar } from "@/components/xp";
import { type Account, ApiError, listAccounts, MAX_ACCOUNT_NAME, setAccountName } from "@/lib/api";

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "Something went wrong. Try again.";
}

export function AccountsClient() {
  const { isLoaded, getToken } = useAuth();
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoaded) return;
    let live = true;
    (async () => {
      try {
        const list = await listAccounts(await requireToken(getToken));
        if (live) setAccounts(list);
      } catch (err) {
        if (live) setError(errorMessage(err));
      }
    })();
    return () => {
      live = false;
    };
  }, [isLoaded, getToken]);

  async function rename(id: string, name: string) {
    const saved = await setAccountName(await requireToken(getToken), id, name);
    setAccounts((prev) => prev?.map((a) => (a.id === id ? { ...a, name: saved } : a)) ?? prev);
    return saved;
  }

  return (
    <>
      <div className="bg-white">
        {error && (
          <p role="alert" className="p-3">
            {error}
          </p>
        )}
        {!accounts && !error && <p className="p-3">Loading accounts...</p>}
        {accounts && (
          <ul aria-label="Accounts">
            {accounts.map((a) => (
              <AccountRow key={a.id} account={a} onRename={(name) => rename(a.id, name)} />
            ))}
          </ul>
        )}
      </div>
      <StatusBar>
        <span>
          {accounts &&
            `${accounts.length} account${accounts.length === 1 ? "" : "s"} · ${accounts.filter((a) => a.name).length} named`}
        </span>
      </StatusBar>
    </>
  );
}

async function requireToken(getToken: () => Promise<string | null>): Promise<string> {
  const token = await getToken();
  if (!token) throw new ApiError(401, "You've been signed out. Sign in and try again.");
  return token;
}

interface AccountRowProps {
  account: Account;
  onRename: (name: string) => Promise<string | null>;
}

function AccountRow({ account, onRename }: AccountRowProps) {
  const [name, setName] = useState(account.name ?? "");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const who = account.email ?? account.id;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setStatus(null);
    try {
      const saved = await onRename(name);
      setName(saved ?? "");
      setStatus(saved ? "Saved" : "Cleared");
    } catch (err) {
      setStatus(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="border-b border-[#d5d2ca] p-3">
      <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1 basis-60 break-words">
          <b>{who}</b>
          {account.clerk_name && <div className="text-[#666]">{account.clerk_name}</div>}
        </div>
        <div className="flex flex-1 basis-60 items-center gap-2">
          <input
            className="xp-field"
            // 16px stops iOS zooming in on focus
            style={{ fontSize: 16 }}
            aria-label={`Name for ${who}`}
            placeholder="No name set"
            maxLength={MAX_ACCOUNT_NAME}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setStatus(null);
            }}
          />
          <Button type="submit" disabled={busy || name.trim() === (account.name ?? "")}>
            {busy ? "Saving..." : "Save"}
          </Button>
        </div>
        <span role="status" className="basis-full empty:hidden">
          {status}
        </span>
      </form>
    </li>
  );
}
