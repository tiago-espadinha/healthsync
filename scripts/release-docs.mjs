// Checks that a release document has its section: node scripts/release-docs.mjs <check>
// It proves the section is there and not empty, not that its steps were carried out.
import { readFileSync } from 'node:fs';

const checks = {
  'release-notes': ['CHANGELOG.md', 'Unreleased'],
  rollback: ['docs/DEPLOYMENT.md', 'Rollback'],
  operations: ['docs/DEPLOYMENT.md', 'Operations'],
};
const [file, heading] = checks[process.argv[2]] ?? [];
if (!file) throw new Error(`usage: release-docs.mjs ${Object.keys(checks).join('|')}`);

const body = readFileSync(file, 'utf8').split(/^## /m).find((section) => section.startsWith(`${heading}\n`));
if (!body?.slice(heading.length).trim()) {
  console.error(`FAIL ${file}: no "## ${heading}" section with content`);
  process.exit(1);
}
console.log(`PASS ${file}: ${heading}`);
