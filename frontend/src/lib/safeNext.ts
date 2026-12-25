/** Where to go after sign-in. Only paths inside the app, so a link cannot send people elsewhere. */
export function safeNext(next: string | null): string {
  return next && /^\/app(\/[\w-]+)*$/.test(next) ? next : '/app'
}
