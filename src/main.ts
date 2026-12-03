import './styles.css';
import show from './show.json';
import { matchName } from './names';
import { ear, primeMic, explain, isFatal, preloadLocal } from './ear';
import * as sfx from './sfx';

/* ======================================================================
   Daten
   ====================================================================== */
type Cue = [number, number, string];
interface Line {
  audio: string;
  text: string;
  cues?: Cue[];
  /** lippensynchroner Clip (mit Ton) – wenn vorhanden, spricht der Samichlaus sichtbar mit */
  video?: string;
  /** Szenen zur Geschichte: ab Sekunde «at» für «dur» Sekunden eingeblendet */
  scenes?: SceneCue[];
  /** Buch-Modus [von, bis]: dazwischen bleibt die Kamera im goldenen Buch (Bilder, sonst der gesprochene Satz als Buchseite) */
  book?: [number, number];
}
interface SceneCue {
  at: number;
  dur: number;
  /** still = Bild mit Kamerafahrt, clip = kurzer Film, page = Titelseite im goldenen Buch */
  kind: 'still' | 'clip' | 'page' | 'text';
  src?: string;
  kicker?: string;
  title?: string;
  sub?: string;
}
interface Person extends Line {
  id: string;
  name: string;
  names: string[];
  title: string;
}
const people = show.people as Person[];
const lines = show.lines as Record<'greet' | 'found' | 'retry' | 'notfound' | 'bye', Line>;
const closing = show.closing as Line;

/* ======================================================================
   Elemente
   ====================================================================== */
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const body = document.body;
const stage = $('stage');
const desk = $('desk');
const deskImg = $<HTMLImageElement>('deskImg');
const globe = $<HTMLButtonElement>('globe');
const globeImg = globe.querySelector('.globe-img') as HTMLElement;
const globeSnow = $<HTMLCanvasElement>('globeSnow');
const deskSnow = $<HTMLCanvasElement>('deskSnow');
const introVideo = $<HTMLVideoElement>('introVideo');
const room = $('room');
const idleVideo = $<HTMLVideoElement>('idleVideo');
const talkVideo = $<HTMLVideoElement>('talkVideo');
const lips = [$<HTMLVideoElement>('lipA'), $<HTMLVideoElement>('lipB')];
const cutaway = $('cutaway');
const cutImg = $<HTMLImageElement>('cutImg');
const cutVid = $<HTMLVideoElement>('cutVid');
const pageKicker = $('pageKicker');
const pageTitle = $('pageTitle');
const pageSub = $('pageSub');
const readText = $('readText');
const page = cutaway.querySelector<HTMLElement>('.page')!;
const glow = $('glow');
const caption = $('caption');
const phone = $('phone');
const phoneState = $('phoneState');
const phoneTimer = $('phoneTimer');
const listenBox = $('listen');
const listenText = $('listenText');
const micBtn = $<HTMLButtonElement>('micBtn');
const namesBox = $('names');
const fade = $('fade');
const loading = $('loading');
const help = $('help');
const engineInfo = $('engineInfo');
const micTestOut = $('micTestOut');

const voice = new Audio();
voice.preload = 'auto';
// Die Stimme kann separat kommen oder schon im Intro-Video gemischt sein (voice leer)
const introVoice = new Audio(show.intro.voice || undefined);
introVoice.preload = 'auto';

/* ======================================================================
   Szenen
   ====================================================================== */
