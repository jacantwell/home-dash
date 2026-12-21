import type { Metadata } from "next";

import { Window } from "@/components/xp";

import { PubsClient } from "./pubs-client";

export const metadata: Metadata = {
  title: "Pubs · home-dash",
  description:
    "Every London pub we've been to, on a map, ranked by aesthetic, beer choice, toilets and more.",
};

const MENU = ["File", "Edit", "View", "Favorites", "Help"];

// Public to look at; adding and rating need a sign-in.
export default function PubsPage() {
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-2 py-4 sm:px-4 sm:py-6">
      <Window title="Pub Crawler - London" icon="pint" menu={MENU}>
        <PubsClient />
      </Window>
    </main>
  );
}
