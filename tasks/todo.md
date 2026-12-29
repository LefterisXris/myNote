# MyNotes — Πλάνο υλοποίησης Φάσης 1

Βάση: `REQUIREMENTS.md` (εγκρίθηκε 2026-12-29). Κατάσταση πλάνου: **υλοποιήθηκε** (2026-12-29), με τις εκκρεμότητες της ενότητας Review.

## Αρχιτεκτονική

```
myNote/
  start.cmd            # διπλό κλικ: server + παράθυρο Edge/Chrome σε app mode
  server/              # σκέτη JS (ESM), μόνο built-in modules του Node
  shared/              # κώδικας κοινός σε server και web (σύνταξη γραμμών)
  web/                 # React + TipTap (πηγαίος κώδικας, Vite)
  dist/                # χτισμένο frontend, αποθηκευμένο στο repo
  data/                # δεδομένα χρήστη (εκτός git του app, ρυθμιζόμενη διαδρομή)
  tests/
```

- Ο server ακούει μόνο στο `127.0.0.1` (default port 4747, εναλλακτικό αν είναι πιασμένο).
- Ζωντανές ενημερώσεις προς το UI με Server-Sent Events. Παρακολούθηση αρχείων με `fs.watch` (recursive).
- Εγγραφές αρχείων ατομικές (temp + rename). Κάθε save στέλνει την έκδοση που διάβασε, ώστε να μη χάνονται αλλαγές που έκανε το Claude Code στο μεταξύ.
- Runtime dependencies στον server: καμία. Το `npm install` χρειάζεται μόνο για ανάπτυξη.

## Μορφή δεδομένων

Μια γραμμή-task στο Markdown:

```
- [x] ❗ 📅 Sync με vendor @maria #project-x ABC-123 ⏰2027-01-05 ^k3f9a
```

| Στοιχείο | Σύνταξη |
|---|---|
| Status | `[b]` backlog, `[ ]` todo, `[/]` in progress, `[w]` waiting, `[x]` done |
| Priority | `❗` στην αρχή |
| Τύπος | `📅` meeting, `📞` call, `✉️` email, τίποτα = task |
| Άτομο / label | `@handle`, `#label` |
| Follow-up | `⏰YYYY-MM-DD` |
| Id γραμμής | `^xxxxx` στο τέλος, δημιουργείται αυτόματα όταν η γραμμή γίνει task |

- Συνημμένες σημειώσεις γραμμής: `data/notes/<id>.md`. Έτσι ακολουθούν τη γραμμή όταν αυτή μεταφέρεται σε άλλη ημέρα ή σελίδα.
- Χρώμα και highlight: inline HTML (`<span style>`, `<mark>`). Εικόνα με resize: `<img width>`.
- Journal: `notebooks/Journal/<έτος>/<YYYY-MM>.md`, με ενότητες `## YYYY-MM-DD Ημέρα`, νεότερη πάνω.
- Επαφές: `people/<handle>.md` με frontmatter (name, role, team, company, email, phone, areas) και ελεύθερες σημειώσεις.
- Χρόνος: `timelog.jsonl` (μία ολοκληρωμένη εγγραφή ανά γραμμή αρχείου) και `state.json` για το ενεργό χρονόμετρο.
- Σειρά notebooks, tabs και pages: αλφαβητική στη φάση 1.

## Βήματα

### M0 — Σκελετός και έλεγχος ρίσκων
- [x] `git init`, `.gitignore`, δομή φακέλων, `package.json` με `engines: >=23.5`
- [x] Server που σερβίρει το `dist/`, και `start.cmd` που ανοίγει παράθυρο app mode
- [ ] Έλεγχος: τα `Ctrl+1`, `Ctrl+2`, `Ctrl+K` φτάνουν στη σελίδα σε app mode (Edge και Chrome)
- [x] Έλεγχος: Markdown ↔ TipTap round trip για formatting, χρώμα, highlight, εικόνα, γραμμή-task
- [x] Απόφαση: επίσημο `@tiptap/markdown` ή δικός μας serializer, ανάλογα με το αποτέλεσμα

