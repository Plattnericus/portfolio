import { site } from "../site";
import { letterArt } from "./letter-art";

/**
 * The name, each letter drawn in characters from the font's own modules
 * (the loader prints these, the hero falls back on them). Only ever imported
 * on the server (app/page.tsx), so neither the drawing nor the font's module
 * grid ever reaches the page's script.
 */
export const NAME_ART = [...site.name.toUpperCase()].map((ch) => letterArt(ch).join("\n"));