type Scene = 'desk' | 'intro' | 'room';
let scene: Scene = 'desk';
function setScene(s: Scene) {
  scene = s;
  body.dataset.scene = s;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

/* ---------- Szene 1: Schreibtisch mit dunkler Schneekugel ---------- */
const G = show.desk.globe;
stage.style.setProperty('--gx', String(G.x));
stage.style.setProperty('--gy', String(G.y));
stage.style.setProperty('--gr', String(G.r));
deskImg.src = show.desk.image;
globeImg.style.backgroundImage = `url("${show.desk.image}")`;
deskImg.addEventListener('load', () => loading.classList.add('done'));
setTimeout(() => loading.classList.add('done'), 5000);

function layoutGlobe() {
  // Der Bildausschnitt in der Kugel muss genau auf dem Hintergrundbild liegen
  const W = stage.clientWidth;
  const H = stage.clientHeight;
  const R = G.r * W;
  globeImg.style.backgroundSize = `${W}px ${H}px`;
  globeImg.style.backgroundPosition = `${-(G.x * W - R)}px ${-(G.y * H - R)}px`;
  for (const c of [globeSnow, deskSnow]) {
    c.width = Math.max(1, Math.round(c.offsetWidth));
    c.height = Math.max(1, Math.round(c.offsetHeight));
  }
}
addEventListener('resize', layoutGlobe);
layoutGlobe();

/* Schnee: draussen leise, in der Kugel beim Schütteln ein Wirbel */
interface Flake { x: number; y: number; vx: number; vy: number; r: number }
const outside: Flake[] = Array.from({ length: 140 }, () => ({ x: Math.random(), y: Math.random(), vx: 0, vy: 0.0006 + Math.random() * 0.0012, r: 0.6 + Math.random() * 1.8 }));
const inside: Flake[] = Array.from({ length: 110 }, () => ({ x: 0.2 + Math.random() * 0.6, y: 0.75 + Math.random() * 0.15, vx: 0, vy: 0, r: 0.6 + Math.random() * 1.6 }));
let swirlUntil = 0;
function snowFrame(now: number) {
  requestAnimationFrame(snowFrame);
  if (scene !== 'desk') return;
  const dc = deskSnow.getContext('2d')!;
  dc.clearRect(0, 0, deskSnow.width, deskSnow.height);
  dc.fillStyle = 'rgba(255,255,255,0.7)';
  for (const f of outside) {
    f.y += f.vy;
    f.x += Math.sin(now / 1500 + f.r * 9) * 0.0003;
    if (f.y > 1) { f.y = 0; f.x = Math.random(); }
    dc.beginPath();
    dc.arc(f.x * deskSnow.width, f.y * deskSnow.height, f.r, 0, 6.283);
    dc.fill();
  }
  const gc = globeSnow.getContext('2d')!;
  const w = globeSnow.width;
  const h = globeSnow.height;
  gc.clearRect(0, 0, w, h);
  const swirling = now < swirlUntil;
  gc.fillStyle = 'rgba(255,255,255,0.92)';
  gc.globalAlpha = globe.classList.contains('lit') ? 0.95 : 0.35;
  for (const f of inside) {
    if (swirling) {
      const dx = f.x - 0.5;
      const dy = f.y - 0.5;
      f.vx += -dy * 0.003 + (Math.random() - 0.5) * 0.004;
      f.vy += dx * 0.003 + (Math.random() - 0.5) * 0.004;
    } else {
      f.vy += 0.00003;
      f.vx += Math.sin(now / 900 + f.r * 7) * 0.00002;
    }
    f.vx *= 0.97;
    f.vy *= 0.97;
    f.x += f.vx;
    f.y += f.vy;
    const dx = f.x - 0.5;
    const dy = f.y - 0.5;
    const d = Math.hypot(dx, dy);
    if (d > 0.44) { f.x = 0.5 + (dx / d) * 0.44; f.y = 0.5 + (dy / d) * 0.44; f.vx *= -0.3; f.vy *= -0.3; }
    gc.beginPath();
    gc.arc(f.x * w, f.y * h, f.r * (w / 300), 0, 6.283);
    gc.fill();
  }
}
requestAnimationFrame(snowFrame);

function sparkles(n: number) {
  for (let i = 0; i < n; i++) {
    const s = document.createElement('span');
    s.className = 'sparkle';
    const a = Math.random() * Math.PI * 2;
    const r0 = 20 + Math.random() * 25;
    const r1 = r0 + 10 + Math.random() * 25;
    s.style.left = `${50 + Math.cos(a) * r0}%`;
    s.style.top = `${50 + Math.sin(a) * r0}%`;
    s.style.setProperty('--dx', `${Math.cos(a) * (r1 - r0)}px`);
    s.style.setProperty('--dy', `${Math.sin(a) * (r1 - r0) - 20}px`);
    s.style.animationDelay = `${Math.random() * 0.7}s`;
    globe.appendChild(s);
    setTimeout(() => s.remove(), 2200);
  }
}

let shaking = false;
globe.addEventListener('click', () => void shakeGlobe());
async function shakeGlobe() {
  if (scene !== 'desk' || shaking) return;
  shaking = true;
  body.classList.add('shaking');
  sfx.unlockAudio();
  sfx.shake();
  inside.forEach((f) => { f.vx = (Math.random() - 0.5) * 0.035; f.vy = -Math.random() * 0.035; });
  swirlUntil = performance.now() + 1900;
  desk.classList.remove('shake');
  void desk.offsetWidth;
  desk.classList.add('shake');
  globe.classList.add('lit');
  sparkles(16);
  // Video im Klick einmal anwerfen (iPhone erlaubt sonst später keinen Ton)
  introVideo.muted = true;
  introVideo.currentTime = 0;
  introVideo.play().then(() => { if (scene === 'desk') introVideo.pause(); }, () => {});
  // iPhone: auch die Stuben-Videos im Tipp einmal anwerfen, sonst bleiben sie später schwarz
  for (const v of [idleVideo, talkVideo]) {
    v.muted = true;
    v.play().then(() => { if (scene !== 'room') v.pause(); }, () => {});
  }
  await sleep(1500);
  if (scene !== 'desk') return;
  // Licht zurücknehmen, damit das Bild genau ins erste Filmbild übergeht
  globe.classList.add('settled');
  await sleep(350);
  if (scene === 'desk') startIntro();
}

/* ---------- Szene 2: Intro-Film ---------- */
introVideo.src = show.intro.video;
// Wohin die Kamera am Ende «hineinfährt» (die leuchtende Haustür)
const exitAt = (show.intro as { exit?: number[] }).exit;
if (exitAt) {
  stage.style.setProperty('--ex', `${exitAt[0] * 100}%`);
  stage.style.setProperty('--ey', `${exitAt[1] * 100}%`);
}
function startIntro() {
  setScene('intro');
  body.classList.remove('rolling');
  introVideo.classList.remove('exit');
  introVideo.pause();
  introVideo.currentTime = 0;
  introVideo.muted = false;
  introVideo.volume = show.intro.videoVolume;
  // Erst einblenden, wenn das erste Bild wirklich gezeigt wird – kein schwarzes Blitzen
  const roll = () => body.classList.add('rolling');
  const v = introVideo as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => void };
  if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(roll);
  else introVideo.addEventListener('playing', () => setTimeout(roll, 60), { once: true });
  setTimeout(roll, 1500);
  // startet der Film nicht (iPhone im Stromsparmodus, langsames Netz) → nach 5 s direkt in die Stube
  let started = false;
  introVideo.addEventListener('playing', () => (started = true), { once: true });
  setTimeout(() => { if (scene === 'intro' && !started && introVideo.currentTime < 0.3) void enterRoom(); }, 5000);
  void introVideo.play().catch(() => {
    // Ton blockiert → stumm weiter, Stimme kommt trotzdem
    introVideo.muted = true;
    void introVideo.play().catch(() => {});
  });
  introVoice.currentTime = 0;
  if (show.intro.voice) setTimeout(() => { if (scene === 'intro') void introVoice.play().catch(() => {}); }, show.intro.voiceDelay * 1000);
}
// Erst in die Stube, wenn auch der letzte Satz fertig ist
introVideo.addEventListener('ended', () => {
  if (scene !== 'intro') return;
  if (show.intro.voice && !introVoice.paused && !introVoice.ended) introVoice.onended = () => void enterRoom();
  else void enterRoom();
});
$('skipIntro').addEventListener('click', () => void enterRoom());

