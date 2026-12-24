# 112-Dispatch – Konzept

Status: Entwurf (2026-12-20). Runde 1 bis 4 der Fragen beantwortet und unter „Entscheidungen“ übernommen. Runde 4 beantwortet und übernommen. Ränge, Schulungen und Luftrettung bestätigt (Abschnitt 10). Stack und Statuscodes bestätigt (2026-12-20). Konzept steht, nächster Schritt: Grundgerüst.

## 1. Ziel

Ein Dispatch-System für Notrufe. Die Notrufe sind simuliert und werden per KI zufällig erzeugt. Es geht um das Spielen der Rollen in einer Leitstelle, nicht um echte Notrufe.

## 2. Rollen

Ein Nutzer legt einen Charakter an. Es gibt zwei Rollen:

- **Einsatzkraft:** fährt auf einem Fahrzeug und bekommt Einsätze zugewiesen.
- **Disponent:** Leitstelle, weist Einsätze zu.

**Aktuell nur Einsatzkraft.** Der Disponent kommt später und ist nicht Teil des ersten Schritts.

## 3. Ablauf der Einsatzkraft

1. Der Nutzer legt einen Charakter als Einsatzkraft an.
2. Die Einsatzkraft wählt sich auf ein Fahrzeug ein.
3. Das System erzeugt Einsätze per KI zufällig und weist sie dem Fahrzeug zu.
4. Die Einsatzkraft bekommt den Einsatz angezeigt und wählt: **annehmen** oder **ablehnen**.
5. Die Einsatzkraft setzt für ihr Fahrzeug einen **Status** (deutsche Codes, siehe Abschnitt 4), zum Beispiel „Status 6, nicht einsatzbereit“.

## 4. Fahrzeugstatus (deutsche Codes)

Die Statuscodes folgen dem deutschen Funkmeldesystem (FMS). Bestätigt vom Auftraggeber am 2026-12-20:

| Status | Bedeutung |
|---|---|
| 1 | Einsatzbereit über Funk |
| 2 | Einsatzbereit auf Wache |
| 3 | Einsatz übernommen, auf Anfahrt |
| 4 | An der Einsatzstelle |
| 5 | Sprechwunsch |
| 6 | Nicht einsatzbereit |
| 7 | Patient aufgenommen |
| 8 | Am Transportziel |
| 0 | Notruf, Priorität Sprechwunsch |

Einsätze werden nur an Fahrzeuge mit passendem Status vergeben (zum Beispiel 1 oder 2, nicht 6).

## 5. Entscheidungen

Aus den Antworten der Abschnitte 6 und 7 (Stand 2026-12-20):

**Allgemein**
- Notrufe sind simuliert und werden per KI zufällig erzeugt. Modell: `gemma-4-26b-a4b` (`LLM_MODEL=gemma`, `MODEL_NAME=gemma-4-26b-a4b`), in einem eigenen LLM-Container (das Projekt ist standalone, kein Teilen mit Compain).
- Notruf auf Deutsch, mit Meldetext, Stichwort, Adresse in Osnabrück und Dringlichkeit.
- Stack bestätigt am 2026-12-20 (TECHNICAL.md, Abschnitt 1).
- Plattform: Web-App. Später eine native Handy-App. Die API wird so gebaut, dass beide Clients sie nutzen.
- Organisationen: Feuerwehr, Rettungsdienst und Polizei.
- Ort: Osnabrück, Niedersachsen, Deutschland. Echte Karte mit OpenStreetMap und eigener Routenberechnung, echte Wachen.

**Konten und Charaktere**
- Eigenes Konto mit Benutzername und Passwort. Die E-Mail ist optional.
- Maximal 3 Charaktere pro Nutzer: höchstens 1 Disponent und 2 Einsatzkräfte. Bei Einsatzkräften nie zweimal dieselbe Fraktion. Der Disponent handelt für alle Fraktionen und hat keine eigene.
- Der Modus (Echtzeit mit mehreren Spielern oder Einzelspieler) wird pro Charakter beim Anlegen gewählt.
- Aktuell nur Einsatzkraft. Der Disponent kommt später.

