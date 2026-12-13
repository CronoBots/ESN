/** Motif officiel enregistré avec une disqualification, sans le préfixe de présentation. */
export function disqualificationReason(notes?: string): string | undefined {
  if (!notes) return undefined;
  const text = notes.replace(/\s+/g, ' ').trim();
  const reason = /^(?:disqualification|motif de disqualification|dsq|dq)\s*:\s*(.*?)\s*$/i.exec(text)?.[1]?.trim();
  return reason || text || undefined;
}
