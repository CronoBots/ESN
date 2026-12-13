/** Motif officiel enregistré avec une disqualification, sans le préfixe de présentation. */
export function disqualificationReason(notes?: string): string | undefined {
  if (!notes) return undefined;
  const reason = /^\s*(?:disqualification|dsq|dq)\s*:\s*(.*?)\s*$/i.exec(notes)?.[1]?.trim();
  return reason || undefined;
}
