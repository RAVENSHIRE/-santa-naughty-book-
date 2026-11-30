/**
 * «Ohr» des Samichlaus: hört den Namen des Anrufers.
 *
 * 1. Eingebaute Erkennung (Standard): Whisper läuft direkt im Browser (transformers.js, WebAssembly).
 *    Kein Konto, kein Schlüssel; das Modell wird einmal geladen und danach vom Browser zwischengespeichert.
 *    Funktioniert gleich in Chrome, Edge, Safari und Firefox.
 * 2. Browser-Erkennung (Web Speech API) läuft in Chrome/Edge zusätzlich parallel – wer zuerst einen
 *    Namen hört, gewinnt.
 * 3. Optional ElevenLabs Scribe statt Whisper, wenn der Gastgeber einen eigenen Schlüssel hinterlegt (Taste K).
 *
 * Das Mikrofon ist nur offen, solange zugehört wird (ein dauerhaft offenes Mikrofon lässt Windows
 * die Wiedergabe leiser machen). Die Aufnahme startet synchron, damit sie in einem Klick zählt (iPhone).
 */

export interface Heard {
  texts: string[];
  /** Fehlercode, z. B. 'not-allowed', 'network', 'no-speech' */
  error?: string;
}
export interface ListenOptions {
  /** Zwischenergebnis / Status anzeigen */
  onText?: (t: string) => void;
  /** Lautstärke 0…1 */
  onLevel?: (v: number) => void;
  /** true = genug gehört, sofort aufhören */
  enough?: (texts: string[]) => boolean;
  /** Höchstdauer in ms */
  maxMs?: number;
}

type SR = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: any) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: any) => void) | null;
};
const SRClass: (new () => SR) | undefined = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

const KEY_STORE = 'samichlaus.elevenlabs';
const store = {
  get: () => {
    try { return localStorage.getItem(KEY_STORE) || ''; } catch { return ''; }
  },
  set: (v: string) => {
    try { v ? localStorage.setItem(KEY_STORE, v) : localStorage.removeItem(KEY_STORE); } catch { /* privat */ }
  },
};

export const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const canRecord = () => !!navigator.mediaDevices?.getUserMedia && !!(window.AudioContext || (window as any).webkitAudioContext);

let lang = 'de-CH';
/** laufende Zuhörer: stoppen = auswerten, abbrechen = verwerfen */
const running = new Set<{ stop: () => void; abort: () => void }>();

/* ---------------------------------------------------------------------- */
/* Eingebautes Modell (Whisper im Browser)                                 */
/* ---------------------------------------------------------------------- */
const TF_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';
const MODEL = 'onnx-community/whisper-base';
type LocalState = 'idle' | 'loading' | 'ready' | 'failed';
let localState: LocalState = 'idle';
let localProgress = 0;
let asr: Promise<any> | null = null;
const stateListeners = new Set<() => void>();
const notify = () => stateListeners.forEach((f) => f());

/** Lädt das Modell im Hintergrund (einmal); danach liegt es im Browser-Cache */
export function preloadLocal(): Promise<any> {
  if (asr) return asr;
  localState = 'loading';
  notify();
  const files = new Map<string, number>();
  asr = import(/* @vite-ignore */ TF_URL)
    .then(async (tf: any) => {
      tf.env.allowLocalModels = false;
      const p = await tf.pipeline('automatic-speech-recognition', MODEL, {
        dtype: 'q8',
        device: 'wasm',
        progress_callback: (e: any) => {
          if (e.status === 'progress' && e.file) {
            files.set(e.file, e.progress ?? 0);
            localProgress = [...files.values()].reduce((a, b) => a + b, 0) / Math.max(files.size, 1);
            notify();
          }
        },
      });
      // einmal aufwärmen, damit die erste echte Erkennung schnell ist
      await p(new Float32Array(16000), { language: 'german', task: 'transcribe' }).catch(() => {});
      localState = 'ready';
      localProgress = 100;
      notify();
      return p;
    })
    .catch((e) => {
      console.warn('Eingebaute Spracherkennung nicht verfügbar:', e);
      localState = 'failed';
      asr = null;
      notify();
      throw e;
    });
  return asr;
}

