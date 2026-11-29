/**
 * Voice output with the browser's speechSynthesis (CLAUDE.md section 9.3) — no key, no server.
 * Voices load asynchronously (the `voiceschanged` event); a hi-IN voice is preferred, otherwise
 * the default voice is used. Any current speech is cancelled before speaking. Nothing here plays
 * automatically: callers speak only after a user action.
 */

let voices: SpeechSynthesisVoice[] = [];
let listening = false;

export function ttsSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";
}

function loadVoices(): void {
  if (!ttsSupported()) return;
  voices = window.speechSynthesis.getVoices();
  if (!listening) {
    listening = true;
    window.speechSynthesis.addEventListener("voiceschanged", () => {
      voices = window.speechSynthesis.getVoices();
    });
  }
}

const norm = (lang: string) => lang.toLowerCase().replace("_", "-");

function pickVoice(lang: string): SpeechSynthesisVoice | null {
  const want = norm(lang);
  const base = want.split("-")[0];
  return (
    voices.find((v) => norm(v.lang) === want) ??
    voices.find((v) => norm(v.lang).startsWith(base)) ??
    voices.find((v) => v.default) ??
    null
  );
}

/** Speaks text (Hindi by default). Returns false when the browser has no speech synthesis. */
export function speak(text: string, opts: { lang?: string; onEnd?: () => void } = {}): boolean {
  if (!ttsSupported() || !text.trim()) return false;
  loadVoices();
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const lang = opts.lang ?? (/[ऀ-ॿ]/.test(text) ? "hi-IN" : "en-IN");
  const voice = pickVoice(lang);
  u.lang = voice?.lang ?? lang;
  if (voice) u.voice = voice;
  if (opts.onEnd) {
    u.onend = opts.onEnd;
    u.onerror = opts.onEnd;
  }
  synth.speak(u);
  return true;
}

export function stopSpeaking(): void {
  if (ttsSupported()) window.speechSynthesis.cancel();
}

/** Warm up the voice list early (call once after mount). */
export function primeVoices(): void {
  loadVoices();
}