**Fahrzeuge und Besatzung**
- Besatzung: Feuerwehr bis 4, Rettungsdienst bis 2 plus Azubi, Polizei bis 2 (Einsatzkommando 4 bis 6). Freie Plätze füllen NPCs.
- NPC-Besatzungen handeln selbst (zum Beispiel Funkmeldungen).
- Luftrettung: Station am Klinikum Osnabrück. Besatzung im Hubschrauber: Pilot, Notfallsanitäter und Notarzt (der Notarzt nur, wenn der Einsatz ihn braucht). Pilot und Notarzt dürfen Spieler oder NPC sein. Die Schulung Luftrettung reicht, um den Hubschrauber zu besetzen. Der Pilot braucht zusätzlich die eigene Schulung Pilot, die erst nach der Schulung Luftrettung möglich ist. Fahrzeugführer im Hubschrauber ist immer automatisch der Pilot (die Schulung Fahrzeugführer ist dort nicht nötig). Der Hubschrauber fliegt Luftlinie mit höherer Geschwindigkeit, nicht auf dem Straßennetz.
- Fahrzeugführer ist eine Schulung. Nur wer sie hat, darf sich als Fahrzeugführer eintragen, solange das Fahrzeug noch keinen hat. Hat kein Spieler im Fahrzeug die Schulung, übernimmt ein NPC (nur als Ersatz).
- Der Fahrzeugführer setzt den Status und nimmt Einsätze an oder lehnt sie ab.
- Qualifikationen: Notarzt (NEF) ist ein Karrierestand, Einsatzkommando setzt die SEK-Schulung voraus, K9 eine eigene Schulung.
- Fahrzeugtypen zum Start:
  - Feuerwehr: LF, HLF, DLK, MTW
  - Rettungsdienst: RTW, NEF, KTW, RTH (Rettungshubschrauber) und ITH (Intensivtransporthubschrauber), beide Luftrettung mit Schulung
  - Polizei: Streifenwagen, Zivilstreife, K9, Einsatzkommando
- Fahrzeugstatus mit deutschen Codes. Die Liste in Abschnitt 4 ist bestätigt (2026-12-20).
- Das System bewegt die Fahrzeuge, die Fahrt ist zeitlich gerafft.

**Einsätze**
- Einsatz wird dem Fahrzeug zugewiesen. Die Einsatzkraft nimmt an oder lehnt ab.
- Abmelden (umgesetzt 2026-12-24 als Vorschlag, noch nicht bestätigt): Der Platz wird frei. Meldet sich der Fahrzeugführer ab, geht sein Einsatz zurück in die Warteschlange und das Fahrzeug steht wieder auf der Wache.
- Bei Ablehnen geht der Einsatz zurück an den Disponenten. Ist kein echter Disponent da, übernimmt ein NPC-Disponent.
- Gibt es kein freies Fahrzeug oder lehnen alle ab, kommt der Einsatz in die Warteschlange. Nach 1 Stunde dort verfällt er, und die Bewertung der Wache sinkt.
- Behandlung vor Ort (2026-12-20): Die Behandlung (Rettungsdienst) bzw. das Einsatzprotokoll (Feuerwehr, Polizei) kann der Spieler selbst durchführen oder die NPC-Besatzung automatisiert erledigen lassen. Der Spieler kann zusehen und jederzeit übernehmen. Das Protokoll öffnet an der Einsatzstelle (Status 4) und fließt in den Einsatzbericht ein.
- Neue Einsätze entstehen alle paar Minuten, abhängig von der Zahl der Fahrzeuge. Takt und Raffung sind einstellbar. Startwert der Raffung: Fahrtzeit 5-fach schneller.
- Wachen sind echte Standorte aus OpenStreetMap, die Fahrzeuge dazu sind erfunden.

