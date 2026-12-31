// Quality tier and which of the 12 upgrades are on.
// ?step=0..12 (or #step-5) stops at that upgrade, so they can be compared. ?q=low|high forces a tier.
const q = new URLSearchParams(location.search);
const h = /^#step-(\d+)$/.exec(location.hash);
export const TEST = q.has('test');
export const STEP = Math.min(12, Math.max(0, +(q.get('step') ?? h?.[1] ?? 12)));
const phone = matchMedia('(pointer:coarse)').matches && Math.min(screen.width, screen.height) < 900;
export const LOW = q.has('q') ? q.get('q') === 'low' : phone;
export const Q = LOW ? {
  dpr: 1.5, minScale: .45, tex: 512, sprite: 256, trees: 700, nearTree: 60, cards: .55, grass: 5000, grassDist: 55,
  shadow: 1024, shadowTaps: 5, refl: .33, spray: 7000, mist: 90, vol: 10, volScale: .25, msaa: 0, sky: 512,
  sim: 256, simSize: 96, waterCols: 48, waterStep: .8, blur: 6, farTree: 480,
} : {
  dpr: 1.5, minScale: .5, tex: 1024, sprite: 512, trees: 1500, nearTree: 95, cards: 1, grass: 15000, grassDist: 90,
  shadow: 2048, shadowTaps: 9, refl: .5, spray: 18000, mist: 240, vol: 20, volScale: .5, msaa: 4, sky: 1024,
  sim: 512, simSize: 128, waterCols: 88, waterStep: .45, blur: 10, farTree: 900,
};
