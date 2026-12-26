import { H, renderField, W } from "./avatar.js";
import type { Hero } from "./types.js";

export { H, W };

const cache = new WeakMap<Hero, Uint32Array>();

export function portrait(hero: Hero): Uint32Array {
  let grid = cache.get(hero);
  if (!grid) {
    grid = renderField(hero, W, H);
    cache.set(hero, grid);
  }
  return grid;
}
