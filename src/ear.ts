/**
 * «Ohr» des Samichlaus: hört den Namen des Anrufers.
 *
 * Zwei Wege:
 *  1. Web Speech API des Browsers (Chrome, Edge, Safari) – Standard, kein Schlüssel nötig.
 *  2. ElevenLabs Scribe – nur wenn der Gastgeber einen eigenen Schlüssel hinterlegt (Taste K).
 *     Funktioniert in jedem Browser mit Mikrofon (auch Firefox) und versteht Akzente besser.
 *
 * Wichtig für Safari/iPhone: Die Erkennung muss direkt in einem Tipp/Klick gestartet werden.
 * Darum startet listen() die Aufnahme synchron (vor jedem await).
 */

export interface Heard {
  texts: string[];
  /** Fehlercode der Erkennung, z. B. 'not-allowed', 'network', 'no-speech' */
  error?: string;
}
export interface ListenOptions {
  /** Zwischenergebnis anzeigen */
  onText?: (t: string) => void;
  /** Lautstärke 0…1 (nur Scribe) */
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

let lang = 'de-CH';
let stopCurrent: (() => void) | null = null;
let abortCurrent: (() => void) | null = null;

export const ear = {
  get engine(): 'scribe' | 'browser' | 'none' {
    if (store.get() && !!navigator.mediaDevices && 'MediaRecorder' in window) return 'scribe';
    return SRClass ? 'browser' : 'none';
  },
  get available() {
    return this.engine !== 'none';
  },
  get lang() {
    return lang;
  },
  get hasKey() {
    return !!store.get();
  },
  setKey: store.set,

  /** Startet sofort (synchron) – darum direkt aus einem Klick aufrufen, wo möglich */
  listen(o: ListenOptions = {}): Promise<Heard> {
    const e = this.engine;
    if (e === 'scribe') return scribe(o);
    if (e === 'browser') return browser(o);
    return Promise.resolve({ texts: [], error: 'unsupported' });
  },
  stop() {
    stopCurrent?.();
  },
  abort() {
    abortCurrent?.();
  },
};

/* ---------------------------------------------------------------------- */
/* 1. Web Speech API                                                       */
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
    stopCurrent = () => rec.stop();
    abortCurrent = () => { error = 'aborted'; rec.abort(); };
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
      stopCurrent = abortCurrent = null;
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
      stopCurrent = abortCurrent = null;
      resolve({ texts: [], error: (err as Error)?.name === 'NotAllowedError' ? 'not-allowed' : 'start-failed' });
    }
  });
}

/* ---------------------------------------------------------------------- */
/* 2. ElevenLabs Scribe (aufnehmen → hochladen → Text)                    */
/* ---------------------------------------------------------------------- */
function scribe(o: ListenOptions): Promise<Heard> {
  // getUserMedia sofort aufrufen, damit es im Klick passiert
  const media = navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  return new Promise<Heard>((resolve) => {
    let cancelled = false;
    let finish: (() => void) | null = null;
    stopCurrent = () => finish?.();
    abortCurrent = () => { cancelled = true; finish?.(); };
    media.then(
      (stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return resolve({ texts: [], error: 'aborted' });
        }
        const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', ''].find((m) => !m || MediaRecorder.isTypeSupported(m))!;
        const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
        const chunks: Blob[] = [];
        mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);

        // Einfache Sprach-Erkennung: aufhören nach 1 s Stille (sobald gesprochen wurde)
        const ac = new AudioContext();
        const an = ac.createAnalyser();
        an.fftSize = 1024;
        ac.createMediaStreamSource(stream).connect(an);
        const buf = new Float32Array(an.fftSize);
        const t0 = performance.now();
        let spoke = 0;
        let lastLoud = 0;
        let raf = 0;
        const loop = () => {
          an.getFloatTimeDomainData(buf);
          let sum = 0;
          for (const v of buf) sum += v * v;
          const rms = Math.sqrt(sum / buf.length);
          o.onLevel?.(Math.min(1, rms * 12));
          const now = performance.now();
          if (rms > 0.035) { lastLoud = now; spoke ||= now; }
          const quietFor = now - lastLoud;
          if ((spoke && now - spoke > 400 && quietFor > 1000) || now - t0 > (o.maxMs ?? 7000) || (!spoke && now - t0 > 5000)) finish?.();
          else raf = requestAnimationFrame(loop);
        };
        finish = () => {
          finish = null;
          cancelAnimationFrame(raf);
          if (mr.state !== 'inactive') mr.stop();
        };
        mr.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          void ac.close();
          stopCurrent = abortCurrent = null;
          if (cancelled) return resolve({ texts: [], error: 'aborted' });
          if (!spoke) return resolve({ texts: [], error: 'no-speech' });
          o.onText?.('…');
          resolve(await transcribe(new Blob(chunks, { type: mr.mimeType || 'audio/webm' })));
        };
        mr.start(250);
        loop();
      },
      (err) => {
        stopCurrent = abortCurrent = null;
        resolve({ texts: [], error: err?.name === 'NotAllowedError' ? 'not-allowed' : 'audio-capture' });
      },
    );
  });
}

async function transcribe(blob: Blob): Promise<Heard> {
  const ext = blob.type.includes('mp4') ? 'm4a' : 'webm';
  for (const model of ['scribe_v2', 'scribe_v1']) {
    const fd = new FormData();
    fd.append('model_id', model);
    fd.append('file', blob, `name.${ext}`);
    fd.append('tag_audio_events', 'false');
    try {
      const res = await fetch('https://api.elevenlabs.io/v1/speech-to-text', { method: 'POST', headers: { 'xi-api-key': store.get() }, body: fd });
      if (res.status === 401 || res.status === 403) return { texts: [], error: 'bad-key' };
      if (!res.ok) continue; // anderes Modell probieren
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
/**
 * Fragt die Mikrofon-Erlaubnis schon beim Wählen ab, damit die Abfrage nicht mitten in
 * die Frage «Wie heisst du?» fällt. Das Mikrofon wird sofort wieder geschlossen
 * (ein offenes Mikrofon lässt Windows die Wiedergabe leiser machen).
 * Auf dem iPhone nicht nötig (Safari fragt beim Start der Erkennung selbst).
 */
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
      return isIOS ? 'Diktieren ist aus (Einstellungen › Allgemein › Tastatur › Diktieren)' : 'Spracherkennung ist hier gesperrt';
    case 'network':
      return 'Spracherkennung offline – Chrome oder Edge mit Internet nötig';
    case 'audio-capture':
      return 'Kein Mikrofon gefunden';
    case 'bad-key':
      return 'ElevenLabs-Schlüssel ungültig (Taste K)';
    case 'unsupported':
      return 'Dieser Browser hört nicht zu – Chrome, Edge oder Safari nutzen';
    case 'no-speech':
      return 'Ich habe nichts gehört';
    default:
      return 'Nicht verstanden';
  }
}

/** Fehler, bei denen nochmaliges automatisches Zuhören nichts bringt */
export const isFatal = (e?: string) => !!e && ['service-not-allowed', 'network', 'audio-capture', 'bad-key', 'unsupported'].includes(e);