/* ---------- Szene 3: Stube ---------- */
idleVideo.src = show.room.idle;
talkVideo.src = show.room.talk;
idleVideo.poster = talkVideo.poster = show.room.poster;
// Standbild der Stube als Hintergrund – falls ein Video (iPhone) nicht startet, ist es nie schwarz
room.style.backgroundImage = `url("${show.room.poster}")`;
let entering = false;
async function enterRoom() {
  if (scene === 'room' || entering) return;
  entering = true;
  // noch im Tipp (Überspringen): Stuben-Videos sofort anwerfen – das iPhone erlaubt es nur jetzt
  void idleVideo.play().catch(() => {});
  void talkVideo.play().catch(() => {});
  introVoice.onended = null;
  introVoice.pause();
  if (scene === 'intro') {
    // Kamera fährt zur Tür hinein, warmes Licht füllt das Bild
    introVideo.classList.add('exit');
    glow.classList.add('on');
    await sleep(1000);
  } else {
    fade.classList.add('on');
    await sleep(700);
  }
  introVideo.pause();
  room.classList.add('arrive');
  body.classList.add('arriving');
  setScene('room');
  void idleVideo.play().catch(() => {});
  void talkVideo.play().catch(() => {});
  await frame();
  room.classList.remove('arrive');
  glow.classList.remove('on');
  fade.classList.remove('on');
  await sleep(1300);
  body.classList.remove('arriving', 'rolling', 'shaking');
  introVideo.classList.remove('exit');
  entering = false;
}
function talking(on: boolean) {
  body.classList.toggle('talking', on);
  talkVideo.classList.toggle('on', on);
}