export const ear = {
  /** Welche Wege werden beim nächsten Zuhören benutzt (für die Anzeige) */
  get engines(): string[] {
    const e: string[] = [];
    if (canRecord() && store.get()) e.push('ElevenLabs');
    else if (canRecord() && localState !== 'failed') e.push(localState === 'ready' ? 'Eingebaut (bereit)' : localState === 'loading' ? `Eingebaut (lädt ${Math.round(localProgress)} %)` : 'Eingebaut');
    if (SRClass && !isIOS) e.push(`Browser (${lang})`);
    return e;
  },
  get available() {
    return this.engines.length > 0;
  },
  get localState() {
    return localState;
  },
  get lang() {
    return lang;
  },
  get hasKey() {
    return !!store.get();
  },
  setKey: store.set,
  onChange(f: () => void) {
    stateListeners.add(f);
  },

  /**
   * Hört zu – alle verfügbaren Wege gleichzeitig. Startet synchron (zählt so noch als Tipp).
   * Sobald ein Weg einen passenden Namen liefert, werden die anderen beendet.
   */
  listen(o: ListenOptions = {}): Promise<Heard> {
    const ways: Promise<Heard>[] = [];
    const all: string[] = [];
    let settled = false;
    const sub: ListenOptions = {
      ...o,
      enough: (texts) => {
        if (settled) return true;
        const ok = !!o.enough?.([...all, ...texts]);
        if (ok) {
          settled = true;
          // die anderen Wege sofort beenden
          queueMicrotask(() => running.forEach((r) => r.abort()));
        }
        return ok;
      },
    };
    if (canRecord() && (store.get() || localState !== 'failed')) ways.push(recordAndTranscribe(sub, store.get() ? 'scribe' : 'local'));
    if (SRClass && !isIOS) ways.push(browser(sub));
    if (!ways.length) return Promise.resolve({ texts: [], error: 'unsupported' });
    return new Promise((resolve) => {
      let left = ways.length;
      const errors: string[] = [];
      ways.forEach((w) =>
        w.then((r) => {
          all.push(...r.texts);
          if (r.error) errors.push(r.error);
          if (r.texts.length && o.enough?.(all) && !settled) {
            settled = true;
            running.forEach((x) => x.abort());
          }
          if (--left === 0) resolve({ texts: all, error: all.length ? undefined : pickError(errors) });
        }),
      );
    });
  },
  stop() {
    running.forEach((r) => r.stop());
  },
  abort() {
    running.forEach((r) => r.abort());
  },
};

/** wichtigster Fehler zuerst (für die Meldung) */
function pickError(errors: string[]): string {
  const order = ['not-allowed', 'service-not-allowed', 'audio-capture', 'bad-key', 'no-speech', 'model', 'network', 'aborted'];
  return order.find((e) => errors.includes(e)) ?? errors[0] ?? 'no-speech';
}

/* ---------------------------------------------------------------------- */
/* Web Speech API (Chrome/Edge)                                            */
/* ---------------------------------------------------------------------- */
function browser(o: ListenOptions, retry = true): Promise<Heard> {
  return new Promise((resolve) => {
    const rec = new SRClass!();
    rec.lang = lang;
    rec.interimResults = true;
    rec.maxAlternatives = 5;
    rec.continuous = false;
    const texts: string[] = [];
    let error: string | undefined;
    let ended = false;
    const timer = setTimeout(() => rec.stop(), o.maxMs ?? 7000);
    const handle = { stop: () => rec.stop(), abort: () => { error = 'aborted'; rec.abort(); } };
    running.add(handle);
    rec.onresult = (ev: any) => {
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const r = ev.results[i];
        o.onText?.(r[0].transcript.trim());
        if (r.isFinal) for (let a = 0; a < r.length; a++) texts.push(r[a].transcript);
        else texts.push(r[0].transcript);
      }
      if (o.enough?.(texts)) rec.stop();
    };
    rec.onerror = (ev: any) => {
      error = ev.error;
    };
    rec.onend = () => {
      if (ended) return;
      ended = true;
      clearTimeout(timer);
      running.delete(handle);
      // Manche Browser kennen «de-CH» nicht → einmal mit Hochdeutsch wiederholen
      if (retry && lang === 'de-CH' && (error === 'language-not-supported' || error === 'bad-grammar')) {
        lang = 'de-DE';
        resolve(browser(o, false));
        return;
      }
      resolve({ texts, error: texts.length ? undefined : error ?? 'no-speech' });
    };
    try {
      rec.start();
    } catch (err) {
      ended = true;
      clearTimeout(timer);
      running.delete(handle);
      resolve({ texts: [], error: (err as Error)?.name === 'NotAllowedError' ? 'not-allowed' : 'start-failed' });
    }
  });
}