**Berichte, Daten, Karriere**
- Live-Speicherung. Audit-Log für jeden Spieler pro Einsatz.
- Der Einsatzbericht hat feste Felder. Ihn schreibt der Einsatzleiter (oder der Fahrzeugführer) und lesen dürfen Einsatzleiter und Disponent.
- Karriere: Pro Fraktion gibt es Ränge. Man erhält sie über Admin, Prüfungen und Einsatzzahl. Schulungen werden ab einem bestimmten Karrierestand freigeschaltet (Beispiel: Ab Notfallsanitäter ist die Schulung Einsatzleiter möglich, vorher nicht). Einsatzleiter und Fahrzeugführer sind Schulungen.
- Daten werden dauerhaft gespeichert.
- Das Karrieresystem ist im ersten Bau dabei, als einfache Version: Ränge je Fraktion, Schulungen, Vergabe durch Admin. Prüfungen und Vergabe nach Einsatzzahl kommen später.
- Wachen-Bewertung: Sie sinkt und steigt allein durch fehlgeschlagene (zum Beispiel verfallene) und erfolgreiche Einsätze.
- Löschwünsche laufen über ein Support-Ticket. Ein Ticket-System wird gebaut. Admins bearbeiten die Tickets. Start mit einfachen Kategorien (Support, Datenschutz, Fehler), Antworten, Status, Schließen.
- Bei einem Löschwunsch bleiben die Einsatzberichte erhalten, der Verfasser wird anonymisiert. Konto und Charakterdaten werden gelöscht.
- Handy-App: beim Entwurf mitbedenken, erst bauen, wenn der Rest läuft.

## 6. Offene Fragen

1. Wo läuft es: Web-App, Discord-Bot, FiveM-Ressource oder etwas anderes?
> Web-APP, zukunft Handy App
2. Welche Organisationen: Feuerwehr, Rettungsdienst, Polizei oder alle?
> alle
3. Welche KI erzeugt die Notrufe, und in welcher Sprache und welchem Format (Text, Adresse, Stichwort, Dringlichkeit)?
> LLM_MODEL=gemma
> MODEL_NAME=gemma-4-26b-a4b
4. Echtzeit mit mehreren Nutzern gleichzeitig oder Einzelspiel?
> Echtzeit
> Einzelspieler
> Wählbar beim Char creation
> Mehrere Chars haben können
5. Was passiert bei Ablehnen: Einsatz geht an ein anderes Fahrzeug, oder verfällt er?
> geht zurück in Dispatcher, wenn kein Echt Spieler Dispatcher da gibt NPC dispatch weiter
6. Wie viele Besatzungsmitglieder pro Fahrzeug, und wer setzt den Status (alle oder ein Fahrzeugführer)?
> Feuerwehr Maximal 4
> Rettungsdienst Maximal 2 )(+ Azubi)
> Polizei Maximal 2 (Außer Einsatzkomando dann 4 bis 6)
> Rest Plätze eines Fahrzeuges mit NPC´s füllen
7. Gibt es eine Karte und echte Orte, oder reichen Adresse und Stichwort?
> Realife Map, Location Osnabrück Niedersachsen Deutschland
8. Speicherung: Verlauf von Einsätzen und Charakteren, Auswertung?
> Live Save, Audit log für jeden Spieler pro Einsatz, Fahrzeugführer/Einsatzleiter schreibt einsatz bericht
## 7. Offene Fragen, Runde 2

Antworten bitte direkt unter die Frage, mit `>` davor.

### KI und Notrufe

1. Soll 112-Dispatch denselben LLM-Container nutzen wie Compain, oder einen eigenen mitbringen (eigenständig, aber viel RAM)?
> Eigenen Project sind Standalone
2. Sprache und Format der Notrufe: Mein Vorschlag ist Deutsch, mit Meldetext, Stichwort, Adresse in Osnabrück und Dringlichkeit. Passt das, oder soll etwas dazu oder weg?
> Passt

### Modus und Charaktere

3. Gilt der Modus (Echtzeit mit mehreren Spielern oder Einzelspieler) pro Charakter oder pro Nutzer?
> Pro Character
4. Wie viele Charaktere darf ein Nutzer haben? Gibt es eine Grenze?
> 3, Maximal 1 Dispatcher und 2 Einsatzkräfte. Aber nicht 2 mal die selbe Frak. 
5. Wie melden sich Nutzer an (eigenes Konto mit E-Mail und Passwort, Discord, etwas anderes)?
> eigenes Konto mit Username/E-Mail und Password (Email Adresse darf keine Pflicht sein)

### Einsätze und Zuweisung