/* ======================================================================
   Sprechen mit Untertiteln
   ====================================================================== */
let gen = 0;
class Aborted extends Error {}
const check = (tok: number) => {
  if (tok !== gen) throw new Aborted();
};

let shownCue = '';
function showCaption(t: string) {
  if (t === shownCue) return;
  shownCue = t;
  caption.textContent = '';
  if (!t) return;
  const s = document.createElement('span');
  s.textContent = t;
  caption.appendChild(s);
}

/* Lippensynchrone Clips: zwei Player wechseln sich ab – einer spielt, der andere lädt schon den nächsten */
let activeLip: HTMLVideoElement | null = null;
let lipZ = 1;
const absUrl = (u: string) => new URL(u, location.href).href;
function lipFor(url: string) {
  const ready = lips.find((v) => v.src === absUrl(url));
  if (ready) return ready;
  const free = lips.find((v) => v !== activeLip) ?? lips[0];
  free.src = url;
  return free;
}
function preloadLine(line?: Line) {
  if (!line?.video || lips.some((v) => v.src === absUrl(line.video!))) return;
  const free = lips.find((v) => v !== activeLip);
  if (free) {
    free.src = line.video;
    free.load();
  }
}
/** Im Klick aufrufen: schaltet die Player für Ton frei (iPhone) und lädt die ersten Clips vor */
function primeLips(first?: Line, second?: Line) {
  [first, second].forEach((l, i) => l?.video && !lips[i].src.endsWith(l.video) && (lips[i].src = l.video));
  for (const v of lips) {
    if (!v.src) continue;
    v.muted = true;
    v.play().then(() => { if (v !== activeLip) v.pause(); }, () => {});
  }
}

