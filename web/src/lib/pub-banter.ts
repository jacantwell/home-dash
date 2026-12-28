import type { Category } from "./pubs";

// Two points per verdict, worst to best.
const VERDICTS: Record<Category, readonly [string, string, string, string, string]> = {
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

export function verdict(category: Category, score: number): string {
  return VERDICTS[category][Math.ceil(score / 2) - 1];
}
