// The film, scene by scene.
import type { Scene } from "./kit.ts";
import { built } from "./built.ts";
import { black, end, lamp, light } from "./night.ts";

export const scenes: Scene[] = [black, lamp, built, light, end];
