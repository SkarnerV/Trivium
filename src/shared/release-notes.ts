/**
 * What a release brought, from the bold lead-ins of its notes' list, such as `- **Side panel:** …`, leaving out
 * the sections that follow, such as Downloads.
 */
export function headlines(notes: string): string {
  const [body = ''] = notes.split(/^#/m, 1);
  return [...body.matchAll(/^\s*[-*]\s+\*\*(.+?)\*\*/gm)]
    .map(match => (match[1] ?? '').replace(/[:.]\s*$/, ''))
    .filter(Boolean)
    .join(' · ');
}