6. Was passiert, wenn alle Fahrzeuge einen Einsatz ablehnen oder keins frei ist? (Warteschlange, Einsatz verfällt, Eskalation?)
> Warteschlange und nach 1h in der Schlange verfall
7. Wer setzt den Fahrzeugstatus und nimmt Einsätze an oder lehnt sie ab: nur der Fahrzeugführer oder jedes Besatzungsmitglied?
> Fahrzeugführer
8. Verhalten sich NPC-Besatzungen nur als Statisten, oder sprechen und handeln sie auch (zum Beispiel Meldungen per Funk)?
> Handeln auch selbst. Nur nicht als Fahrzeugführer
9. Wie viele Einsätze gleichzeitig erzeugt das System, und in welchem Takt (zum Beispiel alle paar Minuten, abhängig von der Zahl der Fahrzeuge)?
> alle paar Minuten, abhängig von der Zahl der Fahrzeuge

### Karte und Fahrzeuge

10. Echte Wachen und Fahrzeuge aus Osnabrück oder erfundene?
> Echte
11. Welche Fahrzeugtypen gibt es zum Start (zum Beispiel Feuerwehr: LF, HLF, DLK; Rettungsdienst: RTW, NEF, KTW; Polizei: Streifenwagen, Einsatzkommando)?
> Feuerwehr: LF, HLF, DLK, MTW; Rettungsdienst: RTW, NEF, KTW; Polizei: Streifenwagen, Zivilsteife, K9, Einsatzkommando
12. Fährt das Fahrzeug auf der Karte in Echtzeit, oder ist die Fahrt zeitlich gerafft? Wer bewegt das Fahrzeug, der Spieler oder das System?
> Fahrzeug bewegung duurch System, Zeitlich gerafft
13. Welche Kartenquelle: OpenStreetMap mit eigener Routenberechnung, oder ein Dienst von außen? Bei einem Dienst von außen: Kosten und Datenschutz beachten.
> OpenStreetMap mit eigener Routenberechnung

### Berichte und Daten

14. Was steht im Einsatzbericht (feste Felder oder Freitext)? Wer darf ihn lesen?
> Feste Felder, Einsatzleiter, Dispatcher
> Einsatzleiter ist ein Rang der in jeder Frak erarbeitet werden kann durch Schulungen und co. Genauso die Ränge in der Frak. Karriere so zu sagen.
15. Wie lange werden Daten gespeichert, und wer darf Charaktere und Einsätze löschen?
> dauerhaft

### Plattform

16. Mit der Handy-App später: Reicht eine installierbare Web-App (PWA), oder soll es eine native App sein?
> Wird zukünftig eine Nativ APP.
## 8. Offene Fragen, Runde 3

Antworten bitte direkt unter die Frage, mit `>` davor.

1. Hat der Disponent eine Fraktion (zum Beispiel Disponent Feuerwehr), oder ist er für alle Fraktionen zuständig? Zählt „nicht dieselbe Fraktion doppelt“ dann auch für ihn?
> Er aggiert für Alle, deswegen darf ein Spieler nur einen Char mir Dispatcher haben.
2. Fahrzeugführer: Ist das ein Rang, oder wird es, wer sich zuerst auf das Fahrzeug einwählt? Fährt ein Fahrzeug, in dem nur NPCs sitzen, gar nicht?
> Fahrzeugführer ist eine Schulung, nur wer diese schulung hat darf sich als Fahrzeugführer eintragen sofern das fahrzeug noch keinen hat. Falls kein spieler im Fahrzeug diese Schulung hat übernimmt ein NPC
3. Brauchen manche Fahrzeugtypen eine Qualifikation (zum Beispiel NEF mit Notarzt, Einsatzkommando, K9)? Falls ja, über welche Schulungen?
> Notarzt ist Karriere, Einsatzkommando ist SEK schulung, K9 ist Schulung
4. Verfällt ein Einsatz nach 1 Stunde in der Warteschlange: Hat das Folgen (Wertung, Eintrag im Log, Auswirkung auf die Karriere), oder verschwindet er einfach?
> Die bewertung der Wache geht runter.
5. Takt und Raffung: Ich schlage einstellbare Standardwerte vor, den Takt abhängig von der Fahrzeugzahl und eine 5-fache Raffung der Fahrtzeit. Passt das als Start?
> Passt
6. Wachen kommen als echte Standorte aus OpenStreetMap. Die Fahrzeuge dazu sind erfunden (eine echte Fahrzeugliste gibt es nicht offen). Passt das?
> Passt
7. Handy-App später: Die API wird von Anfang an für Web und Handy gebaut. Reicht dir das als Vorgabe, oder soll die native App schon beim Stack mitgedacht werden (zum Beispiel React Native)?
> Bedenke sie mit aber baue sie noch nicht. Sie wird angebunden wenn der rest läuft
8. Karriere (Ränge, Schulungen): Wie werden Ränge erworben (Einsatzzahl, Prüfungen, Vergabe durch Ranghöhere oder Admin)? Das ist ein eigenes Teilsystem. Soll es im ersten Schritt dabei sein, oder kommt es später?
> Admin, Prüfungen und Einsatzzahl. Schulungen können ab Karriere stand X frei gemacht werden. Beispiel: Sobald zu Notfallsanitäter bist kannst du Schulung EInsatzleiter machen. Vorher nicht. 
9. Datenschutz bei dauerhafter Speicherung: Was soll bei einem Löschwunsch eines Nutzers mit Konto, Charakteren und Einsatzberichten passieren (alles löschen, anonymisieren)?
> Löschung über Support Ticket
> Add Ticket system