/* ---------------------------------------------------------------------- */
/* Aufnahme mit Stille-Erkennung → Whisper im Browser oder ElevenLabs      */
/* ---------------------------------------------------------------------- */
interface Recording { pcm: Float32Array; rate: number }

/** nimmt auf, bis nach dem Sprechen ~0.9 s Ruhe ist; liefert rohe Samples */
function record(o: ListenOptions): Promise<Recording | { error: string }> {
  // getUserMedia sofort aufrufen, damit es im Klick passiert
  const media = navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  return new Promise((resolve) => {
    let cancelled = false;
    let finish: (() => void) | null = null;
    const handle = { stop: () => finish?.(), abort: () => { cancelled = true; finish?.(); } };
    running.add(handle);
    media.then(
      (stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          running.delete(handle);
          return resolve({ error: 'aborted' });
        }
        const AC = window.AudioContext || (window as any).webkitAudioContext;
        const ac: AudioContext = new AC();
        void ac.resume();
        const src = ac.createMediaStreamSource(stream);
        const proc = ac.createScriptProcessor(4096, 1, 1);
        const mute = ac.createGain();
        mute.gain.value = 0;
        src.connect(proc);
        proc.connect(mute).connect(ac.destination);
        const chunks: Float32Array[] = [];
        const t0 = performance.now();
        let spoke = 0;
        let lastLoud = 0;
        let noise = 0.01;
        proc.onaudioprocess = (e) => {
          const d = e.inputBuffer.getChannelData(0);
          chunks.push(new Float32Array(d));
          let sum = 0;
          for (let i = 0; i < d.length; i++) sum += d[i] * d[i];
          const rms = Math.sqrt(sum / d.length);
          o.onLevel?.(Math.min(1, rms * 12));
          const now = performance.now();
          // Grundrauschen der ersten 0.3 s merken, Sprache = deutlich lauter
          if (now - t0 < 300) noise = Math.max(noise, rms);
          if (rms > Math.max(0.02, noise * 2.5)) {
            lastLoud = now;
            spoke ||= now;
          }
          if ((spoke && now - spoke > 350 && now - lastLoud > 900) || now - t0 > (o.maxMs ?? 7000) || (!spoke && now - t0 > 5500)) finish?.();
        };
        finish = () => {
          finish = null;
          proc.onaudioprocess = null;
          src.disconnect();
          proc.disconnect();
          stream.getTracks().forEach((t) => t.stop());
          void ac.close();
          running.delete(handle);
          if (cancelled) return resolve({ error: 'aborted' });
          if (!spoke) return resolve({ error: 'no-speech' });
          const n = chunks.reduce((a, c) => a + c.length, 0);
          const pcm = new Float32Array(n);
          let off = 0;
          for (const c of chunks) { pcm.set(c, off); off += c.length; }
          resolve({ pcm, rate: ac.sampleRate });
        };
      },
      (err) => {
        running.delete(handle);
        resolve({ error: err?.name === 'NotAllowedError' ? 'not-allowed' : 'audio-capture' });
      },
    );
  });
}

/** auf 16 kHz umrechnen (Whisper erwartet 16 kHz Mono) */
async function to16k(r: Recording): Promise<Float32Array> {
  if (r.rate === 16000) return r.pcm;
  const len = Math.ceil((r.pcm.length * 16000) / r.rate);
  const OAC = window.OfflineAudioContext || (window as any).webkitOfflineAudioContext;
  const off: OfflineAudioContext = new OAC(1, len, 16000);
  const buf = off.createBuffer(1, r.pcm.length, r.rate);
  buf.copyToChannel(r.pcm as Float32Array<ArrayBuffer>, 0);
  const s = off.createBufferSource();
  s.buffer = buf;
  s.connect(off.destination);
  s.start();
  return (await off.startRendering()).getChannelData(0);
}

