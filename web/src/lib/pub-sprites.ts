import type { Pub } from "./api";
import type { Category } from "./pubs";

// One character per pixel, "." is transparent.
const PALETTE: Record<string, string> = {
  "#": "#1f1f1f",
  W: "#ffffff",
  w: "#cfd8e6",
  Y: "#f7d46b",
  y: "#d9a42e",
  O: "#e8782a",
  R: "#d6321e",
  P: "#f29ab5",
  N: "#a8693a",
  n: "#6b3f1d",
  T: "#ecd0a4",
  G: "#58b947",
  L: "#cdeba0",
  K: "#3a3a52",
  B: "#3d6fcf",
};

export const PUB_SPRITES = {
  pint: `
...####.###.....
..#WWWW#WWW#....
.#WWWWWWWWWW#...
.#WWWWWWWWWW#...
.##WWWWWWWW####.
.#YWWYYYWWY#..#.
.#YYYYYYYYY#..#.
.#Y##YYY##Y#..#.
.#Y#WYYY#WY#..#.
.#YYYYYYYYY####.
.#PPYYYYYPP#....
.#YY#YYY#YY#....
.#YYY###YYY#....
.#yYYYYYYYy#....
.#yyyyyyyyy#....
..#########.....`,
  fox: `
.##..........##.
.#O#........#O#.
.#OO#......#OO#.
.#OPO######OPO#.
.#OOOOOOOOOOOO#.
#OOOOOOOOOOOOOO#
#OOOOOOOOOOOOOO#
#OO##OOOOOOOOOO#
#OO#WOOOOO###OO#
#WWOOOOOOOOOOWW#
.#WWWOOOOOOWWW#.
.#WWWWWOOWWWWW#.
..#WWWW##WWWW#..
...#WWW##WWW#...
....#WWWWWW#....
.....######.....`,
  lion: `
....#..##..#....
...#Y##YY##Y#...
...#YYYRRYYY#...
.###yyyyyyyy###.
#NNNNNNNNNNNNNN#
#NNYYYYYYYYYYNN#
#NNYYYYYYYYYYNN#
#NNY##YYYY##YNN#
#NNY#WYYYYW#YNN#
#NNYYYYYYYYYYNN#
#NNYYWW##WWYYNN#
#NNNYWWWWWWYNNN#
.#NNNYPPPPYNNN#.
.#NNNNYYYYNNNN#.
..##NNNNNNNN##..
....########....`,
  stag: `
n..n........n..n
n..n..n..n..n..n
nn.n.nn..nn.n.nn
.nnnnn....nnnnn.
...nn######nn...
.##.#NNNNNN#.##.
#TN##NNNNNN##NT#
.##NNNNNNNNNN##.
..#NNNNNNNNNN#..
..#N##NNNN##N#..
..#N#WNNNNW#N#..
..#NNNNNNNNNN#..
...#NTTTTTTN#...
...#TTRRRRTT#...
...#TTRRRRTT#...
....########....`,
  frog: `
....########....
....#KKKKKK#....
....#KKKKKK#....
....#RRRRRR#....
.##############.
.#WW#GGGGGG#WW#.
#W##W#GGGG#W##W#
#W##W#GGGG#W##W#
#GWWGGGGGGGGWWG#
#GGGGGGGGGGGGGG#
#G#GGGGGGGGGG#G#
#PP##########PP#
#PPGGGGGGGGGGPP#
.#GLLLLLLLLLLG#.
..#LLLLLLLLLL#..
...##########...`,
  owl: `
.##..........##.
.#N##......##N#.
.#NNN######NNN#.
.#NNNNNNNNNNNN#.
#NYYYYNNNNYYYYN#
#YYWWYYNNYYWWYY#
#YW##WYNNYW##WY#
#YW##WYyyYW##WY#
#YYWWYYyyYYWWYY#
#NYYYYNyyNYYYYN#
#NNNNNNNNNNNNNN#
#nNTTTTTTTTTTNn#
#nNTnTTnnTTnTNn#
.#nTTTTTTTTTTn#.
..#TTnTTTTnTT#..
...#yy####yy#...`,
  ghost: `
.....######.....
...##WWWWWW##...
..#WWWWWWWWWW#..
..#WWWWWWWWWW#..
.#WWWWWWWWWWWW#.
.#WW##WWWW##WW#.
.#WW##WWWW##WW#.
.#WWWWWWWWWWWW#.
.#WPPWW##WWPPW#.
.#WWWWW##WWWWW#.
.#WWWWWWWWWWWW#.
.#WWWWWWWWWWWW#.
.#WWWWWwwWWWWW#.
.#WwWWwwwwWWwW#.
.#w##ww##ww##w#.
..#..##..##..#..`,
  ship: `
......#RRR......
......#RR.......
..##########....
..#WWWWWWWW#....
...#WWWRWWWW#...
...#WWWRWWWW#...
...#WRRRRRWW#...
...#WWWRWWWW#...
..#WWWWRWWW#....
..##########....
#.....#.......##
##....#......#N#
#N###########NN#
#NNYNNYNNYNNYN#.
.#NNNNNNNNNNN#..
BB###########BBB`,
} as const;

