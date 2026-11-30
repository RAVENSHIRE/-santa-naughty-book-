# Samichlaus-Hotline 🎅📞

Interaktive Webseite für das Team-Weihnachtsessen – alles im selben Miniatur-Look (bemalte Sammelfigur in der Schneekugel):

1. **Startbild** – Schreibtisch im Flughafen-Hauptquartier, auf dem Tisch eine dunkle Schneekugel.
2. **Klick auf die Kugel** – die Aufnahme ruckelt wie von Hand geschüttelt, der Schnee wirbelt, die Kugel leuchtet auf,
   und der Film startet nahtlos: Die Kamera fährt in die Kugel, die Samichlaus-Figur landet mit dem Schlitten,
   steigt ab, begrüsst alle («Ihr Sünder: Macht euch bereit!») und geht ins Häuschen. Die Kamera fliegt ins warme Licht der Tür.
3. **Stube** – die Figur sitzt im Sessel mit dem goldenen Buch.
4. **Anruf** – «Samichlaus anrufen» → es klingelt → «Wie heisst du?» → der Gast sagt seinen Namen →
   der Samichlaus erzählt seine Geschichte, **lippensynchron**, mit Untertiteln.
   - Spracherkennung im Browser (Chrome, Edge, Safari). Hört er nichts oder darf er nicht zuhören (iPhone),
     erscheint ein grüner 🎙️-Knopf: antippen und Namen sagen. Oder einfach den Namen antippen.
   - Optional genauer: eigenen ElevenLabs-Schlüssel mit Taste **K** hinterlegen (bleibt nur in diesem Browser).

Bilder und Filme: Higgsfield (GPT Image 2.6, Kling 3.0), Lippensynchronisation: Sync Lipsync 3.
Stimme: ElevenLabs über Higgsfield (Stimme «Callum»).

## Bedienung am Abend

Chrome oder Edge, Mikrofon erlauben, Taste **F** für Vollbild. Vorher einmal **H** → **M** drücken und einen Namen sagen (Mikrofon-Test).

| Taste | Wirkung |
| --- | --- |
| Leertaste | Kugel schütteln / Intro überspringen / Anruf starten / Pause |
| 1–8 | Geschichte direkt abspielen – oder, während er zuhört: diesen Namen wählen |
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
| **MVP 1** (30.11.) | Miniatur-Figur, Stimme Callum, Geschichten lippensynchron mit Untertiteln, Anruf mit Namenserkennung. Commit `238c4e6`. | https://rawcdn.githack.com/RAVENSHIRE/-santa-naughty-book-/238c4e6481762498e74633b869f22fa101fbb928/demo/samichlaus-hotline.html |

## Entwickeln

```bash
npm install
npm run dev
```

Inhalte (Bild-/Video-/Ton-URLs, Namen, Untertitel-Zeiten) stehen in `src/show.json`.
