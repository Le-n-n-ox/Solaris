/** Scripted 90 s trilingual camera tour, ported from the prototype. */
import type { SimEngine } from "./sim/engine";
import type { Lang, StateKey } from "./sim/types";

export interface CamPose {
  pos: [number, number, number];
  tgt: [number, number, number];
}

const OV: CamPose = { pos: [27, 20, 32], tgt: [1, 1, 1] };
const PAN: CamPose = { pos: [-5.6, 9, 6.2], tgt: [-11.6, 1, -3.8] };
const EVC: CamPose = { pos: [5.4, 4, 17.7], tgt: [0.4, 1, 11.7] };
const CLI: CamPose = { pos: [17.6, 6, -0.7], tgt: [11.6, 1, -7.7] };
const SHP: CamPose = { pos: [20.6, 6, 16.7], tgt: [11.6, 1, 6.7] };
const HOM: CamPose = { pos: [21.8, 6, -2], tgt: [11.8, 1, 0] };
const BAT: CamPose = { pos: [-17.6, 6, 13.8], tgt: [-10.6, 1, 4.8] };

export interface TourSlot {
  lang: Lang;
  /** Narration key, or custom line(s). */
  line: StateKey | string;
  act: (e: SimEngine) => void;
  cam: CamPose;
}

// One slot ≈ 6.4 s, 14 slots ≈ 90 s.
export const TOUR_SLOTS: TourSlot[] = [
  { lang: "en", line: "Welcome to Solaris Grid AI: a smart solar mini-grid for Kenya, run by an E S P 32 and A I.", act: (e) => e.demoSet({ hr: 8, soc: 60, ev: false, cloudSecs: 0, spikeSecs: 0 }), cam: OV },
  { lang: "en", line: "surplus", act: (e) => e.demoSet({ hr: 11.5, soc: 65 }), cam: PAN },
  { lang: "en", line: "ev", act: (e) => e.demoSet({ ev: true }), cam: EVC },
  { lang: "en", line: "evfull", act: () => undefined, cam: EVC },
  { lang: "sw", line: "Sasa kwa Kiswahili. Mfumo huu unalinda kliniki kila wakati.", act: (e) => e.demoSet({ ev: false }), cam: CLI },
  { lang: "sw", line: "cloud", act: (e) => e.demoSet({ hr: 12, cloudSecs: 14, soc: 70 }), cam: PAN },
  { lang: "sw", line: "evthr", act: (e) => e.demoSet({ ev: true }), cam: EVC },
  { lang: "sw", line: "spike", act: (e) => e.demoSet({ cloudSecs: 0, ev: false, spikeSecs: 8 }), cam: SHP },
  { lang: "luo", line: "Koro e Dholuo.", act: (e) => e.demoSet({ hr: 16 }), cam: OV },
  { lang: "luo", line: "evdel", act: (e) => e.demoSet({ hr: 17.5, soc: 55, ev: true }), cam: EVC },
  { lang: "luo", line: "night", act: (e) => e.demoSet({ hr: 20.5, ev: false }), cam: HOM },
  { lang: "luo", line: "deficit", act: (e) => e.demoSet({ hr: 7 }), cam: BAT },
  { lang: "en", line: "low", act: (e) => e.demoSet({ hr: 23, soc: 15 }), cam: BAT },
  { lang: "en", line: "Clinics protected, solar surplus used, e-bodas charged smartly. Solaris Grid AI. Asante, Erokamano, Thank you!", act: (e) => e.demoSet({ hr: 12, soc: 80 }), cam: OV },
];

export interface TourContext {
  engine: SimEngine;
  setLang: (l: Lang) => void;
  /** Speak a line (or update caption when muted). Must resolve. */
  say: (line: StateKey | string, lang: Lang) => Promise<void>;
  setCam: (pose: CamPose | null) => void;
  setAutoRotate: (v: boolean) => void;
  isCancelled: () => boolean;
}

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, Math.max(0, ms)));

export async function runTour(ctx: TourContext): Promise<void> {
  const { engine } = ctx;
  engine.scripted = true;
  ctx.setAutoRotate(false);
  const savedSpeed = engine.speed;
  engine.speed = 1;
  const t0 = performance.now();
  let p: Promise<void> = Promise.resolve();
  try {
    for (let i = 0; i < TOUR_SLOTS.length; i++) {
      if (ctx.isCancelled()) break;
      const slot = TOUR_SLOTS[i];
      await p;
      if (ctx.isCancelled()) break;
      await wait(i * 6400 - (performance.now() - t0));
      if (ctx.isCancelled()) break;
      ctx.setLang(slot.lang);
      slot.act(engine);
      ctx.setCam(slot.cam);
      p = ctx.say(slot.line, slot.lang);
    }
    await p;
    if (!ctx.isCancelled()) {
      await wait(90000 - (performance.now() - t0));
      await wait(800);
    }
  } finally {
    engine.scripted = false;
    engine.speed = savedSpeed;
    ctx.setCam(null);
    ctx.setAutoRotate(true);
  }
}
