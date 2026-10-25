// Content-Security-Policy with a per-request nonce. Next.js reads the nonce from the request's
// CSP header and stamps it on its own scripts, so every page must render dynamically.
// The browser only talks to our own origin; TMDB images and YouTube trailers are the exceptions.

export function createNonce(): string {
  return btoa(crypto.randomUUID());
}

export function buildCsp(nonce: string, { dev = false }: { dev?: boolean } = {}): string {
  const directives = [
    "default-src 'self'",
    // `strict-dynamic` lets the nonced bootstrap load the chunks it needs; `'self'` is a fallback
    // for browsers that ignore it. React uses eval in development only.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // Inline styles: `style=` attributes (progress bars, swipe transform, toasts) cannot carry a
    // nonce, so style injection is accepted in exchange for a strict script-src.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://image.tmdb.org https://www.themoviedb.org",
    "font-src 'self'",
    "frame-src https://www.youtube-nocookie.com",
    `connect-src 'self'${dev ? " ws: wss:" : ""}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  return directives.join("; ");
}