/* ---------- Szenen zur Geschichte ---------- */
let shownScene: SceneCue | null = null;
const preloaded = new Set<string>();
function preloadScene(sc: SceneCue) {
  if (!sc.src || preloaded.has(sc.src)) return;
  preloaded.add(sc.src);
  if (sc.kind === 'still') {
    const im = new Image();
    im.src = sc.src;
  } else if (!shownScene || shownScene.kind !== 'clip') {
    cutVid.src = sc.src;
    cutVid.load();
  }
}
/** Buchseite mit dem gerade gesprochenen Satz */
const TEXT_PAGE: SceneCue = { at: 0, dur: 0, kind: 'text' };
let readNow = '';
function setReading(text: string) {
  if (!text || text === readNow) return;
  readNow = text;
  const sp = document.createElement('span');
  sp.textContent = text;
  readText.replaceChildren(sp);
  readText.style.fontSize = text.length > 170 ? '2.5vw' : text.length > 110 ? '2.9vw' : text.length > 60 ? '3.4vw' : '3.9vw';
  readText.classList.remove('in');
  void readText.offsetWidth;
  readText.classList.add('in');
}
function showScene(sc: SceneCue | null) {
  if (sc === shownScene) return;
  const wasOn = !!shownScene;
  shownScene = sc;
  body.classList.toggle('reading', sc === TEXT_PAGE);
  if (!sc) {
    // Seite blendet aus, danach fährt die Kamera aus dem Buch zurück zum Samichlaus
    cutaway.classList.remove('on');
    room.classList.remove('book');
    readNow = '';
    setTimeout(() => { if (!shownScene) cutVid.pause(); }, 900);
    return;
  }
  // Kamera fährt ins goldene Buch, die Seite blendet darin auf
  room.classList.add('book');
  cutaway.dataset.kind = sc.kind;
  cutaway.style.setProperty('--dur', `${sc.dur + 1}s`);
  // jede Szene fährt in eine andere Richtung
  const k = Math.round(sc.at) % 4;
  cutaway.style.setProperty('--kx', ['-2.5%', '2.5%', '-1.5%', '2%'][k]);
  cutaway.style.setProperty('--ky', ['-1.5%', '-2%', '1.5%', '1%'][k]);
  if (sc.kind === 'page') {
    pageKicker.textContent = sc.kicker ?? '';
    pageTitle.textContent = sc.title ?? '';
    pageSub.textContent = sc.sub ?? '';
  } else if (sc.kind === 'still') cutImg.src = sc.src!;
  else {
    if (!cutVid.src.endsWith(sc.src!)) cutVid.src = sc.src!;
    cutVid.currentTime = 0;
    void cutVid.play().catch(() => {});
  }
  if (sc.kind === 'text') readNow = '';
  if (wasOn) {
    // schon im Buch: nur umblättern
    page.classList.remove('flip');
    void page.offsetWidth;
    page.classList.add('flip');
    cutaway.classList.remove('anim');
    void cutaway.offsetWidth;
    cutaway.classList.add('anim', 'on');
    return;
  }
  // Animation neu starten
  cutaway.classList.remove('on', 'anim');
  void cutaway.offsetWidth;
  cutaway.classList.add('on', 'anim');
}
function sceneTick(line: Line, t: number, said = '') {
  const inBook = !!line.book && t >= line.book[0] && t < line.book[1];
  if (!line.scenes?.length && !inBook) return;
  const sc = line.scenes?.find((x) => t >= x.at && t < x.at + x.dur) ?? (inBook ? TEXT_PAGE : null);
  showScene(sc);
  if (sc === TEXT_PAGE) setReading(said);
  const next = line.scenes?.find((x) => x.at > t && x.at - t < 6);
  if (next) preloadScene(next);
}

/* ---------- UBS-Schlüssel auf der Mütze: folgt dem Kopf (Spur aus show.hat, 8 Werte/s) ---------- */
const hatTracks = (show as unknown as { hat?: Record<string, [number, string][]> }).hat ?? {};
const A64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const embHat = $('embHat');
/** Lage des Emblems im Ruhebild (Prozent der Bildbreite/-höhe) */
const HAT = { x: 45.8, y: 26.2 };
function hatOffset(v: HTMLVideoElement): [number, number] | null {
  const segs = hatTracks[(v.currentSrc || v.src).split('/').pop()!.slice(0, 8)];
  if (!segs) return null;
  for (const [t0, s] of segs) {
    const n = s.length / 2;
    const f = (v.currentTime - t0) * 8;
    if (f < 0 || f > n - 1) continue;
    const i = Math.floor(f);
    const a = f - i;
    const j = Math.min(i + 1, n - 1);
    const g = (k: number, o: number) => (A64.indexOf(s[2 * k + o]) - 32) * 0.12;
    return [g(i, 0) * (1 - a) + g(j, 0) * a, g(i, 1) * (1 - a) + g(j, 1) * a];
  }
  return null;
}
function hatLoop() {
  requestAnimationFrame(hatLoop);
  const v = activeLip?.classList.contains('on') ? activeLip : talkVideo.classList.contains('on') ? talkVideo : idleVideo;
  const d = scene === 'room' && !room.classList.contains('book') ? hatOffset(v) : null;
  if (!d) return void embHat.classList.remove('on');
  embHat.style.left = `${HAT.x + d[0]}%`;
  embHat.style.top = `${HAT.y + d[1]}%`;
  embHat.classList.add('on');
}
requestAnimationFrame(hatLoop);

