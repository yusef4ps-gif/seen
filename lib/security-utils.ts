const SENSITIVE_DOTFILE_PATTERNS = [
  /^\/\.env(\.|$)/i,
  /^\/\.git(\/|$)/i,
  /^\/\.hg(\/|$)/i,
  /^\/\.svn(\/|$)/i,
  /^\/\.htaccess$/i,
  /^\/\.htpasswd$/i,
  /^\/\.ds_store$/i,
  /^\/wp-(admin|login|content|includes)(\/|$|\.php$)/i,
  /^\/(phpinfo|xmlrpc)\.php$/i,
];

const INTERNAL_ERROR_LEAK_PATTERNS = [
  /prisma/i,
  /sql/i,
  /postgres/i,
  /supabase/i,
  /select\s+.*\s+from/i,
  /insert\s+into/i,
  /unique constraint/i,
  /foreign key/i,
  /econnrefused/i,
  /etimedout/i,
  /enotfound/i,
  /[a-zA-Z]:\\\\/,
  /\/var\/task\//,
  /node_modules/,
];

export function isSensitiveScannerPath(pathname: string): boolean {
  const normalized = String(pathname || '').trim();
  if (!normalized) return false;
  return SENSITIVE_DOTFILE_PATTERNS.some((rx) => rx.test(normalized));
}

export function toSafeClientError(
  error: unknown,
  fallbackMessage = 'حدث خطأ غير متوقع، يرجى المحاولة مرة أخرى.'
): string {
  const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const trimmed = raw.trim();
  if (!trimmed) return fallbackMessage;
  if (trimmed.length > 220) return fallbackMessage;
  if (INTERNAL_ERROR_LEAK_PATTERNS.some((rx) => rx.test(trimmed))) {
    return fallbackMessage;
  }
  return trimmed;
}

export { buildContentSecurityPolicy } from './security-utils-cjs';
