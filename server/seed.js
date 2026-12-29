// Αρχικό περιεχόμενο στην πρώτη εκκίνηση (μόνο αν δεν υπάρχει κανένα notebook).
import fs from 'node:fs';
import { writeAtomic } from './store.js';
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
    'Links/Γενικά/Links.md': `# Links
- [Παράδειγμα](https://example.com) #docs
`,
  };
  for (const [rel, content] of Object.entries(pages)) writeAtomic(store.pageFile(rel), content);
}
