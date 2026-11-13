/** Letters may be mixed with numbers and symbols. A name with no letters is discouraged, not refused. */
export function nameDiscouraged(name: string): boolean {
  const text = name.trim();
  if (!text) return false;
  return !/\p{L}/u.test(text);
}
