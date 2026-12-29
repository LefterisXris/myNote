# MyNotes — Πλάνο υλοποίησης Φάσης 1

Βάση: `REQUIREMENTS.md` (εγκρίθηκε 2026-12-29). Κατάσταση πλάνου: **προς έγκριση**.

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
- [ ] ❗ 📅 Sync με vendor @maria #project-x ABC-123 ⏰2027-01-05 ^k3f9a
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
- [ ] `git init`, `.gitignore`, δομή φακέλων, `package.json` με `engines: >=23.5`
- [ ] Server που σερβίρει το `dist/`, και `start.cmd` που ανοίγει παράθυρο app mode
- [ ] Έλεγχος: τα `Ctrl+1`, `Ctrl+2`, `Ctrl+K` φτάνουν στη σελίδα σε app mode (Edge και Chrome)
- [ ] Έλεγχος: Markdown ↔ TipTap round trip για formatting, χρώμα, highlight, εικόνα, γραμμή-task
- [ ] Απόφαση: επίσημο `@tiptap/markdown` ή δικός μας serializer, ανάλογα με το αποτέλεσμα

### M1 — Αποθήκευση και API
- [ ] CRUD για notebooks, tabs, pages (δημιουργία, μετονομασία, μετακίνηση, διαγραφή), με καθαρισμό ονομάτων για Windows
- [ ] Ανάγνωση και εγγραφή σελίδας με έλεγχο έκδοσης
- [ ] Upload εικόνων στο `assets/`
- [ ] File watcher και SSE, με αγνόηση των δικών μας εγγραφών
- [ ] Αρχικό περιεχόμενο στην πρώτη εκκίνηση (Journal, Team, Responsibilities, Backlog, Tools, Links)
- [ ] Tests με `node:test`

### M2 — Editor
- [ ] Πλοήγηση: notebooks, tabs, λίστα σελίδων
- [ ] TipTap με links, bold, italics, χρώμα, highlight, bullets, αρίθμηση
- [ ] Εικόνες: paste από clipboard και resize
- [ ] Autosave, και χειρισμός εξωτερικής αλλαγής (reload αν δεν υπάρχουν μη αποθηκευμένες αλλαγές, αλλιώς ειδοποίηση)
- [ ] Tests round trip

### M3 — Γραμμές-tasks
- [ ] `shared/rowSyntax.js`: parse και serialize γραμμής, κοινό σε server και web, με tests
- [ ] `Ctrl+1` (checkbox κυκλικά) και `Ctrl+2` (priority)
- [ ] Τύπος γραμμής, status, labels, follow-up, αυτόματο id
- [ ] Συνημμένες σημειώσεις σε αιωρούμενο παράθυρο με μετακίνηση και resize

### M4 — Index, αναζήτηση, όψεις
- [ ] Index στη μνήμη (σελίδες, γραμμές, άτομα), ενημερώνεται από τον watcher
- [ ] `Ctrl+K`: αναζήτηση με μετάβαση στη σελίδα και τη γραμμή
- [ ] List view με φίλτρα (status, label, άτομο, ημέρα/εβδομάδα)
- [ ] Kanban με drag και shortcuts. Η αλλαγή status γράφεται στη γραμμή του αρχείου από τον server

### M5 — Time tracking
- [ ] Start/stop ανά γραμμή, ένα ενεργό χρονόμετρο, ένδειξη στην κεφαλίδα
- [ ] Χειροκίνητη καταχώριση χρόνου
- [ ] Εμφάνιση συνολικού χρόνου στη γραμμή και στις όψεις

### M6 — Journal και quick capture
- [ ] Ενέργεια "Νέα ημέρα": ενότητα στην κορυφή και μεταφορά ανοιχτών tasks. Νέα σελίδα στην αλλαγή μήνα
- [ ] Quick capture προς τη σημερινή ημέρα
- [ ] Tests για αλλαγή ημέρας, μήνα και έτους

### M7 — People
- [ ] `@` autocomplete, με δημιουργία νέας επαφής επί τόπου
- [ ] Κατάλογος επαφών και lookup με όνομα ή θέμα
- [ ] Σελίδα ατόμου: στοιχεία, σημειώσεις, όλες οι αναφορές του

### M8 — Πακετάρισμα και επαλήθευση
- [ ] Build του `dist/` και έλεγχος ότι το αποθηκευμένο build είναι το τρέχον
- [ ] Εκτέλεση server και tests σε Node 23.5.0 (όχι μόνο στο 24.5 αυτού του μηχανήματος)
- [ ] Δοκιμή σε καθαρό αντίγραφο του φακέλου χωρίς `node_modules`
- [ ] Έλεγχος όλης της ροής στον browser: σελίδα, task, kanban, χρονόμετρο, νέα ημέρα, επαφή
- [ ] Έλεγχος ότι αλλαγή αρχείου από εξωτερικό editor εμφανίζεται ζωντανά
- [ ] `README.md` με οδηγίες εκκίνησης και περιγραφή της μορφής δεδομένων για το Claude Code

## Ρίσκα

1. **Markdown round trip.** Αν ο editor αλλοιώνει το αρχείο σε κάθε save, χαλάει και το git ιστορικό και η συνεργασία με το Claude Code. Ελέγχεται στο M0, πριν χτιστεί οτιδήποτε πάνω του.
2. **Shortcuts του browser.** Τα `Ctrl+1` και `Ctrl+2` αλλάζουν tab σε κανονικό παράθυρο. Σε app mode αναμένεται να φτάνουν στη σελίδα. Ελέγχεται στο M0. Αν δεν δουλεύει, χρειάζονται άλλα πλήκτρα.
3. **Ταυτόχρονη επεξεργασία** από UI και Claude Code. Καλύπτεται με τον έλεγχο έκδοσης στο save.

## Εκτός φάσης 1

Dashboard, calendar, recurring reminders, templates, skills, χειροκίνητη σειρά σελίδων, δικές σου στήλες kanban.

## Review

(συμπληρώνεται στο τέλος)
