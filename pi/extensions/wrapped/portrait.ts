import type { Hero } from "./types.js";
import { renderField, W, H } from "./avatar.js";

export { W, H };
const cache = new WeakMap<Hero, Uint32Array>();
export function portrait(hero: Hero) {
  let grid = cache.get(hero);
  if (!grid) {
    grid = renderField(hero);
    cache.set(hero, grid);
  }
  return grid;
}
