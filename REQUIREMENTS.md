# MyNotes — Requirements

Προσωπική εφαρμογή σημειώσεων και διαχείρισης δουλειάς, τύπου OneNote, για έναν χρήστη, εντελώς τοπική.

Κατάσταση: **εγκρίθηκε** (2026-12-29). Πλάνο υλοποίησης: `tasks/todo.md`

## 1. Πλαίσιο

- Ένας χρήστης, team lead 9 engineers, με πολλή δουλειά management εκτός Jira.
- Όλα τοπικά. Security, deployment και πολλαπλοί χρήστες είναι εκτός scope.
- Τρέχει σε Windows χωρίς δικαιώματα διαχειριστή, με διπλό κλικ.

## 2. Stack

| Κομμάτι | Απόφαση |
|---|---|
| Runtime | Node **23.5** (ελάχιστη έκδοση-στόχος) |
| Server | Τοπικός HTTP server σε σκέτη JavaScript (ESM), μόνο με built-in modules του Node |
| Frontend | React + TipTap, χτισμένο με Vite. Το build αποθηκεύεται στο repo |
| Εκκίνηση | `start.cmd`: σηκώνει τον server και ανοίγει Edge/Chrome σε app mode |
| Αποθήκευση | Αρχεία σε φάκελο δεδομένων. Καμία βάση |
| Αναζήτηση | Index στη μνήμη, χτίζεται στην εκκίνηση και ενημερώνεται με file watching |

Στο laptop της δουλειάς δεν πρέπει να χρειάζεται `npm install` ούτε build: αντιγραφή του φακέλου και διπλό κλικ.

Ο server δεν χρησιμοποιεί TypeScript, γιατί το Node 23.5 δεν το τρέχει χωρίς flag.

## 3. Αποθήκευση

```
data/
  notebooks/<notebook>/<tab>/<page>.md   # μία σελίδα = ένα Markdown αρχείο
  assets/                                # εικόνες
  notes/<id>.md                          # συνημμένες σημειώσεις γραμμών
  people/<όνομα>.md                      # contacts
  timelog.jsonl                          # εγγραφές χρόνου
  reminders.json                         # recurring reminders
```

- Κάθε γραμμή με metadata έχει σταθερό id, ώστε να συνδέεται με time logs και συνημμένες σημειώσεις.
- Τα metadata της γραμμής (status, priority, τύπος, labels, `@person`, ημερομηνίες) γράφονται μέσα στο Markdown σε αναγνώσιμη μορφή.
- Ο server παρακολουθεί τον φάκελο: αλλαγές από εξωτερικό εργαλείο (Claude Code) εμφανίζονται στο UI χωρίς refresh.
- Ο φάκελος `data/` μπορεί να μπει σε git για backup και ιστορικό.

## 4. Λειτουργίες — Φάση 1

### 4.1 Δομή και editor
- Notebooks → tabs → pages, με δημιουργία, μετονομασία, μετακίνηση, διαγραφή.
- Έγγραφο βασισμένο σε γραμμές (όχι ελεύθερος καμβάς).
- Formatting: links, bold, italics, χρώμα κειμένου, highlight, bullets, αρίθμηση.
- Εικόνες: paste από clipboard, resize.

### 4.2 Γραμμές-tasks
- `Ctrl+1`: κυκλικά χωρίς checkbox → checkbox → checked → χωρίς checkbox.
- `Ctrl+2`: προσθήκη ή αφαίρεση priority (❗).
- Τύπος γραμμής: task, meeting, call, email (με αντίστοιχο εικονίδιο).
- Status: `backlog`, `todo`, `in progress`, `waiting`, `done`. Το checkbox αντιστοιχεί σε `todo`, το checked σε `done`.
- Labels (`#label`), reference σε Jira ως απλό κείμενο/link (χωρίς sync).
- Ημερομηνία follow-up, κυρίως για `waiting` (delegation, απαντήσεις που εκκρεμούν).
- Συνημμένες σημειώσεις ανά γραμμή: ανοίγουν σε παράθυρο πάνω από τη σελίδα, με μετακίνηση και resize.

