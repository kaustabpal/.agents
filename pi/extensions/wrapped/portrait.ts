import { H, renderBackField, renderField, W } from "./avatar.js";
import type { Hero } from "./types.js";

export { H, W };
export const HI_W = 1080;
export const HI_H = 1500;

const frontCache = new WeakMap<Hero, Uint32Array>();
const backCache = new WeakMap<Hero, Uint32Array>();
const frontHiCache = new WeakMap<Hero, Uint32Array>();
const backHiCache = new WeakMap<Hero, Uint32Array>();

export function portrait(hero: Hero): Uint32Array {
  let grid = frontCache.get(hero);
  if (!grid) {
    grid = renderField(hero, W, H);
    frontCache.set(hero, grid);
  }
  return grid;
}

export function backPortrait(hero: Hero): Uint32Array {
  let grid = backCache.get(hero);
  if (!grid) {
    grid = renderBackField(hero, W, H);
    backCache.set(hero, grid);
  }
  return grid;
}

export function portraitHiRes(hero: Hero): Uint32Array {
  let grid = frontHiCache.get(hero);
  if (!grid) {
    grid = renderField(hero, HI_W, HI_H);
    frontHiCache.set(hero, grid);
  }
  return grid;
}

export function backPortraitHiRes(hero: Hero): Uint32Array {
  let grid = backHiCache.get(hero);
  if (!grid) {
    grid = renderBackField(hero, HI_W, HI_H);
    backHiCache.set(hero, grid);
  }
  return grid;
}
