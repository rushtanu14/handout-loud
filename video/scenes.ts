// The film, scene by scene.
import type { Scene } from "./kit.ts";
import { built } from "./built.ts";
import { chair } from "./chair.ts";
import { again } from "./dark.ts";
import { hand, press, sentence } from "./desk.ts";
import { black, end, lamp, light } from "./night.ts";

export const scenes: Scene[] = [black, lamp, chair, press, sentence, built, hand, again, light, end];
