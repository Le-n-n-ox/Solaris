// Pre-generate every narration line with ElevenLabs into public/voice/ (committed, offline-safe).
//
// Usage (from frontend/):
//   node scripts/generate-voice.mjs --dry-run   # list clips + character cost, no API calls for audio
//   node scripts/generate-voice.mjs             # generate missing clips only (never re-spends credits)
//   node scripts/generate-voice.mjs --force     # regenerate everything
//
// Reads ELEVENLABS_API_KEY (required), ELEVENLABS_VOICE_ID and ELEVENLABS_MODEL_ID (optional) from ../.env.
// The key is never printed and never shipped to the browser: the app only plays the saved MP3 files.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { NARRATION } from "../lib/sim/narration.ts";
import { TOUR_SLOTS } from "../lib/tour.ts";

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, "..", "public", "voice");
const args = new Set(process.argv.slice(2));

function readEnv() {
  const env = {};
  const raw = readFileSync(join(here, "..", "..", ".env"), "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return env;
}

const env = readEnv();
const KEY = env.ELEVENLABS_API_KEY;
// "Kevin King - Kenyan English & Swahili" from the ElevenLabs voice library.
const VOICE = env.ELEVENLABS_VOICE_ID || "Lu0MEEkGSbImpb3wVQ2m";
const MODEL = env.ELEVENLABS_MODEL_ID || "eleven_v4";
if (!KEY) {
  console.error("ELEVENLABS_API_KEY missing in .env");
  process.exit(1);
}

// Every line the app can speak: state lines in 3 languages + the tour's custom lines.
const clips = new Map();
for (const [lang, lines] of Object.entries(NARRATION)) {
  for (const text of Object.values(lines)) clips.set(`${lang}|${text}`, { lang, text });
}
for (const slot of TOUR_SLOTS) {
  if (!(slot.line in NARRATION.en)) clips.set(`${slot.lang}|${slot.line}`, { lang: slot.lang, text: slot.line });
}

// Spelled-out abbreviations were for the browser voice; ElevenLabs reads the real words better.
const ttsText = (t) =>
  t.replace(/\bE V\b/g, "EV").replace(/\bE S P 32\b/g, "ESP32").replace(/\bA I\b/g, "AI");

const fileFor = ({ lang, text }) =>
  `${lang}-${createHash("sha1").update(`${lang}|${text}|${VOICE}|${MODEL}`).digest("hex").slice(0, 12)}.mp3`;

const todo = [...clips.values()].filter((c) => args.has("--force") || !existsSync(join(outDir, fileFor(c))));
const chars = todo.reduce((n, c) => n + ttsText(c.text).length, 0);
console.log(`voice ${VOICE} · model ${MODEL} · ${clips.size} clips · ${todo.length} to generate · ${chars} characters`);
if (args.has("--dry-run")) process.exit(0);

const H = { "xi-api-key": KEY, "Content-Type": "application/json" };
const sub = await (await fetch("https://api.elevenlabs.io/v1/user/subscription", { headers: H })).json();
const left = (sub.character_limit ?? 0) - (sub.character_count ?? 0);
console.log(`ElevenLabs credit left: ${left} characters`);
if (chars > left) {
  console.error("Not enough ElevenLabs credit for all clips; aborting before spending anything.");
  process.exit(1);
}

async function tts(c, withLang = true) {
  const body = {
    text: ttsText(c.text),
    model_id: MODEL,
    voice_settings: { stability: 0.5, similarity_boost: 0.8, style: 0.15, use_speaker_boost: true },
  };
  // Dholuo has no ElevenLabs language; Swahili phonetics are the closest fit for Luo spelling.
  if (withLang) body.language_code = c.lang === "en" ? "en" : "sw";
  const r = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${VOICE}?output_format=mp3_44100_128`,
    { method: "POST", headers: H, body: JSON.stringify(body) },
  );
  if (r.status === 400 && withLang) return tts(c, false); // model without language_code support
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return Buffer.from(await r.arrayBuffer());
}

mkdirSync(outDir, { recursive: true });
let ok = 0;
for (const c of todo) {
  try {
    const audio = await tts(c);
    writeFileSync(join(outDir, fileFor(c)), audio);
    ok++;
    console.log(`  ✓ ${c.lang} ${(audio.length / 1024).toFixed(0)} KB  ${c.text.slice(0, 60)}`);
  } catch (e) {
    console.error(`  ✗ ${c.lang} ${c.text.slice(0, 60)} → ${e.message}`);
  }
}

// Manifest: "<lang>|<exact caption text>" -> public URL. The app falls back to the browser voice for anything missing.
const manifest = { voice: VOICE, model: MODEL, generated: new Date().toISOString(), clips: {} };
for (const [k, c] of clips) {
  if (existsSync(join(outDir, fileFor(c)))) manifest.clips[k] = `/voice/${fileFor(c)}`;
}
writeFileSync(join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2));
console.log(`generated ${ok}/${todo.length}; manifest has ${Object.keys(manifest.clips).length}/${clips.size} clips`);