export type PubSprite = keyof typeof PUB_SPRITES;

// What you rate with, one per category.
export const CATEGORY_SPRITES: Record<Category, string> = {
  aesthetic: `
.......##.......
......#..#......
.....#....#.....
################
#yyyyyyyyyyyyyy#
#y############y#
#y#BBBBBBBYYB#y#
#y#BBBBBBBYYB#y#
#y#BBGBBBBBBB#y#
#y#BGGGBBGBBB#y#
#y#GGGGGGGGGG#y#
#y#GGGGLLGGGG#y#
#y#GGGLLGGGGG#y#
#y############y#
#yyyyyyyyyyyyyy#
################`,
  beer: `
...####.###.....
..#WWWW#WWW#....
.#WWWWWWWWWW#...
.#WWWWWWWWWW#...
.##WWWWWWWW####.
.#YWWYYYWWY#..#.
.#YYYYYYYYY#..#.
.#YWYYYYYYY#..#.
.#YWYYYYYYY#..#.
.#YWYYYYYYY####.
.#YWYYYYYYY#....
.#YYYYYYWYY#....
.#YYYYYYYYY#....
.#yYYYYYYYy#....
.#yyyyyyyyy#....
..#########.....`,
  toilets: `
.#####..........
.#WWW#..........
.#WWW#..........
.#WWW#..........
.#WWW#..........
.#Www#.########.
.#Www##WWWWWWWW#
.#Www##wwwwwwww#
.#WwwwWWWWWWWW#.
.#WwwWWWWWWWWW#.
..#WWWWWWWWWW#..
..##WWWWWWWW#...
....#WWWWWW#....
....#WWWWWW#....
...#WWWWWWWW#...
...##########...`,
  outside: `
.......##.......
.....##RR##.....
...##RRWWRR##...
..#RRWWWWWWRR#..
.#RRRWWWWWWRRR#.
.##############.
.......NN.......
.......NN.......
.......NN.......
..############..
..#NNNNNNNNNN#..
..############..
....#..NN..#....
...#...NN...#...
..#....NN....#..
GGGGGGGGGGGGGGGG`,
  staff: `
.....######.....
....#nnnnnn#....
...#nnnnnnnn#...
...#nTTTTTTn#...
...#TTTTTTTT#...
..#TT#TTTT#TT#..
..#TT#TTTT#TT#..
...#TTTTTTTT#...
...#PnnTTnnP#...
...#nnnnnnnn#...
....#TTTTTT#....
.....######.....
...##RR##RR##...
..#WWRRRRRRWW#..
.#WWWRR##RRWWW#.
.#WWWWW##WWWWW#.`,
};

const SPRITES = { ...PUB_SPRITES, ...CATEGORY_SPRITES };
export type SpriteName = keyof typeof SPRITES;

const NAMES = Object.keys(PUB_SPRITES) as PubSprite[];

// Pubs named after one of the characters get that character.
const NAME_MATCHES: [RegExp, PubSprite][] = [
  [/\b(fox(es)?|hounds?|dogs?)\b/i, "fox"],
  [/\b(lions?|kings?|queens?|crown|royal)\b/i, "lion"],
  [/\b(stags?|harts?|deer|bucks?)\b/i, "stag"],
  [/\b(frogs?|toads?)\b/i, "frog"],
  [/\b(owls?|birds?|swans?|eagles?|ravens?)\b/i, "owl"],
  [/\b(ghosts?|angels?|devils?|spirits?)\b/i, "ghost"],
  [/\b(ships?|boats?|anchor|mayflower|captains?|sailors?)\b/i, "ship"],
  [/\b(barrels?|hops?|taps?|taproom|brewery)\b/i, "pint"],
];

// Everyone else gets one picked from their id, so it never changes between visits.
export function pubSprite({ id, name }: Pick<Pub, "id" | "name">): PubSprite {
  const match = NAME_MATCHES.find(([pattern]) => pattern.test(name));
  if (match) return match[1];
  let hash = 0;
  for (const c of id) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
  return NAMES[hash % NAMES.length];
}

// Leaflet icons take an HTML string, so this can't be a React component.
export function spriteSvg(sprite: SpriteName): string {
  const rows = SPRITES[sprite].trim().split("\n");
  const pixels = rows.flatMap((row, y) =>
    [...row].map((c, x) =>
      c === "." ? "" : `<rect x="${x}" y="${y}" width="1" height="1" fill="${PALETTE[c]}"/>`,
    ),
  );
  return `<svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">${pixels.join("")}</svg>`;
}