## 9. Offene Fragen, Runde 4

Antworten bitte direkt unter die Frage, mit `>` davor.

1. Soll das Karrieresystem (Ränge, Schulungen, Prüfungen) schon im ersten Bau dabei sein? Ohne Ränge gäbe es keine Schulungen, keinen Fahrzeugführer und keinen Einsatzleiter. Ich schlage vor: im ersten Schritt eine einfache Version (Ränge je Fraktion, Schulungen, Vergabe durch Admin), die Prüfungen und die Vergabe nach Einsatzzahl später.
> Ja nimm dein vorschlag
2. Wachen-Bewertung: Wofür wird sie gebraucht (Anzeige, Rangliste, Einfluss auf die Zahl der Einsätze oder auf die Wache)? Was senkt sie außer verfallenen Einsätzen, was hebt sie?
> Senken/Heben rein durch Erfolgreiche und Fehlgeschlagene Einsätze
3. Löschwunsch: Was passiert mit den Einsatzberichten des Charakters: löschen oder anonymisieren? Mein Vorschlag: Berichte bleiben, der Verfasser wird anonymisiert (die Berichte sind Teil des Spielverlaufs anderer Spieler).
> Anonymisiert
4. Ticket-System: Wer bearbeitet Tickets, nur Admins? Reicht zum Start eine einfache Version (Kategorien wie Support, Datenschutz, Fehler, Antworten, Status, Schließen)?
> Admins bearbieten, Kategoerienpassen
5. Ränge und Schulungen: Ich lege eine Liste als Vorschlag an (zum Beispiel Rettungsdienst: Rettungssanitäter, Notfallsanitäter, Notarzt; Feuerwehr: Feuerwehrmann, Truppführer, Gruppenführer; Polizei: Polizeianwärter, Polizeimeister und so weiter) und du korrigierst sie. Passt das?
> passt

## 10. Ränge und Schulungen

Bestätigt am 2026-12-20 („passt alles“), mit der Ergänzung Luftrettung. Stufen und Schwellen sind weiter Annahmen, die sich beim Spielen anpassen lassen. Admins vergeben Ränge und Schulungen (erste Version).

### Ränge je Fraktion

| Stufe | Feuerwehr | Rettungsdienst | Polizei |
|---|---|---|---|
| 1 | Feuerwehrmann-Anwärter | Azubi | Polizeianwärter |
| 2 | Feuerwehrmann | Rettungshelfer | Polizeimeister |
| 3 | Oberfeuerwehrmann | Rettungssanitäter | Polizeiobermeister |
| 4 | Hauptfeuerwehrmann | Notfallsanitäter | Polizeihauptmeister |
| 5 | Brandmeister | Notarzt | Polizeikommissar |
| 6 | Oberbrandmeister | | Polizeioberkommissar |
| 7 | Hauptbrandmeister | | Polizeihauptkommissar |

Notarzt ist ein Karrierestand (kein Schulungsstatus) und die Voraussetzung für das NEF.

### Schulungen

