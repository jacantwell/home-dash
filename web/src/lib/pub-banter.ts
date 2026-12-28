import type { Category, Tier } from "./pubs";

// What each star count means, worst to best.
export const VERDICTS: Record<Category, readonly [string, string, string, string, string]> = {
  aesthetic: [
    "Dentist's waiting room",
    "Needs a hoover",
    "Does the job",
    "Proper cosy",
    "Move me in",
  ],
  beer: ["Warm tap water", "Two sad lagers", "Solid pint", "Spoilt for choice", "Hop heaven"],
  toilets: [
    "Hold it till home",
    "Bring wellies",
    "Clean-ish",
    "Actual hand towels",
    "Nicer than mine",
  ],
  outside: [
    "A bin and a drain",
    "One wobbly bench",
    "Nice bit of sun",
    "Lovely garden",
    "Never going in",
  ],
  staff: ["Barred on sight", "Grunts only", "Friendly enough", "Knows my order", "They adopted me"],
};

// Said by the pub's character, depending on how it scored.
export const GREETINGS: Record<Tier, string> = {
  none: "Nobody's rated me yet. Rude.",
  low: "Look, we've all had bad nights.",
  mid: "Not bad. Not bad at all.",
  high: "Absolute belter. Get a round in!",
};
