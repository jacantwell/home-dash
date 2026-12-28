import type { Pub } from "./api";
import type { Category } from "./pubs";

// One character per pixel, "." is transparent.
const PALETTE: Record<string, string> = {
  "#": "#1f1f1f",
  W: "#ffffff",
  w: "#cfd8e6",
  Y: "#f7d46b",
  y: "#d9a42e",
  O: "#ff9b2e",
  R: "#d6321e",
  P: "#f29ab5",
  N: "#a8693a",
  n: "#6b3f1d",
  T: "#ecd0a4",
  G: "#58b947",
  L: "#cdeba0",
  K: "#3a3a52",
  B: "#3d6fcf",
  C: "#d5ecf5",
  H: "#8d93a0",
  V: "#8c1d40",
  q: "#b5553c",
};

const PINT = `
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
..#########.....`;

// Names are shared with backend/api/pubs.py.
export const PUB_SPRITES = {
  pint: PINT,
  wine: `
...##########...
...#CCCCCCCC#...
...#CCCCCCCC#...
...#VWVVVVVV#...
...#VWVVVVVV#...
...#VWVVVVVV#...
...#VVVVVVVV#...
....#VVVVVV#....
.....######.....
.......##.......
.......##.......
.......##.......
.......##.......
.....######.....
....#CCCCCC#....
....########....`,
  cocktail: `
############n###
#CCCCCCCCCCnCCC#
.#PPPPPPGGnPPP#.
..#PPPPPGRPPP#..
...#PPPPPPPP#...
....#PPPPPP#....
.....#PPPP#.....
......#PP#......
.......##.......
.......##.......
.......##.......
.......##.......
.......##.......
.....######.....
....#CCCCCC#....
....########....`,
  barrel: `
....########....
..##NNnNNnNN##..
.#NNnNNnnNNnNN#.
.#HHHHHHHHHHHH#.
.#HHHHHHHHHHHH#.
#NNnNNNnnNNNnNN#
#NNnNNNnnNNNnNN#
#NNnNNNnnNNNnNN#
#NNnNNNYYNNNnNN#
#NNnNNNyyNNNnNN#
#NNnNNNnnNNNnNN#
.#HHHHHHHHHHHH#.
.#HHHHHHHHHHHH#.
.#NNnNNnnNNnNN#.
..##NNnNNnNN##..
....########....`,
  dartboard: `
.....######.....
...##TTTTTT##...
..##KKTTTTKK##..
.##KKKRRRRKKK##.
.#KKGGKTTKGGKK#.
#TKKGKKTTKKGKKT#
#TTRKKGGGGKKRTT#
#TTRTTGRRGTTRTT#
#TTRTTGRRGTTRTT#
#TTRKKGGGGKKRTT#
#TKKGKKTTKKGKKT#
.#KKGGKTTKGGKK#.
.##KKKRRRRKKK##.
..##KKTTTTKK##..
...##TTTTTT##...
.....######.....`,
  eightball: `
.....######.....
...##KKKKKK##...
..##wwKKKKKK##..
.##wKKKKKKKKK##.
.#KKKKWWWWKKKK#.
#KKKKWW##WWKKKK#
#KKKWW#WW#WWKKK#
#KKKWWW##WWWKKK#
#KKKWW#WW#WWKKK#
#KKKWWW##WWWKKK#
#KKKKWWWWWWKKKK#
.#KKKKWWWWKKKK#.
.##KKKKKKKKKK##.
..##KKKKKKKK##..
...##KKKKKK##...
.....######.....`,
  pie: `
................
................
.......ww.......
......w..w......
.......ww.......
......w..w......
....########....
..##yyyyyyyy##..
.#yyyOyyyyOyyy#.
#yyyyyyyyyyyyyy#
#YyYyYyYYyYyYyY#
################
.#HHHHHHHHHHHH#.
.#HHHHHHHHHHHH#.
..#HHHHHHHHHH#..
..############..`,
  crisps: `
..############..
..#RRRRRRRRRR#..
..#WRWRWWRWRW#..
..############..
...#RRRRRRRR#...
..#RRRRRRRRRR#..
..#RRWWWWWWRR#..
..#RWWYYYYWWR#..
..#RWYYYYYYWR#..
..#RWWYYYYWWR#..
..#RRWWWWWWRR#..
..#RRRRRRRRRR#..
..#RRRRRRRRRR#..
...#RRRRRRRR#...
..#WRWRWWRWRW#..
..############..`,
  fireplace: `
################
#NNNNNNNNNNNNNN#
################
.#qqTqqTTqqTqq#.
.#TTTTTTTTTTTT#.
.#qT########Tq#.
.#qq#KKKKKK#qq#.
.#TT#KKKKKK#TT#.
.#qT#KKRRKK#Tq#.
.#qq#KROORK#qq#.
.#TT#KROORK#TT#.
.#qT#ROYYOR#Tq#.
.#qq#ROYYOR#qq#.
.#TT#RYYYYR#TT#.
.#qT#nnnnnn#Tq#.
################`,
  crown: `
................
................
##.....##.....##
#R#...#BB#...#R#
##....#BB#....##
#Y#..#YYYY#..#Y#
#YY#.#YYYY#.#YY#
#YYY#YYYYYY#YYY#
#YYYYYYYYYYYYYY#
#YYYYYYYYYYYYYY#
#YYYYYYYYYYYYYY#
################
#yRyyByyyyByyRy#
#yRyyByyyyByyRy#
#yyyyyyyyyyyyyy#
################`,
  anchor: `
......####......
.....#BBBB#.....
.....#B##B#.....
.....#BBBB#.....
...##########...
...#BBBBBBBB#...
...##########...
......#BB#......
.##...#BB#...##.
#BB#..#BB#..#BB#
#BBB#.#BB#.#BBB#
#BB#..#BB#..#BB#
#BBBW#BBBB##BBB#
.#BBWBBBBBBBBB#.
..##BBBBBBBB##..
....########....`,
  bell: `
......####......
......#yy#......
....##YYYY##....
...#YYYYYYYY#...
...#YYYYYYYY#...
..#YWYYYYYYYY#..
..#YWYYYYYYYY#..
..#YWYYYYYYYY#..
..#YWYYYYYYYY#..
..#YYYYYYYYYY#..
.#YYYYYYYYYYYY#.
.#YYYYYYYYYYYY#.
#yyyyyyyyyyyyyy#
################
......#yy#......
.......##.......`,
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
  beer: PINT,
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

export const PUB_SPRITE_NAMES = Object.keys(PUB_SPRITES) as PubSprite[];

// These only make sense on a pub with a name to match, so they're never picked at random.
const NAMED_ONLY: PubSprite[] = ["crown", "anchor", "bell"];
const ANY_PUB = PUB_SPRITE_NAMES.filter((name) => !NAMED_ONLY.includes(name));

const NAME_MATCHES: [RegExp, PubSprite][] = [
  [/\b(crown|kings?|queens?|royal|prince|princess|duke)\b/i, "crown"],
  [/\b(anchor|ships?|boats?|mayflower|captains?|sailors?|mariners?)\b/i, "anchor"],
  [/\b(bells?)\b/i, "bell"],
  [/\b(barrels?|casks?|hops?|taps?|taproom|brewery)\b/i, "barrel"],
  [/\b(grapes?|vines?|wine)\b/i, "wine"],
];

// Someone's pick wins, then the pub's name, then one from its id so it never changes.
export function pubSprite({ id, name, icon }: Pick<Pub, "id" | "name" | "icon">): PubSprite {
  const picked = PUB_SPRITE_NAMES.find((sprite) => sprite === icon);
  if (picked) return picked;
  const match = NAME_MATCHES.find(([pattern]) => pattern.test(name));
  if (match) return match[1];
  let hash = 0;
  for (const c of id) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
  return ANY_PUB[hash % ANY_PUB.length];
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