### M1 — Αποθήκευση και API
- [ ] CRUD για notebooks, tabs, pages (δημιουργία, μετονομασία, μετακίνηση, διαγραφή), με καθαρισμό ονομάτων για Windows
- [x] Ανάγνωση και εγγραφή σελίδας με έλεγχο έκδοσης
- [x] Upload εικόνων στο `assets/`
- [x] File watcher και SSE, με αγνόηση των δικών μας εγγραφών
- [x] Αρχικό περιεχόμενο στην πρώτη εκκίνηση (Journal, Team, Responsibilities, Backlog, Tools, Links)
- [x] Tests με `node:test`

### M2 — Editor
- [x] Πλοήγηση: notebooks, tabs, λίστα σελίδων
- [x] TipTap με links, bold, italics, χρώμα, highlight, bullets, αρίθμηση
- [x] Εικόνες: paste από clipboard και resize
- [x] Autosave, και χειρισμός εξωτερικής αλλαγής (reload αν δεν υπάρχουν μη αποθηκευμένες αλλαγές, αλλιώς ειδοποίηση)
- [x] Tests round trip

### M3 — Γραμμές-tasks
- [x] `shared/rowSyntax.js`: parse και serialize γραμμής, κοινό σε server και web, με tests
- [x] `Ctrl+1` (checkbox κυκλικά) και `Ctrl+2` (priority)
- [x] Τύπος γραμμής, status, labels, follow-up, αυτόματο id
- [x] Συνημμένες σημειώσεις σε αιωρούμενο παράθυρο με μετακίνηση και resize

### M4 — Index, αναζήτηση, όψεις
- [x] Index στη μνήμη (σελίδες, γραμμές, άτομα), ενημερώνεται από τον watcher
- [x] `Ctrl+K`: αναζήτηση με μετάβαση στη σελίδα και τη γραμμή
- [x] List view με φίλτρα (status, label, άτομο, ημέρα/εβδομάδα)
- [x] Kanban με drag και shortcuts. Η αλλαγή status γράφεται στη γραμμή του αρχείου από τον server

### M5 — Time tracking
- [x] Start/stop ανά γραμμή, ένα ενεργό χρονόμετρο, ένδειξη στην κεφαλίδα
- [x] Χειροκίνητη καταχώριση χρόνου
- [x] Εμφάνιση συνολικού χρόνου στη γραμμή και στις όψεις

### M6 — Journal και quick capture
- [x] Ενέργεια "Νέα ημέρα": ενότητα στην κορυφή και μεταφορά ανοιχτών tasks. Νέα σελίδα στην αλλαγή μήνα
- [x] Quick capture προς τη σημερινή ημέρα
- [x] Tests για αλλαγή ημέρας, μήνα και έτους

### M7 — People
- [x] `@` autocomplete, με δημιουργία νέας επαφής επί τόπου
- [x] Κατάλογος επαφών και lookup με όνομα ή θέμα
- [x] Σελίδα ατόμου: στοιχεία, σημειώσεις, όλες οι αναφορές του

### M8 — Πακετάρισμα και επαλήθευση
- [ ] Build του `dist/` και έλεγχος ότι το αποθηκευμένο build είναι το τρέχον
- [x] Εκτέλεση server και tests σε Node 23.5.0 (όχι μόνο στο 24.5 αυτού του μηχανήματος)
- [x] Δοκιμή σε καθαρό αντίγραφο του φακέλου χωρίς `node_modules`
- [x] Έλεγχος όλης της ροής στον browser: σελίδα, task, kanban, χρονόμετρο, νέα ημέρα, επαφή
- [x] Έλεγχος ότι αλλαγή αρχείου από εξωτερικό editor εμφανίζεται ζωντανά
- [x] `README.md` με οδηγίες εκκίνησης και περιγραφή της μορφής δεδομένων για το Claude Code

## Ρίσκα

1. **Markdown round trip.** Αν ο editor αλλοιώνει το αρχείο σε κάθε save, χαλάει και το git ιστορικό και η συνεργασία με το Claude Code. Ελέγχεται στο M0, πριν χτιστεί οτιδήποτε πάνω του.
2. **Shortcuts του browser.** Τα `Ctrl+1` και `Ctrl+2` αλλάζουν tab σε κανονικό παράθυρο. Σε app mode αναμένεται να φτάνουν στη σελίδα. Ελέγχεται στο M0. Αν δεν δουλεύει, χρειάζονται άλλα πλήκτρα.
3. **Ταυτόχρονη επεξεργασία** από UI και Claude Code. Καλύπτεται με τον έλεγχο έκδοσης στο save.

