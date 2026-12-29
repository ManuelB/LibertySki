# Liberty Ski auf dem Samsung-TV

Der TV zeigt das Spiel, der Laptop schaut mit seiner Webcam zu. Beide müssen im selben WLAN sein.

1. Am Laptop in diesem Ordner starten: `python3 start.py`
2. Am Laptop in Chrome öffnen: `http://localhost:8080/kamera` und auf „Kamera starten“ klicken
3. Am TV die App „Internet“ öffnen und die Adresse eingeben, die am Laptop angezeigt wird (z. B. `http://192.168.1.20:8080`)

Kommt der TV nicht durch, blockiert meist die Firewall Port 8080. Unter Ubuntu: `sudo ufw allow 8080/tcp`.

Ruckelt es am TV, spiel am Laptop (`http://localhost:8080`) und verbinde ihn per HDMI mit dem TV.

## Bewegungen

| Bewegung | im Menü | auf der Piste |
|---|---|---|
| zur Seite neigen | blättern | lenken |
| beide Arme hoch | bestätigen | |
| tiefe Kniebeuge | in der Umkleide kurz halten: einen Schritt zurück | Schub, unter dem Bogen ducken |
| springen | | über die Schanze |
| beide Hände von Brusthöhe schnell nach unten | | Stockschub, macht bei jedem Tempo schneller |

Tasten: Spieler 1 Pfeile und Enter, Spieler 2 A, D, S, W und E. In der Umkleide geht es mit Pfeil runter bzw. S einen Schritt zurück.

## Punkte (höchstens 1000)

Tore und Hindernisse 420, blaue Linie 180, Tempo 400. Das Tempo zählt nur im Verhältnis zur Streckentreue.

## Rangliste

Die Rangliste im Heimnetz liegt in `rangliste.json` neben `start.py`.

## Quellen und Lizenzen

- Pisten, Lifte, Höhen: OpenSkiMap.org, © OpenStreetMap-Mitwirkende, ODbL. Das Gelände zwischen den Messpunkten ist interpoliert.
- Körpererkennung: MediaPipe Pose (Google), Apache 2.0
- 3D: three.js r128, MIT. Schrift: Barlow, OFL.
- Figuren: Microsoft Rocketbox, `Female_Child_01`, MIT, © 2020 Microsoft. Umgewandelt und umgefärbt, Lizenztext in `spiel/data/LIZENZ-Rocketbox.txt`.
- Bäume, Schnee, Fels, Himmel (`spiel/data/tex`): Poly Haven, CC0. Verwendet: `fir_tree_01`, `bark_willow`, `snow_02`, `rock_boulder_dry`, `winter_lake_01`, zu kleinen Texturen verrechnet.
- Musik und Geräusche: werden im Browser erzeugt, es gibt keine Klangdateien.