class NoClip extends Error {}
let stopSay: (() => void) | null = null;
let currentMedia: HTMLMediaElement = voice;
function playLine(line: Line, tok: number, next: Line | undefined, useClip: boolean): Promise<void> {
  stopSay?.();
  return new Promise((resolve, reject) => {
    const vid = useClip && line.video ? lipFor(line.video) : null;
    const media: HTMLMediaElement = vid ?? voice;
    currentMedia = media;
    if (!vid) voice.src = line.audio;
    media.currentTime = 0;
    media.muted = false;
    let raf = 0;
    let finished = false;
    const cleanup = () => {
      finished = true;
      if (stopSay === stop) stopSay = null;
      cancelAnimationFrame(raf);
      media.onended = media.onerror = null;
      if (vid) {
        vid.classList.remove('on');
        if (activeLip === vid) activeLip = null;
        body.classList.remove('talking');
      } else talking(false);
      showCaption('');
      showScene(null);
    };
    const done = (ok: boolean) => {
      if (finished) return;
      cleanup();
      ok ? resolve() : reject(new Aborted());
    };
    const stop = () => {
      media.pause();
      done(false);
    };
    stopSay = stop;
    const tick = () => {
      if (tok !== gen) return stop();
      const t = media.currentTime;
      let said = line.text;
      if (line.cues?.length) {
        const cue = line.cues.find(([s, e]) => t >= s - 0.05 && t <= e + 0.35);
        said = cue ? cue[2] : '';
      }
      sceneTick(line, t, said);
      showCaption(said);
      raf = requestAnimationFrame(tick);
    };
    media.onended = () => done(true);
    media.onerror = () => (vid ? fail() : done(true));
    // Clip lädt nicht oder darf nicht starten → mit der reinen Tonspur weiter
    const fail = () => {
      if (finished) return;
      media.pause();
      cleanup();
      reject(new NoClip());
    };
    if (vid) {
      activeLip = vid;
      vid.style.zIndex = String(++lipZ);
      vid.classList.add('on');
      body.classList.add('talking');
    } else talking(true);
    media.play().then(
      () => {
        tick();
        preloadLine(next);
      },
      () => (vid ? fail() : done(true)),
    );
  });
}
/** Spricht eine Zeile – mit lippensynchronem Clip, sonst mit Ton und Sprech-Schleife */
async function say(line: Line, tok: number, next?: Line): Promise<void> {
  try {
    return await playLine(line, tok, next, true);
  } catch (e) {
    if (!(e instanceof NoClip)) throw e;
    check(tok);
    return playLine(line, tok, next, false);
  }
}

/* ======================================================================
   Anruf: klingeln → «Wie heisst du?» → zuhören → Geschichte
   ====================================================================== */
let pick: ((p: Person) => void) | null = null;
let micTap: (() => void) | null = null;
let cancelAsk: (() => void) | null = null;

namesBox.innerHTML = people.map((p) => `<button data-id="${p.id}">${p.name}</button>`).join('');
namesBox.addEventListener('click', (e) => {
  const id = (e.target as HTMLElement).closest('button')?.dataset.id;
  const p = people.find((x) => x.id === id);
  if (p && pick) pick(p);
});
// Tippen und sprechen: startet die Erkennung direkt im Tipp (nötig auf dem iPhone)
micBtn.addEventListener('click', () => micTap?.());

type ListenState = 'listening' | 'idle' | 'busy';
function setListen(state: ListenState, text: string) {
  listenBox.hidden = false;
  listenBox.dataset.state = state;
  listenText.textContent = text;
  micBtn.disabled = state !== 'idle';
  if (state !== 'listening') listenBox.style.removeProperty('--lvl');
}

const findPerson = (texts: string[]) => {
  const id = matchName(texts, people);
  return people.find((p) => p.id === id) ?? null;
};

