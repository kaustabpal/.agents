import { H, renderBackField, renderField, W } from "./avatar.js";
import type { Hero } from "./types.js";

export { H, W };

const frontCache = new WeakMap<Hero, Uint32Array>();
const backCache = new WeakMap<Hero, Uint32Array>();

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
