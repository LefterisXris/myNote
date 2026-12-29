// Αρχικό περιεχόμενο στην πρώτη εκκίνηση (μόνο αν δεν υπάρχει κανένα notebook).
import fs from 'node:fs';
import { writeAtomic } from './store.js';
import { dayHeading, journalPath, localDate } from './journal.js';

export function seed(store) {
  if (fs.readdirSync(store.dirs.notebooks).length) return;
  const today = localDate();
  const pages = {
    [journalPath(today)]: `${dayHeading(today)}
- [ ] Γράψε εδώ τα tasks της ημέρας (Ctrl+1 για checkbox, Ctrl+2 για προτεραιότητα)
`,
    'Team/1-1/Πρότυπο 1-1.md': `# 1-1 με @handle

## YYYY-MM-DD
**Πώς πάει:**
**Θέματα που έφερε:**
**Feedback που έδωσα:**
**Ανάπτυξη και στόχοι:**
**Ενέργειες:**
- [ ]
`,
    'Responsibilities/Γενικά/Project.md': `# Responsibilities στο project

`,
    'Responsibilities/Γενικά/Εταιρεία.md': `# Responsibilities στην εταιρεία

`,
    'Backlog/Ιδέες/Ιδέες.md': `# Backlog ιδεών
- [b] Πρώτη ιδέα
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
