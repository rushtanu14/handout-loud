// The film, scene by scene.
import type { Scene } from "./kit.ts";
import { black, end, lamp, light } from "./night.ts";

export const scenes: Scene[] = [black, lamp, light, end];