async function recordAndTranscribe(o: ListenOptions, how: 'local' | 'scribe'): Promise<Heard> {
  if (how === 'local' && localState === 'idle') void preloadLocal().catch(() => {});
  const rec = await record(o);
  if ('error' in rec) return { texts: [], error: rec.error };
  o.onText?.('…');
  const pcm = await to16k(rec);
  if (how === 'scribe') return scribe(pcm);
  try {
    const p = await preloadLocal();
    const out = await p(pcm, { language: 'german', task: 'transcribe' });
    const text = String(out?.text ?? '').trim();
    if (text) o.onText?.(text);
    if (text) o.enough?.([text]);
    return text ? { texts: [text] } : { texts: [], error: 'no-speech' };
  } catch {
    return { texts: [], error: 'model' };
  }
}

/** 16-kHz-Samples als WAV-Datei */
function wav(pcm: Float32Array): Blob {
  const b = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const w = (o: number, s: string) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); b.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
  b.setUint32(24, 16000, true); b.setUint32(28, 32000, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true);
  w(36, 'data'); b.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
  return new Blob([b], { type: 'audio/wav' });
}

async function scribe(pcm: Float32Array): Promise<Heard> {
  for (const model of ['scribe_v2', 'scribe_v1']) {
    const fd = new FormData();
    fd.append('model_id', model);
    fd.append('file', wav(pcm), 'name.wav');
    fd.append('tag_audio_events', 'false');
    try {
      const res = await fetch('https://api.elevenlabs.io/v1/speech-to-text', { method: 'POST', headers: { 'xi-api-key': store.get() }, body: fd });
      if (res.status === 401 || res.status === 403) return { texts: [], error: 'bad-key' };
      if (!res.ok) continue;
      const j = await res.json();
      const text = String(j.text ?? '').trim();
      return text ? { texts: [text] } : { texts: [], error: 'no-speech' };
    } catch {
      return { texts: [], error: 'network' };
    }
  }
  return { texts: [], error: 'network' };
}

/* ---------------------------------------------------------------------- */
/* Mikrofon-Freigabe früh holen (beim Klick auf «Anrufen»)                */
/* ---------------------------------------------------------------------- */
let primed = false;
/** Fragt die Mikrofon-Erlaubnis schon beim Wählen ab; das Mikrofon wird sofort wieder geschlossen. */
export function primeMic(): Promise<'ok' | 'denied' | 'skip'> {
  if (primed || isIOS || !navigator.mediaDevices?.getUserMedia) return Promise.resolve('skip');
  primed = true;
  return navigator.mediaDevices.getUserMedia({ audio: true }).then(
    (s) => {
      s.getTracks().forEach((t) => t.stop());
      return 'ok' as const;
    },
    (e) => {
      primed = false;
      return e?.name === 'NotAllowedError' ? ('denied' as const) : ('skip' as const);
    },
  );
}

/** Verständliche Meldung für einen Fehlercode */
export function explain(error: string | undefined): string {
  switch (error) {
    case 'not-allowed':
      return isIOS ? 'Mikrofon gesperrt – tippe aufs 🎙️ und erlaube es' : 'Mikrofon gesperrt – erlaube es oben in der Adressleiste';
    case 'service-not-allowed':
      return 'Spracherkennung ist hier gesperrt';
    case 'network':
      return 'Keine Verbindung zur Spracherkennung';
    case 'model':
      return 'Spracherkennung konnte nicht laden';
    case 'audio-capture':
      return 'Kein Mikrofon gefunden';
    case 'bad-key':
      return 'ElevenLabs-Schlüssel ungültig (Taste K)';
    case 'unsupported':
      return 'Dieser Browser kann nicht zuhören';
    case 'no-speech':
      return 'Ich habe nichts gehört';
    default:
      return 'Nicht verstanden';
  }
}

/** Fehler, bei denen nochmaliges automatisches Zuhören nichts bringt */
export const isFatal = (e?: string) => !!e && ['service-not-allowed', 'audio-capture', 'bad-key', 'unsupported', 'model'].includes(e);
