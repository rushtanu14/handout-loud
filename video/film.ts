import "./film.css";
import {
  ALL_FORMATS,
  AudioBufferSource,
  BlobSource,
  BufferTarget,
  EncodedPacketSink,
  EncodedVideoPacketSource,
  Input,
  Mp4OutputFormat,
  Output,
  VideoSample,
  VideoSampleSource,
} from "mediabunny";
import { kept } from "./kept.ts";
import type { Cue, Pointer } from "./kit.ts";
import { score } from "./music.ts";
import { scenes } from "./scenes.ts";

const stage = document.getElementById("stage")!;
const name = location.hash.slice(1);
const scene = scenes.find((s) => s.name === name);
let drawScene: (t: number) => Pointer | void | Promise<Pointer | void>;

/** Every animation the app starts by itself, and when it started on the film's clock. */
const started = new Map<Animation, number>();

/** Holds the app's own animations to the film's clock instead of the computer's. */
function follow() {
  const now = performance.now();
  for (const frame of document.querySelectorAll("iframe")) {
    for (const animation of frame.contentDocument?.getAnimations() ?? []) {
      if (animation.playState === "finished") continue;
      if (!started.has(animation)) {
        started.set(animation, now);
        animation.pause();
      }
      const at = now - started.get(animation)!;
      const { endTime } = animation.effect!.getComputedTiming();
      if (at < Number(endTime)) animation.currentTime = at;
      else {
        animation.finish();
        started.delete(animation);
      }
    }
  }
}

async function save(name: string, { buffer }: BufferTarget) {
  const size = 8_000_000;
  for (let i = 0; i * size < buffer!.byteLength; i++) {
    await fetch(`/clip/${name}/${i}`, { method: "PUT", body: buffer!.slice(i * size, (i + 1) * size) });
  }
}

Object.assign(window, {
  kept,
  scenes: scenes.map(({ name, length }) => ({ name, length })),
  draw: async (t: number, seen = true) => {
    window.seen = seen;
    return (await drawScene((window.now = t))) ?? null;
  },
  follow,
  settle: () => {
    for (const frame of document.querySelectorAll("iframe")) frame.contentDocument?.getAnimations().forEach((a) => a.finish());
  },

  async encodeScene(scene: string, count: number, fps: number) {
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
    const video = new VideoSampleSource({ codec: "avc", bitrate: 7_000_000, keyFrameInterval: 2 });
    output.addVideoTrack(video, { frameRate: fps });
    await output.start();
    const canvas = new OffscreenCanvas(1920, 1080);
    const brush = canvas.getContext("2d", { alpha: false })!;
    brush.imageSmoothingQuality = "high";
    for (let n = 0; n < count; n++) {
      const picture = await createImageBitmap(await (await fetch(`/frame/${scene}/${n}`)).blob());
      brush.drawImage(picture, 0, 0, 1920, 1080);
      picture.close();
      const sample = new VideoSample(canvas, { timestamp: n / fps, duration: 1 / fps });
      await video.add(sample);
      sample.close();
    }
    await output.finalize();
    await save(scene, output.target as BufferTarget);
  },

  /** Joins the scenes without compressing them again, and adds the sound, with a narrator if there is one. */
  async finish(film: string, narrator: string) {
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
    const video = new EncodedVideoPacketSource("avc");
    output.addVideoTrack(video);
    const sound = new AudioBufferSource({ codec: "aac", bitrate: 192_000 });
    output.addAudioTrack(sound);
    await output.start();

    let from = 0;
    const starts: Record<string, number> = {};
    const cues: Cue[] = [];
    for (const { name, length } of scenes) {
      starts[name] = from;
      const { cues: said } = (await (await fetch(`/words/${name}`)).json()) as { cues: Cue[] };
      cues.push(...said.map((cue) => ({ ...cue, at: cue.at + from })));
      const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(await (await fetch(`/clip/${name}`)).blob()) });
      const track = (await input.getPrimaryVideoTrack())!;
      const decoderConfig = (await track.getDecoderConfig())!;
      for await (const packet of new EncodedPacketSink(track).packets()) {
        await video.add(packet.clone({ timestamp: packet.timestamp + from }), { decoderConfig });
      }
      from += length;
    }
    const answer = await fetch(narrator);
    await sound.add(await score(from, starts, cues, answer.ok ? await answer.arrayBuffer() : null));
    await output.finalize();
    await save(film, output.target as BufferTarget);
  },
});

if (scene) {
  await Promise.all(
    ["600 50px 'Atkinson Hyperlegible Next Variable'", "50px 'STIX Two Text'", "italic 50px 'STIX Two Text'"].map((font) =>
      document.fonts.load(font),
    ),
  );
  drawScene = await scene.build(stage);
  await drawScene(0);
  Object.assign(window, { ready: true });
}
