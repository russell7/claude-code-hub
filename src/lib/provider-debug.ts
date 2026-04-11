import { redactRequestBody } from "@/lib/utils/message-redaction";

const SENSITIVE_HEADER_NAMES = new Set([
  "authorization",
  "proxy-authorization",
  "x-api-key",
  "api-key",
  "x-goog-api-key",
  "cookie",
  "set-cookie",
]);

const QUERY_PARAM_MASK_PATTERNS = [/token/i, /key/i, /secret/i, /auth/i];

function shouldIncludeHeader(name: string): boolean {
  const lowerName = name.toLowerCase();
  return (
    SENSITIVE_HEADER_NAMES.has(lowerName) ||
    lowerName === "accept" ||
    lowerName === "accept-encoding" ||
    lowerName === "content-type" ||
    lowerName === "content-length" ||
    lowerName === "host" ||
    lowerName === "user-agent" ||
    lowerName === "connection" ||
    lowerName === "transfer-encoding" ||
    lowerName === "openai-beta" ||
    lowerName === "anthropic-version" ||
    lowerName === "anthropic-beta" ||
    lowerName === "idempotency-key" ||
    lowerName.startsWith("x-openai-") ||
    lowerName.startsWith("openai-") ||
    lowerName.startsWith("x-stainless-") ||
    lowerName.startsWith("cf-")
  );
}

function maskSecret(value: string): string {
  if (!value) return "(empty)";
  if (value.length <= 8) return "*".repeat(value.length);
  return `${value.slice(0, 4)}***${value.slice(-4)}`;
}

function maskHeaderValue(name: string, value: string): string {
  const lowerName = name.toLowerCase();
  if (lowerName === "authorization") {
    const bearerMatch = /^Bearer\s+(.+)$/i.exec(value);
    if (bearerMatch) {
      return `Bearer ${maskSecret(bearerMatch[1])}`;
    }
    return maskSecret(value);
  }

  if (SENSITIVE_HEADER_NAMES.has(lowerName)) {
    return maskSecret(value);
  }

  return value;
}

export function isProviderRequestCompareDebugEnabled(): boolean {
  return process.env.DEBUG_PROVIDER_REQUEST_COMPARE === "true";
}

export function buildDebugHeaderSnapshot(
  headers: Headers | Record<string, string> | undefined
): Record<string, string> {
  if (!headers) return {};

  const source = headers instanceof Headers ? Object.fromEntries(headers.entries()) : headers;
  const snapshot: Record<string, string> = {};

  for (const [name, value] of Object.entries(source)) {
    if (!shouldIncludeHeader(name)) continue;
    snapshot[name] = maskHeaderValue(name, String(value));
  }

  return snapshot;
}

export function sanitizeDebugUrl(url: string): string {
  try {
    const parsed = new URL(url);
    for (const [key, value] of parsed.searchParams.entries()) {
      if (QUERY_PARAM_MASK_PATTERNS.some((pattern) => pattern.test(key))) {
        parsed.searchParams.set(key, maskSecret(value));
      }
    }
    return parsed.toString();
  } catch {
    return url;
  }
}

export function buildDebugBodyPreview(body: unknown, maxLength: number = 1200): string {
  if (body == null) return "(empty)";

  let normalized: unknown = body;
  if (typeof body === "string") {
    try {
      normalized = JSON.parse(body);
    } catch {
      normalized = body;
    }
  }

  let preview: string;
  if (typeof normalized === "string") {
    preview = normalized;
  } else {
    try {
      preview = JSON.stringify(redactRequestBody(normalized));
    } catch {
      preview = String(normalized);
    }
  }

  return preview.length > maxLength ? `${preview.slice(0, maxLength)}…` : preview;
}

export function buildDebugResponsePreview(body: string, maxLength: number = 1200): string {
  if (!body) return "(empty)";
  return body.length > maxLength ? `${body.slice(0, maxLength)}…` : body;
}
