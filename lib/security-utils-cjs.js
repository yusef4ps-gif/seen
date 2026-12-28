function buildContentSecurityPolicy(frameAncestors = "'none'") {
  const scriptSrc = [
    "'self'",
    "'unsafe-inline'",
    "'wasm-unsafe-eval'",
    ...(process.env.NODE_ENV !== 'production' ? ["'unsafe-eval'"] : []),
    'https://accounts.google.com',
    'https://apis.google.com',
    'https://challenges.cloudflare.com',
    'https://static.remove.bg',
    'https://cdn.jsdelivr.net',
  ].join(' ');

  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    "connect-src 'self' blob: https://accounts.google.com https://oauth2.googleapis.com https://challenges.cloudflare.com https://cdn.jsdelivr.net https://static.remove.bg https://api.iconify.design",
    "frame-src 'self' https://accounts.google.com https://challenges.cloudflare.com",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    `frame-ancestors ${frameAncestors}`,
  ].join('; ');
}

module.exports = {
  buildContentSecurityPolicy,
};
