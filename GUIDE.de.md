# Android Control Bridge

Dot und Hermes bedienen ein virtuelles Android 17 mit 1080 × 1920 Pixeln. Ein eigener Steuerungsdienst verwaltet die Reservierung. Ein frisches Labor erhält sein eigenes Chrome-Profil und ein Testprogramm ohne Zugriffsrechte. Für einen bestehenden Dienst wird immer ein gespeichertes Gerät verlangt.

## Voraussetzungen

Die Laufzeit verwendet [WasmDroid v0.0.1](https://github.com/Aditya1404Sal/wasmdroid/releases/tag/v0.0.1) mit [MIT-Lizenz](wasmdroid/LICENSE). Der lokale Server und die Worker stammen aus dem Betriebsstand. Der Server unterstützt zusätzlich ein getrenntes Datenverzeichnis und die Abschaltung von Netzwerk- und Freigabe-Relais. Zwei statische Testwerte wurden durch erzeugte Beispiele ersetzt.

| Bestandteil | Geprüfter Stand |
| --- | --- |
| macOS-Labor | Node 24.24.0, Chrome for Testing 153.0.8010.12, Playwright Core 1.66.0 |
| Linux-Container | Node 22.24.0 mit gebundenem Image-Digest, Chrome for Testing 160.0.8195.19, OpenJDK 17 |
| Android | WasmDroid 1080-4, LineageOS 24, Android 17 |
| Test-App | JDK 17 oder 25, Android-Plattform 36, Build Tools 36.0.0, OpenSSL, zip |

Das Image enthält den Steuerungsdienst und den Browser. Android-Dateien, private Profile, Freigaben, APKs und Schlüssel gehören auf getrennte Datenträger. Ein Image-Build benötigt Netzwerkzugriff. Der nachfolgende Labortest läuft ohne Netzwerkzugriff des Gasts.

## Lokale Prüfung

```sh
npm ci --ignore-scripts --no-audit --no-fund
node --test --test-concurrency=2 *.test.mjs wasmdroid/local/*.test.mjs wasmdroid/worker/*.test.mjs
javac --release 17 Verify.java
```

Für den ersten Start müssen die vier Dateien des [Versionsmanifests](wasmdroid/local/release.json) für die Webseite, das Systemabbild und das erste Profil 1080-4 in einem eigenen Ordner vorliegen. Die Laufzeit prüft Größe und SHA-256. Weitere Geräte werden nicht benötigt. Der Webserver lauscht ausschließlich auf 127.0.0.1 an Port 8497. Ist der Port belegt, den vorhandenen Dienst unverändert lassen und eine eigene Rechner- oder Containerumgebung verwenden.

```sh
umask 077
export BRIDGE_DATA="$(mktemp -d)"
export BRIDGE_SOCKET="$BRIDGE_DATA/remote/phone.sock"
export BRIDGE_OFFLINE=1
export WASMDROID_RELEASE=/pfad/zum/release
export CHROME_BIN=/pfad/zum/chromium
export ANDROID_HOME=/pfad/zum/android-sdk
probe/build.sh
node start.mjs --init-lab &
service=$!
```

Bei langen Pfaden für `BRIDGE_SOCKET` ein eigenes kurzes Verzeichnis mit Modus 0700 wählen. Auf „Android 17 control socket ready“ warten. Die Instanzkennung vor der Freigabe mit dem gewünschten Testgerät vergleichen. Die folgenden Befehle gelten nur für das frisch angelegte Labor.

```sh
node bridge.mjs health
lab=$(node -p 'require(process.env.BRIDGE_DATA+"/instance.json").lab')
node probe/run.mjs prepare "$lab"
node probe/run.mjs timeout "$lab"
node probe/run.mjs repeat "$lab"
kill -TERM "$service"
wait "$service"
node probe/lifecycle.mjs "$lab"
```

`prepare` prüft, dass die App fehlt, installiert die freigegebene APK und speichert das Gerät mit dem Wert „Start“. Die einmalige Testsignatur wird beim Build erzeugt und danach verworfen. `timeout` verliert gezielt die Antwort auf eine Eingabe. `repeat` kontrolliert zehn gespeicherte Werte vor und nach erneutem Öffnen. Jeder Durchlauf stellt „Start“ wieder her. `lifecycle` startet nur das angegebene, zuvor beendete Labor. Es prüft getrennt den Neustart der Steuerung, die Ablehnung einer falschen Kennung und das Wiederherstellen des gespeicherten Geräts. Ungesicherte Änderungen der Test-App werden dabei verworfen. Der Test beendet seine eigenen Prozesse.

## Neustart und Fehlerbehebung

Für den normalen Neustart denselben Datenordner, denselben Browser und `node start.mjs` ohne Initialisierungsoption verwenden. Ein fehlender Speicherstand führt zum Abbruch. Vor einem Browserwechsel den Dienst beenden und das vollständige Profil mit dem Instanzmarker privat sichern.

| Befund | Abhilfe |
| --- | --- |
| Chrome fehlt oder kann nicht ausgeführt werden | `CHROME_BIN` prüfen und einen für das aktuelle Konto ausführbaren Browser wählen. |
| APK-Bau scheitert an fehlenden Paketen | `sdkmanager "platforms;android-36" "build-tools;36.0.0"` ausführen und die SDK-Variable prüfen. |
| Nicht beschreibbarer Ordner oder fremder Socket | Verzeichnis mit dem Dienstkonto anlegen, Modus 0700 setzen und einen eigenen freien Socket auswählen. |
| Prüfsumme falsch oder Startseite nicht kompatibel | Originaldateien der festgelegten Release-Version prüfen. Das gespeicherte Profil erhalten. |
| `stale` ist wahr | Die letzte Freigabe ist abgelaufen, widerrufen oder die Antwort ging verloren. Neu reservieren und den sichtbaren Zustand prüfen. |

## Im Container betreiben

```sh
docker build -t android-control-bridge:qa .
docker run --rm --name android-bridge-lab --network none --shm-size=2g \
  --security-opt "seccomp=$PWD/seccomp.json" \
  -e BRIDGE_DATA=/lab -e BRIDGE_OFFLINE=1 -e WASMDROID_RELEASE=/release \
  -v "$BRIDGE_DATA:/lab" -v "$WASMDROID_RELEASE:/release:ro" \
  android-control-bridge:qa node start.mjs --init-lab
```

Hierfür ein eigenes leeres Labor mit passendem Dateieigentümer für den Benutzer `node` verwenden. Das Hostsystem muss die Browser-Sandbox unterstützen. Der Container in GitHub Actions prüft den Build und die Werkzeuge unter dem Dienstkonto. Der vollständige Gastsystemtest lief lokal auf macOS. Weder die Sandbox noch die Rechte des Containers für den Betrieb erweitern.

## Freigaben und Schnittstellen

Die Freigaben verwaltet der Betreiber lokal. Eine wirksame Freigabe gilt für Rolle, Aufgabe und 1 bis 3600 Sekunden. Ein erneuter Aufruf ersetzt sie und macht die alte Reservierung ungültig.

```sh
node allow.mjs hermes wasm_beispiel 600 read view input
node hermes-client.mjs
# Nach der Aufgabe in derselben Umgebung
node allow.mjs hermes wasm_beispiel revoke
```

- `read` erlaubt die Paketliste sowie die Suche im signierten F-Droid-Katalog mit `launch find:…`. Der Katalogabruf ist offline gesperrt.
- `view` erlaubt UI, Bilder, Downloadliste und Benachrichtigungsmetadaten. Vertrauliche Inhalte vorab schließen.
- `input` erlaubt den Start vorhandener Apps und direkte Eingaben. Das ist bei einem angemeldeten Gerät eine weitreichende Freigabe.
- `install:probe.apk`, `save` und `ensure:paket.name` sind jeweils eigene einmalige Bestätigungen. Bei Installation aus dem Eingang werden die freigegebenen Bytes geprüft. `ensure` umfasst Installation aus F-Droid, Öffnen und bei erfolgreicher Erstinstallation die Sicherung. Ein fehlendes Programm allein rechtfertigt keine Installation.

Hermes verwendet das MCP-Werkzeug `phone`. Dot verwendet über `node dot-client.mjs` die Werkzeuge `android_status`, `android_read` und `android_control`. Das ist eine Protokolländerung gegenüber der alten impliziten Reservierung. Client und Dienst müssen gemeinsam aktualisiert werden. Einen vorhandenen HTTP-Adapter vor der Umstellung an das neue Protokoll anpassen. Das Repository richtet keinen öffentlichen Zugang ein.

Alle Aufrufe einer Aufgabe verwenden denselben eindeutigen Namen. Zuerst `acquire`, bei Bedarf vor Ablauf der fünf Minuten `renew`, zuletzt `release`. Für Start, Eingabe, Installation und Sicherung eine eigene stabile `requestId` aus 8 bis 96 Buchstaben, Ziffern, Bindestrichen oder Unterstrichen verwenden. Bei einem Verbindungsverlust den sichtbaren Zustand prüfen. Eine bereits verarbeitete Kennung bleibt eine Stunde gesperrt. Die erneute Zustellung mit einer anderen Kennung gilt als neuer Auftrag.

Die SSH-Clients erwarten einen ausdrücklich konfigurierten Alias in `BRIDGE_SSH`. Das Ziel muss den jeweiligen Aufruf auf seine Rolle beschränken. Der lokale Betreiber und der Dienstbenutzer gehören zur Vertrauensgrenze. Mehr dazu in [SECURITY.md](SECURITY.md).

## Prüfstand

83 automatisierte Tests umfassen beide MCP-Transporte, Schema und Routing, konkurrierende Aufgaben, Freigabe und Widerruf, Socket-Abbruch sowie die Wiederholungssperre. Im isolierten Android-17-Profil wurden Installation und Sicherung, zehn vollständige Durchläufe, der Abbruch während der Eingabe und beide Neustartarten ausgeführt. Es wurden weder Bestandsprofile noch reale Zugangsdaten verwendet.

[Mitarbeit](CONTRIBUTING.md) · [Sicherheit](SECURITY.md) · [Versionsverlauf](CHANGELOG.md)
