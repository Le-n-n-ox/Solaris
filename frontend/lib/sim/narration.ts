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

/** Speak one line. Resolves when done, on error, or after 15 s. Never rejects. */
export function speak(text: string, lang: Lang): Promise<void> {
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
      u.onend = finish;
      u.onerror = finish;
      setTimeout(finish, 15000);
      synth.speak(u);
    } catch {
      resolve();
    }
  });
}
