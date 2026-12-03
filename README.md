# Samichlaus-Hotline 🎅📞

Interaktive Webseite für das Team-Weihnachtsessen – alles im selben Miniatur-Look (bemalte Sammelfigur in der Schneekugel):

1. **Startbild** – Schreibtisch im Flughafen-Hauptquartier, auf dem Tisch eine dunkle Schneekugel.
2. **Klick auf die Kugel** – die Aufnahme ruckelt wie von Hand geschüttelt, der Schnee wirbelt, die Kugel leuchtet auf,
   und der Film startet nahtlos: Die Kamera fährt in die Kugel, die Samichlaus-Figur landet mit dem Schlitten,
   und in der **Nahaufnahme begrüsst er alle lippensynchron** (dieselbe Stimme wie im Anruf, darunter nur Wind,
   Schlittenglocken, Schritte im Schnee und die Tür – keine KI-Geräusche). Dann geht er ins Häuschen.
3. **Stube** – die Figur sitzt im Sessel mit dem goldenen Buch.
4. **Anruf** – «Samichlaus anrufen» → es klingelt → «Wie heisst du?» → der Gast sagt seinen Namen →
   der Samichlaus erzählt seine Geschichte, **lippensynchron**, mit Untertiteln.
   Zu jeder Geschichte erscheinen **drei kurze Szenen** (ein KI-Filmclip und zwei Bilder mit Kamerafahrt) –
   passend zum gerade gesprochenen Satz, während er weitererzählt. Alles in 1080p.
   - **Eingebaute Spracherkennung** (Whisper, läuft direkt im Browser, lädt beim ersten Öffnen ca. 80 MB und
     merkt sich das Modell). Parallel dazu die Browser-Erkennung von Chrome/Edge. Sie kennt die Namen und
     Spitznamen und ignoriert «Hallo Samichlaus». Hört er nichts, erscheint ein grüner 🎙️-Knopf:
     antippen und Namen sagen. Oder einfach den Namen antippen.
   - Tipp für den Abend: die Seite **vorher einmal öffnen** (lädt das Erkennungsmodell) und mit Taste **M** testen.
   - Optional genauer: eigenen ElevenLabs-Schlüssel mit Taste **K** hinterlegen (bleibt nur in diesem Browser).

Bilder und Filme: Higgsfield (GPT Image 2.6, Kling 3.0), Lippensynchronisation: Sync Lipsync 3.
Stimme: ElevenLabs über Higgsfield (Stimme «Callum»).

## Bedienung am Abend

Chrome oder Edge, Mikrofon erlauben, Taste **F** für Vollbild. Vorher einmal **H** → **M** drücken und einen Namen sagen (Mikrofon-Test).

| Taste | Wirkung |
| --- | --- |
| Leertaste | Kugel schütteln / Intro überspringen / Anruf starten / Pause |
| 1–7 | Geschichte direkt abspielen – oder, während er zuhört: diesen Namen wählen |
| S | Schlusswort |
| M | Mikrofon testen (zeigt, was erkannt wurde) |
| K | ElevenLabs-Schlüssel für die Spracherkennung (optional) |
| Esc | zurück zur Schneekugel |
| H | Hilfe / Einstellungen ein/aus |

## Auf dem Handy testen

Die Einzeldatei `demo/samichlaus-hotline.html` enthält die ganze App (Bilder, Filme und Stimme kommen von Higgsfield):
https://raw.githack.com/RAVENSHIRE/-santa-naughty-book-/main/demo/samichlaus-hotline.html

Am besten im Querformat und im richtigen Browser (Safari/Chrome, nicht in einer App-Vorschau), Mikrofon erlauben.
Neu bauen mit `npm run build:single`.

## Versionen

| Version | Stand | Fester Link (ändert sich nie) |
| --- | --- | --- |
| **V5** (3.12.) | Geschichten laufen im goldenen Buch (Titelseite, Bilder, gesprochener Satz als Buchseite), Samichlaus nur am Anfang/Ende im Bild; UBS-Schlüssel auf Mütze und Buch; Intro: «Ho ho ho» schon auf dem Schlitten, ohne Laufszene; 7 Personen, Schlusswort mit Rentier-Passage. | (Link folgt nach dem Hochladen) |
| **V4** (30.11.) | Intro lippensynchron mit sauberem Ton, eingebaute Spracherkennung, 27 Szenen zu den Geschichten, alles 1080p. Commit `dce4091`. | https://rawcdn.githack.com/RAVENSHIRE/-santa-naughty-book-/dce4091c10b5170139566cf42cf8488ab3af26f2/demo/samichlaus-hotline.html |
| **MVP 1** (30.11.) | Miniatur-Figur, Stimme Callum, Geschichten lippensynchron mit Untertiteln, Anruf mit Namenserkennung. Commit `238c4e6`. | https://rawcdn.githack.com/RAVENSHIRE/-santa-naughty-book-/238c4e6481762498e74633b869f22fa101fbb928/demo/samichlaus-hotline.html |

## Entwickeln

```bash
npm install
npm run dev
```

Inhalte (Bild-/Video-/Ton-URLs, Namen, Untertitel-Zeiten) stehen in `src/show.json`.