### 4.3 Time tracking
- Ανά γραμμή-task οποιουδήποτε τύπου.
- Start/stop ή χειροκίνητη καταχώριση χρόνου.
- Ένα ενεργό χρονόμετρο κάθε φορά. Το start σε άλλη γραμμή σταματά το προηγούμενο.

### 4.4 Μηνιαίο journal
- Μία σελίδα ανά μήνα (π.χ. `2026-12`), όχι ανά ημέρα.
- Κάθε νέα ημέρα προστίθεται ως ενότητα **στην κορυφή**, άρα η σελίδα είναι ταξινομημένη από το τέλος του μήνα προς την αρχή.
- Ενέργεια "Νέα ημέρα": δημιουργεί την ενότητα και μεταφέρει σε αυτήν τα ανοιχτά tasks της προηγούμενης. Στην αλλαγή μήνα δημιουργείται η νέα σελίδα.

### 4.5 People και contact points
- `@όνομα` σε οποιαδήποτε γραμμή, με autocomplete.
- Κατάλογος επαφών: όνομα, ρόλος, ομάδα/εταιρεία, email, τηλέφωνο, τομείς ευθύνης, σημειώσεις.
- Lookup: αναζήτηση με όνομα **ή με θέμα** ("ποιος είναι υπεύθυνος για το Χ").
- Σελίδα ανά άτομο: στοιχεία επαφής και όλες οι αναφορές του (1:1, delegations, feedback, meetings).

### 4.6 Αναζήτηση και capture
- `Ctrl+K`: καθολική αναζήτηση σε σελίδες, tasks, links, άτομα.
- Quick capture: shortcut που προσθέτει γραμμή στη σημερινή ημέρα του journal.

### 4.7 Όψεις tasks
- List view (default): όλα τα tasks από όλες τις σελίδες, με φίλτρα (status, label, άτομο, ημέρα/εβδομάδα).
- Kanban: ίδια δεδομένα, στήλες ανά status, drag και shortcuts για μετακίνηση. Η μετακίνηση αλλάζει το status της γραμμής στο αρχείο.

## 5. Λειτουργίες — Φάση 2

- Dashboard: χρόνος ανά ημέρα, εβδομάδα, task, label, τύπο. Εκπρόθεσμα και follow-ups.
- Calendar view.
- Recurring reminders (π.χ. μηνιαία), ορατά μέσα στην εφαρμογή.
- Templates: 1:1, meeting notes, weekly review.
- Claude Code skills πάνω στον φάκελο `data/`:
  - `morning-coffee`: agenda ημέρας με προτεραιότητες.
  - `wrap-up-day`: ενημέρωση agenda, χρόνοι, κατηγοριοποίηση, προετοιμασία επόμενης ημέρας.
  - `wrap-up-week`: νέα responsibilities, κατανομή χρόνου, metrics, highlights.
  - `wrap-up-month`: υπενθύμιση οργάνωσης meetings.

## 6. Εκτός scope

- Integration με Outlook και Teams (καλύπτεται με quick capture και follow-ups).
- Sync με Jira.
- Windows notifications με κλειστή εφαρμογή.
- AI μέσα στην εφαρμογή. Το AI δουλεύει εξωτερικά, μέσω Claude Code στα αρχεία.
- Πολλαπλοί χρήστες, cloud, authentication.

## 7. Αρχικό περιεχόμενο

Notebooks που δημιουργούνται στην πρώτη εκκίνηση: Journal, Team (1:1 ανά engineer), Responsibilities, Backlog ιδεών, Tools & cheatsheets, Links.

## 8. Παραδοχές (επιβεβαιώθηκαν)

1. Τα πέντε status είναι σταθερά (όχι δικές σου στήλες) στη φάση 1.
2. Η "Νέα ημέρα" **μεταφέρει** τα ανοιχτά tasks στη νέα ημέρα, δεν τα αντιγράφει.
3. Τα links αποθηκεύονται ως κανονικές γραμμές σε σελίδες και βρίσκονται μέσω αναζήτησης, χωρίς ξεχωριστό bookmark manager.
4. Η εφαρμογή μεταφέρεται στο laptop της δουλειάς ως φάκελος (zip ή git).
