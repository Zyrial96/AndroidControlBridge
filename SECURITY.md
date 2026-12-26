# Security policy

The latest preview is the active testing target. Older snapshots have no maintenance commitment.

## Report privately

Use **Security → Report a vulnerability** on GitHub if available. Otherwise request a private contact channel from the maintainer without disclosing details. Do not post sensitive reports in issues or pull requests. Include the affected version, platform, impact and minimal steps using synthetic data. Remove credentials, hostnames, file paths and personal records.

If a credential was disclosed, revoke it at its source, rotate it and review use before reconnecting.

## Operating boundary

Use a fresh guest and a dedicated OS user. Screenshots, notifications, browser state and saved guests can contain personal data. A lease does not isolate users on a shared device. Never give an agent arbitrary SSH access.

## Betrieb


Der lokale Socket ist nur für den Betreiber des Dienstes gedacht. Wer unter diesem Konto Programme ausführen kann, kann auch Freigaben erteilen. Niemals einen allgemeinen Shellzugriff an einen Agenten weiterreichen. Remote-Aufrufe auf das konkrete Rollenkommando einschränken und die Identität des Gegenübers unabhängig prüfen.

Der Status gibt ausschließlich Betriebszustand, Rollenname und Aktionsart zurück. Screenshots und UI-Daten sind vertraulich und werden nur als angeforderte Antwort im Speicher verarbeitet. Auch die aufrufende Anwendung muss ihre Protokolle schützen. Das Chrome-Profil und gespeicherte virtuelle Geräte können sensible Daten enthalten. Nur auf geschütztem lokalem Speicher betreiben. Ein gemeinsam genutztes Android besitzt trotz Reservierung keine Trennung der App-Daten verschiedener Personen.

Die Wiederholungssperre speichert ausschließlich SHA-256-Werte der Auftragskennungen und Ablaufzeiten. Die nächste Eingabe entfernt abgelaufene Einträge. Ein beschädigter Zustand stoppt den Dienst. Die letzte verlässliche Sicherung erst nach Abgleich der noch offenen Eingaben zurückspielen. Bei unklarem Ausgang keine Aktion blind erneut auslösen.

Installationen, das Speichern von Geräten und Eingaben in angemeldeten Apps können dauerhafte Folgen haben. Vor Anmeldungen, Versand, Käufen oder Berechtigungsdialogen anhalten. Im Labor ausschließlich die eigene Probe-App mit synthetischen Inhalten verwenden.