/** Hört zu, bis ein Name erkannt oder angetippt wird */
function askName(tok: number): Promise<Person> {
  return new Promise((resolve, reject) => {
    let misses = 0;
    let busy = false;
    let finished = false;
    const finish = (p: Person | null) => {
      if (finished) return;
      finished = true;
      pick = micTap = cancelAsk = null;
      ear.abort();
      namesBox.hidden = true;
      listenBox.hidden = true;
      body.classList.remove('asking');
      p ? resolve(p) : reject(new Aborted());
    };
    pick = (p) => finish(p);
    cancelAsk = () => finish(null);
    namesBox.hidden = false;
    body.classList.add('asking');

    const round = () => {
      if (busy || finished) return;
      if (!ear.available) return setListen('busy', `${explain('unsupported')} – tippe deinen Namen an`);
      busy = true;
      setListen('listening', 'Ich höre zu … sag deinen Namen');
      // listen() startet synchron – zählt also noch als Tipp, wenn round() aus einem Klick kommt
      ear
        .listen({
          onText: (t) => t && (listenText.textContent = t === '…' ? 'Moment … ich schaue im goldenen Buch nach' : `«${t}»`),
          onLevel: (v) => listenBox.style.setProperty('--lvl', v.toFixed(2)),
          enough: (texts) => !!findPerson(texts),
        })
        .then(async (r) => {
          busy = false;
          if (finished) return;
          if (tok !== gen) return finish(null);
          const person = findPerson(r.texts);
          if (person) return finish(person);
          if (r.error === 'aborted') return;
          if (isFatal(r.error)) return setListen('idle', `${explain(r.error)} – tippe deinen Namen an`);
          // Ohne Tipp darf der Browser nicht zuhören (iPhone) → auf den Mikrofon-Knopf warten
          if (r.error === 'not-allowed' || r.error === 'start-failed') return setListen('idle', explain(r.error) === 'Nicht verstanden' ? 'Tippe aufs 🎙️ und sag deinen Namen' : explain(r.error));
          misses++;
          const heard = r.texts.at(-1)?.trim();
          setListen('busy', heard ? `«${heard}»` : explain(r.error));
          try {
            await say(misses === 1 ? lines.retry : lines.notfound, tok);
          } catch {
            if (!finished && tok !== gen) finish(null);
            return;
          }
          if (finished) return;
          if (misses === 1) round();
          else setListen('idle', 'Tippe aufs 🎙️ und sag deinen Namen – oder tippe ihn an');
        });
    };
    micTap = round;
    round();
  });
}

let timerId = 0;
function startTimer() {
  const t0 = Date.now();
  clearInterval(timerId);
  timerId = window.setInterval(() => {
    const s = Math.floor((Date.now() - t0) / 1000);
    phoneTimer.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }, 500);
}

let inCall = false;
async function call(preset?: Person | Line) {
  if (scene !== 'room') return;
  endCall(false);
  const tok = ++gen;
  inCall = true;
  sfx.unlockAudio();
  // Noch im Klick: Clips für Ton freischalten und vorladen, Mikrofon-Erlaubnis holen
  primeLips(preset ?? lines.greet, preset ? undefined : lines.found);
  if (!preset) void primeMic();
  body.classList.add('in-call');
  phone.hidden = false;
  phone.classList.add('ringing');
  phoneState.textContent = 'Verbinde mit dem Nordpol-HQ …';
  phoneTimer.textContent = '00:00';
  try {
    if (!preset) {
      await sfx.ring();
      check(tok);
    }
    phone.classList.remove('ringing');
    sfx.pickup();
    startTimer();
    phoneState.textContent = 'Samichlaus · Nordpol-HQ';
    if (preset) {
      await say(preset, tok);
    } else {
      await say(lines.greet, tok, lines.found);
      const person = await askName(tok);
      check(tok);
      phoneState.textContent = `Samichlaus · im Gespräch mit ${person.name}`;
      await say(lines.found, tok, person);
      await say(person, tok, lines.bye);
      await say(lines.bye, tok);
    }
    endCall(true);
  } catch (e) {
    if (!(e instanceof Aborted)) throw e;
  }
}