## Εκτός φάσης 1

Dashboard, calendar, recurring reminders, templates, skills, χειροκίνητη σειρά σελίδων, δικές σου στήλες kanban.

## Review

Υλοποιήθηκε όλη η φάση 1. Επαληθεύτηκε με:

- 8 αυτόματα tests (Markdown round trip, σύνταξη γραμμών, journal, API), σε Node 24 και σε Node 23.5.0.
- Έλεγχο όλης της ροής στον browser: editor, tasks, kanban, χρονόμετρο, σημειώσεις γραμμής, εικόνες, αναζήτηση, καταχώριση, νέα ημέρα, επαφές, ζωντανή ενημέρωση από εξωτερική αλλαγή αρχείου.
- Πραγματικά πλήκτρα `Ctrl+1` και `Ctrl+2` σε παράθυρο Edge app mode.
- Καθαρό clone χωρίς `node_modules` σε Node 23.5.0.
- Εκκίνηση μέσω `start.cmd`.

Αποφάσεις που διαφέρουν από το αρχικό πλάνο:

- Δικός μας μετατροπέας Markdown αντί για το `@tiptap/markdown`, με κανόνα "μία γραμμή αρχείου = ένα block". Δίνει ακριβές round trip και επιτρέπει στον server να αλλάζει γραμμές απευθείας.
- Τα `@handle`, `#label`, `⏰ημερομηνία` είναι απλό κείμενο που χρωματίζεται, όχι ειδικά στοιχεία του editor.
- Drag στο kanban με το native HTML5 API, χωρίς βιβλιοθήκη.

Εκκρεμότητες:

- Η μετακίνηση σελίδας σε άλλο tab υπάρχει στο API αλλά όχι στο UI.
- Τα shortcuts δεν ελέγχθηκαν σε Chrome app mode, μόνο σε Edge. Το `Ctrl+K` και το `Ctrl+3` ελέγχθηκαν μόνο με συνθετικά πλήκτρα.
- Δεν υπάρχει αυτόματος έλεγχος ότι το `dist/` αντιστοιχεί στον τρέχοντα κώδικα: μετά από αλλαγή στο `web/` χρειάζεται `npm run build` πριν το commit.
- Δεν υπάρχουν tests για το UI.

---

# Φάση 2

Υλοποιήθηκε στο branch `feature/phase-2` (2026-12-29).

- [x] Κοινός κώδικας: ημερομηνίες, υπενθυμίσεις, αναφορές χρόνου (`shared/dates.js`, `shared/reminders.js`, `shared/report.js`)
- [x] Recurring reminders: αποθήκευση σε `reminders.json`, όψη, ένδειξη στο μενού, μεταφορά στο journal
- [x] Dashboard: χρόνος ανά ημέρα, τύπο, label, task, follow-ups, waiting, υπενθυμίσεις
- [x] Calendar: μηνιαία προβολή με tasks, follow-ups, υπενθυμίσεις, χρόνο ανά ημέρα
- [x] Templates: notebook `Templates`, εισαγωγή από τη γραμμή εργαλείων και σε κενή σελίδα
- [x] Μετακίνηση σελίδας σε άλλο tab (εκκρεμότητα της φάσης 1)
- [x] Εργαλείο γραμμής εντολών `tools/mynotes.js` για τα skills
- [x] Skills: `morning-coffee`, `wrap-up-day`, `wrap-up-week`, `wrap-up-month`
- [x] Οδηγίες: `docs/data-format.md`, `CLAUDE.md`, README

## Αποφάσεις

- Τα πρότυπα είναι κανονικές σελίδες ενός notebook, ώστε να αλλάζουν με τον ίδιο editor και να μπαίνουν στο backup χωρίς ειδικό χειρισμό.
- Το dashboard και το CLI χρησιμοποιούν τον ίδιο κώδικα αναφορών, άρα τα skills βλέπουν τους ίδιους αριθμούς με το UI.
- Δεν καταγράφεται ημερομηνία ολοκλήρωσης. Ένα task θεωρείται ότι έκλεισε την ημέρα του journal στην οποία βρίσκεται, επειδή τα ανοιχτά μεταφέρονται κάθε πρωί.
- Τα γραφήματα είναι δικά μας (HTML και CSS), χωρίς βιβλιοθήκη.
