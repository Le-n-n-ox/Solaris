/** Trilingual narration strings + speechSynthesis voice, ported from the prototype. */
import type { Lang, StateKey } from "./types";

export const LANG_LABEL: Record<Lang, string> = {
  en: "English",
  sw: "Kiswahili",
  luo: "Dholuo",
};

export const LANG_NEXT: Record<Lang, Lang> = { en: "sw", sw: "luo", luo: "en" };

type Strings = Record<StateKey, string>;

export const NARRATION: Record<Lang, Strings> = {
  en: {
    evfull: "Solar surplus available. The electric boda is charging fully from sunshine.",
    evthr: "Power is limited. E V charging is throttled to protect the battery. The clinic stays protected.",
    evdel: "Evening peak expected. E V charging is delayed until there is surplus.",
    low: "Battery is low. Only critical loads like the clinic are served.",
    surplus: "Midday surplus. Extra solar energy is charging the battery.",
    night: "Night time. The battery is powering homes and the clinic.",
    deficit: "Solar is not enough. The battery is supporting the community.",
    cloud: "Clouds detected! Solar output dropped. Flexible loads are reduced first.",
    spike: "Demand spike at the shops! Lower priority loads are throttled. The clinic is untouched.",
    ev: "An electric boda has arrived and is requesting a charge.",
  },
  sw: {
    evfull: "Kuna nishati ya ziada ya jua. Pikipiki ya umeme inachajiwa kikamilifu kwa jua.",
    evthr: "Nishati ni kidogo. Kuchaji pikipiki kumepunguzwa ili kulinda betri. Kliniki inaendelea kulindwa.",
    evdel: "Kilele cha jioni kinatarajiwa. Kuchaji pikipiki kumeahirishwa hadi kuwe na ziada.",
    low: "Betri iko chini. Ni mahitaji muhimu tu kama kliniki yanayohudumiwa.",
    surplus: "Ziada ya mchana. Nishati ya jua iliyobaki inachaji betri.",
    night: "Ni usiku. Betri inawasha nyumba na kliniki.",
    deficit: "Jua halitoshi. Betri inasaidia jamii.",
    cloud: "Mawingu yamegunduliwa! Nishati ya jua imeshuka. Mizigo isiyo ya lazima inapunguzwa kwanza.",
    spike: "Mahitaji yameongezeka ghafla madukani! Mizigo ya kipaumbele cha chini inapunguzwa. Kliniki haiguswi.",
    ev: "Pikipiki ya umeme imefika na inaomba kuchajiwa.",
  },
  luo: {
    evfull: "Chieng' nigi teko mogundho. Pikipiki mar stima ichajo gi teko mar chieng'.",
    evthr: "Teko tin. Chaj mar pikipiki odwok piny mondo orit betri. Kliniki pod orit.",
    evdel: "Odhiambo idwaro teko mang'eny. Chaj mar pikipiki orit nyaka teko mogundho bed.",
    low: "Betri ni piny. Kliniki kende ema miyo stima.",
    surplus: "Odiechieng' nitie teko mogundho. Teko mar chieng' chajo betri.",
    night: "En otieno. Betri miyo udi gi kliniki stima.",
    deficit: "Chieng' ok rom. Betri konyo oganda.",
    cloud: "Boche polo oumo chieng'! Teko mar chieng' odok piny.",
    spike: "Dwaro mar stima omedore e duka! Kliniki ok mul.",
    ev: "Pikipiki mar stima osechopo, kendo dwaro chaj.",
  },
};

/* ---- Voice: pre-generated ElevenLabs clips (public/voice/, see scripts/generate-voice.mjs),
 * with the browser's speechSynthesis as a fallback for any line without a clip. ---- */

type VoiceManifest = { voice: string; model: string; clips: Record<string, string> };

let manifestPromise: Promise<VoiceManifest | null> | null = null;
let currentAudio: HTMLAudioElement | null = null;
let currentDone: (() => void) | null = null;

function loadManifest(): Promise<VoiceManifest | null> {
  if (manifestPromise === null) {
    manifestPromise = fetch("/voice/manifest.json", { cache: "force-cache" })
      .then((r) => (r.ok ? (r.json() as Promise<VoiceManifest>) : null))
      .catch(() => null);
  }
  return manifestPromise;
}

/** Warm the manifest + first clips so the first narration starts instantly. */
export function preloadVoice(): void {
  if (typeof window === "undefined") return;
  void loadManifest();
}

/** Stop whatever is speaking (ElevenLabs clip or browser voice). */
export function stopSpeech(): void {
  if (currentAudio !== null) {
    currentAudio.pause();
    currentAudio = null;
  }
  currentDone?.();
  currentDone = null;
  try {
    window.speechSynthesis?.cancel();
  } catch {
    /* ignored */
  }
}

/** Speak one line. Resolves when done, on error, or after a timeout. Never rejects. */
export async function speak(text: string, lang: Lang): Promise<void> {
  if (typeof window === "undefined") return;
  stopSpeech();
  const manifest = await loadManifest();
  const url = manifest?.clips[`${lang}|${text}`];
  if (url) {
    const played = await playClip(url);
    if (played) return;
  }
  return browserSpeak(text, lang);
}

/** Play an MP3 clip. Resolves true when it played to the end (or was stopped), false if it couldn't play. */
function playClip(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const audio = new Audio(url);
    let settled = false;
    const finish = (ok: boolean): void => {
      if (settled) return;
      settled = true;
      if (currentAudio === audio) currentAudio = null;
      resolve(ok);
    };
    currentAudio = audio;
    currentDone = () => finish(true);
    audio.onended = () => finish(true);
    audio.onerror = () => finish(false);
    setTimeout(() => finish(true), 20000);
    audio.play().catch(() => finish(false));
  });
}

function browserSpeak(text: string, lang: Lang): Promise<void> {
  return new Promise((resolve) => {
    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      const u = new SpeechSynthesisUtterance(text);
      const voices = synth.getVoices();
      const wantEnglish = lang === "en";
      // No Dholuo TTS exists in browsers: the Swahili voice reads Luo text.
      u.lang = wantEnglish ? "en-KE" : "sw-KE";
      u.voice =
        voices.find((v) => v.lang.startsWith(wantEnglish ? "en-KE" : "sw")) ??
        voices.find((v) => v.lang.startsWith(wantEnglish ? "en" : "sw")) ??
        null;
      u.rate = 1;
      let done = false;
      const finish = (): void => {
        if (!done) {
          done = true;
          resolve();
        }
      };
      currentDone = finish;
      u.onend = finish;
      u.onerror = finish;
      setTimeout(finish, 15000);
      synth.speak(u);
    } catch {
      resolve();
    }
  });
}