function endCall(withTone: boolean) {
  if (!inCall) return;
  inCall = false;
  gen++;
  cancelAsk?.();
  stopSay?.();
  ear.abort();
  voice.pause();
  for (const v of lips) {
    v.pause();
    v.classList.remove('on');
  }
  activeLip = null;
  showScene(null);
  talking(false);
  showCaption('');
  clearInterval(timerId);
  if (withTone) sfx.hangup();
  phone.hidden = true;
  phone.classList.remove('ringing');
  namesBox.hidden = true;
  listenBox.hidden = true;
  body.classList.remove('in-call', 'asking');
}

$('callBtn').addEventListener('click', () => void call());
$('hangupBtn').addEventListener('click', () => endCall(true));

/* ======================================================================
   Gastgeber: Tasten, Mikrofon-Test, Schlüssel
   ====================================================================== */
function updateEngineInfo() {
  engineInfo.textContent = ear.engines.join(' + ') || 'keine – nur Antippen';
}
updateEngineInfo();
ear.onChange(updateEngineInfo);
// Eingebaute Spracherkennung schon beim Start im Hintergrund laden (bis zum Anruf ist sie bereit)
setTimeout(() => void preloadLocal().catch(() => {}), 2500);

async function micTest() {
  help.hidden = false;
  updateEngineInfo();
  micTestOut.textContent = 'Sag jetzt einen Namen …';
  const r = await ear.listen({ onText: (t) => t && (micTestOut.textContent = t === '…' ? 'werte aus …' : `«${t}»`), enough: (t) => !!findPerson(t) });
  const p = findPerson(r.texts);
  updateEngineInfo();
  micTestOut.textContent = p
    ? `✔ erkannt: ${p.name}`
    : r.texts.length
      ? `gehört «${r.texts.at(-1)!.trim()}» – kein Name aus dem Buch`
      : `✖ ${explain(r.error)}`;
}
$('micTestBtn').addEventListener('click', () => void micTest());

function askKey() {
  const v = prompt(
    ear.hasKey
      ? 'ElevenLabs-Schlüssel ist gespeichert. Neuen eingeben oder leer lassen zum Entfernen:'
      : 'Optional: ElevenLabs-API-Schlüssel für die Spracherkennung (bleibt nur in diesem Browser):',
    '',
  );
  if (v === null) return;
  ear.setKey(v.trim());
  updateEngineInfo();
}

function backToDesk() {
  endCall(false);
  introVoice.onended = null;
  introVoice.pause();
  introVideo.pause();
  idleVideo.pause();
  talkVideo.pause();
  globe.classList.remove('lit', 'settled');
  desk.classList.remove('shake');
  introVideo.classList.remove('exit');
  glow.classList.remove('on');
  fade.classList.remove('on');
  body.classList.remove('shaking', 'rolling', 'arriving');
  shaking = entering = false;
  setScene('desk');
}

addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key;
  if (k === 'f' || k === 'F') {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.();
  } else if (k === 'h' || k === 'H') {
    updateEngineInfo();
    help.hidden = !help.hidden;
  } else if (k === 'm' || k === 'M') void micTest();
  else if (k === 'k' || k === 'K') askKey();
  else if (k === 'Escape') backToDesk();
  else if (k === ' ') {
    if (scene === 'desk') void shakeGlobe();
    else if (scene === 'intro') void enterRoom();
    else if (micTap && listenBox.dataset.state === 'idle') micTap();
    else if (inCall) currentMedia.paused ? void currentMedia.play() : currentMedia.pause();
    else void call();
  } else if (/^[1-9]$/.test(k) && pick && people[Number(k) - 1]) pick(people[Number(k) - 1]);
  else if (scene === 'room' && /^[1-9]$/.test(k)) {
    const p = people[Number(k) - 1];
    if (p) void call(p);
  } else if (scene === 'room' && (k === 's' || k === 'S')) void call(closing);
  else return;
  e.preventDefault();
});

// Für automatische Tests
Object.assign(window, { __show: { people, call, setScene, enterRoom, shakeGlobe, matchName, ear, media: { voice, introVoice, lips } } });
