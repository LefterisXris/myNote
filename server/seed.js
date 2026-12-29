// Αρχικό περιεχόμενο στην πρώτη εκκίνηση (μόνο αν δεν υπάρχει κανένα notebook).
import fs from 'node:fs';
import { writeAtomic } from './store.js';
import { serializeTable, DEFAULT_COLUMNS } from '../shared/table.js';
import { dayHeading, journalPath, localDate } from './journal.js';

const TEMPLATES = {
  'Templates/Γενικά/1-1.md': `## {{date}} 1-1
**Πώς πάει:**
**Θέματα που έφερε:**
**Feedback που έδωσα:**
**Ανάπτυξη και στόχοι:**
**Ενέργειες:**
[ ] 
`,
  'Templates/Γενικά/Meeting notes.md': `## {{date}} Meeting: 
**Συμμετέχοντες:** 
**Θέματα:**
- 
**Αποφάσεις:**
- 
**Ενέργειες:**
[ ] 
`,
  'Templates/Γενικά/Weekly review.md': `# Εβδομάδα {{week}}
**Highlights:**
- 
**Τι δεν πήγε καλά:**
- 
**Πού πήγε ο χρόνος:**
**Νέα responsibilities:**
**Προτεραιότητες επόμενης εβδομάδας:**
[ ] 
`,
};

/** Δημιουργεί το notebook Templates με τα βασικά πρότυπα, αν λείπει ολόκληρο. */
export function ensureTemplates(store) {
  if (fs.existsSync(store.pageFile('Templates/x.md').replace(/x\.md$/, ''))) return;
  for (const [rel, content] of Object.entries(TEMPLATES)) writeAtomic(store.pageFile(rel), content);
}

/** Το notebook όπου ο χρήστης γράφει ποιος είναι και τι θέλει. Το διαβάζουν και τα skills. */
export const CONTEXT_NOTEBOOK = 'Me';
const CONTEXT = {
  'Me/Context/1 Ποιος είμαι.md': `# Ποιος είμαι
*Γράψε ελεύθερα. Οι πλάγιες γραμμές είναι ερωτήσεις-οδηγοί: σβήσε τες ή απάντησε από κάτω.*

## Ρόλος
*Τι ρόλο έχω, σε ποια εταιρεία και ομάδα, σε ποιον αναφέρομαι;*

## Ομάδα
*Πόσα άτομα έχω, με ποιες ειδικότητες, τι ισχύει για τον καθένα;*

## Καθημερινότητα
*Πώς μοιάζει μια τυπική εβδομάδα μου; Τι μου τρώει τον περισσότερο χρόνο;*
`,
  'Me/Context/2 Στόχοι.md': `# Στόχοι

## Φέτος
*Τι θέλω να έχω πετύχει ως το τέλος της χρονιάς;*

## Αυτό το τρίμηνο
*Οι δύο ή τρεις στόχοι που μετράνε τώρα.*

## Τι θέλω να βελτιώσω
*Π.χ. delegation, διαχείριση email, χρόνος για στρατηγική δουλειά.*
`,
  'Me/Context/3 Project.md': `# Το project μου

## Τι είναι
*Σκοπός, πελάτης, βασικά παραδοτέα, χρονοδιάγραμμα.*

## Άνθρωποι και ρόλοι
*Ποιοι είναι οι βασικοί συνομιλητές μου και τι περιμένει ο καθένας.*

## Τεχνολογίες και εργαλεία
*Stack, περιβάλλοντα, Jira project, κανάλια επικοινωνίας.*

## Κίνδυνοι και ανοιχτά θέματα
*Τι με ανησυχεί αυτή την περίοδο.*
`,
  'Me/Context/4 Τρόπος δουλειάς.md': `# Τρόπος δουλειάς

## Προτιμήσεις
*Πώς θέλω να οργανώνεται η ημέρα μου; Πότε κάνω δουλειά συγκέντρωσης;*

## Κανόνες προτεραιότητας
*Τι προηγείται όταν συγκρούονται πράγματα;*

## Οδηγίες για τον βοηθό (LLM)
*Πώς θέλω να μου μιλάει, τι να προσέχει, τι να μην κάνει.*
`,
};

/** Δημιουργεί το notebook Me με σελίδες-οδηγούς, αν λείπει ολόκληρο. */
export function ensureContext(store) {
  if (fs.existsSync(store.pageFile(`${CONTEXT_NOTEBOOK}/x.md`).replace(/x\.md$/, ''))) return;
  for (const [rel, content] of Object.entries(CONTEXT)) writeAtomic(store.pageFile(rel), content);
}

export function seed(store) {
  if (fs.readdirSync(store.dirs.notebooks).length) return;
  const today = localDate();
  const pages = {
    [journalPath(today)]: `${dayHeading(today)}
[ ] Γράψε εδώ τα tasks της ημέρας (Ctrl+1 για checkbox, Ctrl+2 για προτεραιότητα)
`,
    'Team/1-1/Παράδειγμα.md': `# 1-1 με @handle

Μία σελίδα ανά άτομο. Για κάθε νέο 1-1 βάλε το πρότυπο "1-1" από τη γραμμή εργαλείων.
`,
    'Responsibilities/Γενικά/Project.md': `# Responsibilities στο project

`,
    'Responsibilities/Γενικά/Εταιρεία.md': `# Responsibilities στην εταιρεία

`,
    'Backlog/Ιδέες/Ιδέες.md': `# Backlog ιδεών
[b] Πρώτη ιδέα
`,
    'Tools/Cheatsheets/PowerShell.md': `# PowerShell

\`\`\`powershell
Get-ChildItem -Recurse -Filter *.log
\`\`\`
`,
    'Links/Γενικά/Links.table.json': serializeTable({
      columns: DEFAULT_COLUMNS,
      rows: [['Παράδειγμα', 'https://example.com', 'docs', 'Σβήσε αυτή τη γραμμή και βάλε τα δικά σου links']],
    }),
  };
  for (const [rel, content] of Object.entries(pages)) writeAtomic(store.pageFile(rel), content);
}
