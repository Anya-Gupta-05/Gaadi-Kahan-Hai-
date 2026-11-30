/**
 * Path B — browser speech recognition (CLAUDE.md section 9.2). Uses the browser's own engine
 * (window.SpeechRecognition / webkitSpeechRecognition, Chrome and Edge); no speech API, no key,
 * nothing uploaded by this app. Interim words are shown live; the final text stays in the box for
 * the user to check and send — never auto-submitted.
 *
 * Chrome's default engine runs on Google's servers; a "network" error means the browser could not
 * reach them (offline, VPN/firewall, or a Chromium browser without Google's speech service, such as
 * VS Code's built-in browser, Brave or Arc). Newer Chrome can also recognise on the device
 * (`processLocally`): after a network error we retry that way when the language pack is installed,
 * or offer to download it (one click; Chrome does the download).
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
type Availability = "unavailable" | "downloadable" | "downloading" | "available";
type LocalOptions = { langs: string[]; processLocally: true };
type RecognitionCtor = {
  new (): Recognition & { processLocally?: boolean };
  /** On-device recognition (Chrome 139+); absent in other browsers. */
  available?: (o: LocalOptions) => Promise<Availability>;
  install?: (o: LocalOptions) => Promise<boolean>;
};

function getCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const ERRORS: Record<string, SpeechError> = {
  "not-allowed": {
    hi: "माइक की इजाज़त नहीं मिली — ब्राउज़र में इजाज़त दीजिए, या टाइप कीजिए / Wispr Flow ऐप इस्तेमाल कीजिए।",
    en: "Microphone permission was denied — allow it in the browser, or type / use the Wispr Flow app.",
    hinglish: "Mic ki permission nahi mili — browser mein allow kijiye, ya type kijiye / Wispr Flow app use kijiye.",
  },
  "service-not-allowed": {
    hi: "इस ब्राउज़र में आवाज़ पहचान बंद है — टाइप कीजिए या Wispr Flow ऐप इस्तेमाल कीजिए।",
    en: "Speech recognition is blocked in this browser — type, or use the Wispr Flow app.",
    hinglish: "Is browser mein voice input band hai — type kijiye ya Wispr Flow app use kijiye.",
  },
  network: {
    hi: "ब्राउज़र Google की आवाज़-पहचान सेवा तक नहीं पहुँच पाया (इंटरनेट बंद, VPN/फ़ायरवॉल, या यह असली Google Chrome नहीं है — जैसे VS Code का ब्राउज़र, Brave, Arc)। http://localhost:3000 को Google Chrome में खोलिए, या Wispr Flow से बोलिए।",
    en: "The browser couldn't reach Google's speech service (offline, a VPN/firewall, or this isn't Google Chrome — e.g. VS Code's built-in browser, Brave, Arc). Open http://localhost:3000 in Google Chrome, or speak with Wispr Flow.",
    hinglish: "Browser Google ki speech service tak nahi pahunch paya (internet band, VPN/firewall, ya ye asli Google Chrome nahi hai — jaise VS Code ka browser, Brave, Arc). http://localhost:3000 Google Chrome mein kholiye, ya Wispr Flow se boliye.",
  },
  "language-not-supported": {
    hi: "इस ब्राउज़र में हिंदी आवाज़ पहचान नहीं है — Wispr Flow से बोलिए या टाइप कीजिए।",
    en: "This browser can't recognise Hindi speech — speak with Wispr Flow, or type.",
    hinglish: "Is browser mein Hindi voice input nahi hai — Wispr Flow se boliye ya type kijiye.",
  },
  "no-speech": { hi: "कुछ सुनाई नहीं दिया, फिर से बोलिए।", en: "No speech was heard — press the mic and try again.", hinglish: "Kuch sunai nahi diya, phir se boliye." },
  "audio-capture": { hi: "माइक नहीं मिला।", en: "No microphone was found.", hinglish: "Mic nahi mila." },
};

export type SpeechError = { hi: string; en: string; hinglish: string };

const OFFLINE_READY: SpeechError = {
  hi: "ऑफ़लाइन हिंदी आवाज़ तैयार है — बोलें दबाइए।",
  en: "Offline voice is ready — press Speak again.",
  hinglish: "Offline voice taiyaar hai — Speak phir dabaiye.",
};
const OFFLINE_FAILED: SpeechError = {
  hi: "ऑफ़लाइन आवाज़ डाउनलोड नहीं हो पाई — Wispr Flow से बोलिए या टाइप कीजिए।",
  en: "The offline voice couldn't be downloaded — speak with Wispr Flow, or type.",
  hinglish: "Offline voice download nahi hui — Wispr Flow se boliye ya type kijiye.",
};

const noopSubscribe = () => () => {};

export function useSpeechRecognition(lang = "hi-IN") {
  // Detected after mount: the API does not exist during server rendering.
  const supported = useSyncExternalStore(noopSubscribe, () => getCtor() !== null, () => false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<SpeechError | null>(null);
  const [lowConfidence, setLowConfidence] = useState(false);
  /** Chrome can download an on-device language pack; shown as a button next to the network error. */
  const [canDownload, setCanDownload] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const rec = useRef<Recognition | null>(null);
  /** Once the server engine fails with "network", later presses go straight to the on-device engine. */
  const local = useRef(false);

  useEffect(() => () => rec.current?.abort(), []);

  /** Starts listening; `onText` receives `base` + what is heard so far (interim, then final). */
  const start = useCallback(
    function start(base: string, onText: (text: string) => void) {
      const Ctor = getCtor();
      if (!Ctor) return;
      rec.current?.abort();
      const r = new Ctor();
      if (local.current) r.processLocally = true;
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
        if (e.error === "network" && !local.current && Ctor.available) {
          // Try Chrome's on-device engine before giving up.
          Ctor.available({ langs: [lang], processLocally: true })
            .then((a) => {
              if (a === "available") {
                local.current = true;
                start(base, onText);
              } else {
                setError(ERRORS.network);
                setCanDownload((a === "downloadable" || a === "downloading") && Boolean(Ctor.install));
              }
            })
            .catch(() => setError(ERRORS.network));
          return;
        }
        setError(ERRORS[e.error] ?? { hi: "आवाज़ पहचान में दिक्कत हुई।", en: `Speech recognition error (${e.error}) — you can still type.`, hinglish: "Voice input mein dikkat hui — aap type kar sakte hain." });
      };
      r.onend = () => setListening(false);
      rec.current = r;
      setError(null);
      setCanDownload(false);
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

  /** Downloads the on-device language pack (needs the button press). */
  const download = useCallback(async () => {
    const Ctor = getCtor();
    if (!Ctor?.install) return;
    setDownloading(true);
    const ok = await Ctor.install({ langs: [lang], processLocally: true }).catch(() => false);
    setDownloading(false);
    setCanDownload(false);
    if (ok) local.current = true;
    setError(ok ? OFFLINE_READY : OFFLINE_FAILED);
  }, [lang]);

  const stop = useCallback(() => rec.current?.stop(), []);
  const clearLowConfidence = useCallback(() => setLowConfidence(false), []);
  const clearError = useCallback(() => setError(null), []);

  return { supported, listening, error, lowConfidence, canDownload, downloading, download, start, stop, clearLowConfidence, clearError };
}
