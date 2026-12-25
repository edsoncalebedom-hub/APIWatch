export function cn(...parts: unknown[]): string {
  return parts.filter((part) => typeof part === 'string' && part).join(' ')
}
