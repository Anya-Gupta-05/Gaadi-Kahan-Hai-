/**
 * Path B — browser speech recognition (CLAUDE.md section 9.2). Uses the browser's own engine
 * (window.SpeechRecognition / webkitSpeechRecognition, Chrome and Edge); no speech API, no key,
 * nothing uploaded by this app. Interim words are shown live; the final text stays in the box for
 * the user to check and send — never auto-submitted.
 */
"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

type Alternative = { transcript: string; confidence: number };
type Result = { isFinal: boolean; length: number; [i: number]: Alternative };
type RecognitionEvent = { results: { length: number; [i: number]: Result } };
type RecognitionErrorEvent = { error: string };
type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
type RecognitionCtor = new () => Recognition;

function getCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const ERRORS: Record<string, { hi: string; en: string }> = {
  "not-allowed": { hi: "माइक की इजाज़त नहीं मिली।", en: "Microphone permission was denied — allow it in the browser, or type / use the Wispr Flow app." },
  "service-not-allowed": { hi: "माइक की इजाज़त नहीं मिली।", en: "Speech recognition is blocked in this browser — type, or use the Wispr Flow app." },
  network: { hi: "इंटरनेट नहीं मिला।", en: "Chrome's speech recognition needs an internet connection — type, or use the Wispr Flow app." },
  "no-speech": { hi: "कुछ सुनाई नहीं दिया, फिर से बोलिए।", en: "No speech was heard — press the mic and try again." },
  "audio-capture": { hi: "माइक नहीं मिला।", en: "No microphone was found." },
};

export type SpeechError = { hi: string; en: string };

const noopSubscribe = () => () => {};

export function useSpeechRecognition(lang = "hi-IN") {
  // Detected after mount: the API does not exist during server rendering.
  const supported = useSyncExternalStore(noopSubscribe, () => getCtor() !== null, () => false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<SpeechError | null>(null);
  const [lowConfidence, setLowConfidence] = useState(false);
  const rec = useRef<Recognition | null>(null);

  useEffect(() => () => rec.current?.abort(), []);

  /** Starts listening; `onText` receives `base` + what is heard so far (interim, then final). */
  const start = useCallback(
    (base: string, onText: (text: string) => void) => {
      const Ctor = getCtor();
      if (!Ctor) return;
      rec.current?.abort();
      const r = new Ctor();
      r.lang = lang;
      r.interimResults = true;
      r.continuous = false;
      r.maxAlternatives = 1;
      const prefix = base.trim() ? `${base.trim()} ` : "";
      r.onresult = (e) => {
        let finalText = "";
        let interim = "";
        let confidence = 1;
        for (let i = 0; i < e.results.length; i++) {
          const res = e.results[i];
          if (res.isFinal) {
            finalText += res[0].transcript;
            // Some browsers report 0 for "unknown"; only a real low score counts.
            if (res[0].confidence > 0) confidence = Math.min(confidence, res[0].confidence);
          } else interim += res[0].transcript;
        }
        onText(`${prefix}${(finalText + interim).trim()}`);
        if (finalText) setLowConfidence(confidence < 0.5);
      };
      r.onerror = (e) => {
        if (e.error === "aborted") return;
        setError(ERRORS[e.error] ?? { hi: "आवाज़ पहचान में दिक्कत हुई।", en: `Speech recognition error (${e.error}) — you can still type.` });
      };
      r.onend = () => setListening(false);
      rec.current = r;
      setError(null);
      setLowConfidence(false);
      setListening(true);
      try {
        r.start();
      } catch {
        setListening(false);
      }
    },
    [lang],
  );

  const stop = useCallback(() => rec.current?.stop(), []);
  const clearLowConfidence = useCallback(() => setLowConfidence(false), []);
  const clearError = useCallback(() => setError(null), []);

  return { supported, listening, error, lowConfidence, start, stop, clearLowConfidence, clearError };
}