| Schulung | Fraktion | Freigeschaltet ab | Wirkung |
|---|---|---|---|
| Fahrzeugführer | alle | Stufe 3 | darf sich als Fahrzeugführer eintragen, setzt Status, nimmt Einsätze an oder lehnt ab |
| Einsatzleiter | alle | Notfallsanitäter, Brandmeister, Polizeikommissar (Stufe 4 oder 5) | darf den Einsatzbericht schreiben |
| SEK | Polizei | Stufe 4 | Voraussetzung für das Einsatzkommando |
| K9 | Polizei | Stufe 3 | Voraussetzung für den K9-Streifenwagen |
| Atemschutz | Feuerwehr | Stufe 2 | Voraussetzung für Brandeinsätze im Gebäude |
| Luftrettung | Rettungsdienst | Notfallsanitäter (Stufe 4), Annahme | Voraussetzung, um RTH und ITH zu besetzen |
| Pilot | Rettungsdienst | nach der Schulung Luftrettung | Voraussetzung, um den Hubschrauber zu fliegen. Der Pilot ist im Hubschrauber automatisch Fahrzeugführer |

Die Schulung Luftrettung kam auf Wunsch des Auftraggebers dazu. Schwelle (Stufe 4) und Fahrzeug sind meine Annahmen.

Luftrettung, beantwortet am 2026-12-20: RTH und ITH, Station am Klinikum Osnabrück, Pilot und Notarzt wahlweise Spieler oder NPC, Flug über Luftlinie (Abschnitt 5).

Beantwortet am 2026-12-20: Der Hubschrauber besteht aus Pilot, Notfallsanitäter und Notarzt (der Notarzt nur, wenn der Einsatz ihn braucht). Die Schulung Luftrettung reicht zum Besetzen. Pilot ist eine eigene Schulung.

Beide Punkte beantwortet am 2026-12-20: Pilot erst nach Luftrettung, und der Pilot ist im Hubschrauber automatisch Fahrzeugführer. Die Luftrettung ist damit geklärt.

## 11. Admin-Verwaltung (Vorschlag)

Stand 2026-12-20, Entwurf nach Mockup. Der Admin-Bereich ist Teil des ersten Baus, weil Ränge, Schulungen und Tickets (Abschnitt 5) ohne ihn nicht vergeben und bearbeitet werden können.

### Bereiche

1. **Übersicht:** Spieler online, besetzte Fahrzeuge, offene Einsätze, Warteschlange, Systemstatus (KI-Modell, Routing, Datenbank, Simulation).
2. **Nutzer und Charaktere:** Liste, Rang setzen, Schulungen vergeben, Charakter sperren und entsperren.
3. **Tickets:** Support, Datenschutz und Fehler bearbeiten. Löschwunsch: Einsatzberichte bleiben, der Verfasser wird anonymisiert, Konto und Charakterdaten werden gelöscht.
4. **Einsatzgenerator:** Takt, Zeitraffung, maximale offene Einsätze, KI-Modell, Testeinsatz.
5. **Stammdaten:** Wachen, Fahrzeuge, Fahrzeugtypen, Besatzungsgrößen, Wachen-Bewertung.
6. **Audit-Log:** Alle Aktionen von Spielern und Admins. Keine automatische Löschung, nur manuell durch einen Admin.

### Offene Fragen, Runde 5

Antworten bitte direkt unter die Frage, mit `>` davor.

1. Wer ist Admin: der erste angelegte Konto, per Einstellung vergeben, oder fest in der Konfiguration? Gibt es mehrere Admins?
>
2. Soll es neben dem Admin eine zweite Rolle mit weniger Rechten geben (zum Beispiel Ausbilder, der nur Schulungen vergibt)?
>
3. Soll der Admin Einsätze live sehen und eingreifen können (Einsatz zuweisen, abbrechen, Fahrzeug zurückholen)? Das überschneidet sich mit dem späteren Disponenten.
>
4. Dürfen Admins Berichte und Protokolle ändern oder nur lesen?
>
5. Soll es eine Anmeldesperre mit Zwei-Faktor-Anmeldung für Admins geben?
>
6. Soll der Admin Einsatzkataloge pflegen können (Stichworte, Meldetexte, Vorgaben für die KI), oder erzeugt die KI alles frei?
>
