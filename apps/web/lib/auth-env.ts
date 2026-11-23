/** Whether "Sign in with GitHub" is configured (both OAuth app credentials present). */
export function githubLoginEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.AUTH_GITHUB_ID?.trim() && env.AUTH_GITHUB_SECRET?.trim());
}
