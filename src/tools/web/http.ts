/** Reference data: HTTP status codes and common MIME types. */
export interface StatusCode {
  code: number
  name: string
  meaning: string
  tip?: string
}

export const STATUS_CODES: StatusCode[] = [
  { code: 100, name: 'Continue', meaning: 'The headers are fine; the client should send the body.' },
  { code: 101, name: 'Switching Protocols', meaning: 'The server agreed to change protocol.', tip: 'Normal for the start of a WebSocket connection.' },
  { code: 103, name: 'Early Hints', meaning: 'Preliminary headers, so the browser can preload while the response is prepared.' },
  { code: 200, name: 'OK', meaning: 'The request succeeded.' },
  { code: 201, name: 'Created', meaning: 'A new resource was created.', tip: 'Return its URL in the Location header.' },
  { code: 202, name: 'Accepted', meaning: 'The work was queued and is not finished yet.', tip: 'Give the client a URL where it can check progress.' },
  { code: 204, name: 'No Content', meaning: 'Success, with no body to return.', tip: 'Calling response.json() on this throws. Check the status first.' },
  { code: 206, name: 'Partial Content', meaning: 'Part of the resource, as asked for by a Range header.', tip: 'Used for video seeking and resumed downloads.' },
  { code: 301, name: 'Moved Permanently', meaning: 'The resource has a new permanent URL.', tip: 'Browsers cache this hard, and may turn POST into GET. Use 308 to keep the method.' },
  { code: 302, name: 'Found', meaning: 'The resource is temporarily at another URL.', tip: 'Clients often turn POST into GET. Use 307 to keep the method.' },
  { code: 303, name: 'See Other', meaning: 'Fetch the result from another URL with GET.', tip: 'The right redirect after a form submission.' },
  { code: 304, name: 'Not Modified', meaning: 'The cached copy is still good.', tip: 'Sent in reply to If-None-Match or If-Modified-Since.' },
  { code: 307, name: 'Temporary Redirect', meaning: 'Temporarily at another URL; repeat with the same method and body.' },
  { code: 308, name: 'Permanent Redirect', meaning: 'Permanently at another URL; repeat with the same method and body.' },
  { code: 400, name: 'Bad Request', meaning: 'The server could not understand the request.', tip: 'Check for malformed JSON, a missing field or a wrong Content-Type.' },
  { code: 401, name: 'Unauthorized', meaning: 'The client is not authenticated.', tip: 'Check for a missing or expired token. If the user is known but not allowed, use 403.' },
  { code: 402, name: 'Payment Required', meaning: 'Payment is needed. Used by some APIs for failed charges or exhausted plans.' },
  { code: 403, name: 'Forbidden', meaning: 'The server knows who you are and refuses.', tip: 'Logging in again will not help. Check roles, scopes, CSRF tokens and firewall rules.' },
  { code: 404, name: 'Not Found', meaning: 'Nothing exists at this URL.', tip: 'Also used to hide that a private resource exists.' },
  { code: 405, name: 'Method Not Allowed', meaning: 'The URL exists, but not for this method.', tip: 'The Allow header lists the methods that work.' },
  { code: 406, name: 'Not Acceptable', meaning: 'The server has no version matching the Accept headers.' },
  { code: 408, name: 'Request Timeout', meaning: 'The client took too long to send the request.' },
  { code: 409, name: 'Conflict', meaning: 'The request clashes with the current state.', tip: 'Typical for duplicates and for edits based on an old version.' },
  { code: 410, name: 'Gone', meaning: 'It existed and was removed for good.' },
  { code: 411, name: 'Length Required', meaning: 'The server needs a Content-Length header.' },
  { code: 412, name: 'Precondition Failed', meaning: 'An If-Match or similar condition was not met.' },
  { code: 413, name: 'Content Too Large', meaning: 'The body is bigger than the server allows.', tip: 'With nginx, raise client_max_body_size.' },
  { code: 414, name: 'URI Too Long', meaning: 'The URL is longer than the server allows.', tip: 'Move the data into a request body.' },
  { code: 415, name: 'Unsupported Media Type', meaning: 'The server does not accept this body format.', tip: 'Usually a missing Content-Type: application/json.' },
  { code: 416, name: 'Range Not Satisfiable', meaning: 'The requested range is outside the file.' },
  { code: 418, name: "I'm a Teapot", meaning: 'An April Fools joke from 1998, kept reserved.' },
  { code: 421, name: 'Misdirected Request', meaning: 'This server cannot answer for that host.' },
  { code: 422, name: 'Unprocessable Content', meaning: 'The format is right but the values are not valid.', tip: 'Common for validation errors. List the failing fields in the body.' },
  { code: 423, name: 'Locked', meaning: 'The resource is locked (WebDAV).' },
  { code: 425, name: 'Too Early', meaning: 'The server will not risk a request that might be replayed.' },
  { code: 426, name: 'Upgrade Required', meaning: 'The client must switch to another protocol.' },
  { code: 428, name: 'Precondition Required', meaning: 'The server requires a conditional request, to prevent lost updates.' },
  { code: 429, name: 'Too Many Requests', meaning: 'You hit a rate limit.', tip: 'Wait for the Retry-After time, then back off exponentially.' },
  { code: 431, name: 'Request Header Fields Too Large', meaning: 'The headers are too big.', tip: 'Often caused by oversized cookies. Clearing them fixes it.' },
  { code: 451, name: 'Unavailable For Legal Reasons', meaning: 'Blocked because of a legal demand.' },
  { code: 500, name: 'Internal Server Error', meaning: 'The server failed unexpectedly.', tip: 'The cause is in the server logs, not in the request.' },
  { code: 501, name: 'Not Implemented', meaning: 'The server does not support this method at all.' },
  { code: 502, name: 'Bad Gateway', meaning: 'A proxy got an invalid reply from the server behind it.', tip: 'The app behind the proxy is usually down, crashing or on the wrong port.' },
  { code: 503, name: 'Service Unavailable', meaning: 'Temporarily overloaded or down for maintenance.', tip: 'Send Retry-After so clients know when to return.' },
  { code: 504, name: 'Gateway Timeout', meaning: 'A proxy waited too long for the server behind it.', tip: 'Look for a slow query or call, or raise the proxy timeout.' },
  { code: 507, name: 'Insufficient Storage', meaning: 'The server is out of space (WebDAV).' },
  { code: 508, name: 'Loop Detected', meaning: 'The server found an endless loop (WebDAV).' },
  { code: 511, name: 'Network Authentication Required', meaning: 'Sign in to the network first, for example a hotel Wi-Fi page.' },
]

export const MIME_TYPES: [ext: string, type: string, what: string][] = [
  ['html', 'text/html', 'Web page'], ['css', 'text/css', 'Stylesheet'], ['js, mjs', 'text/javascript', 'JavaScript'], ['json', 'application/json', 'JSON data'],
  ['jsonl, ndjson', 'application/x-ndjson', 'One JSON value per line'], ['jsonld', 'application/ld+json', 'Linked data'], ['webmanifest', 'application/manifest+json', 'Web app manifest'], ['xml', 'application/xml', 'XML data'], ['txt', 'text/plain', 'Plain text'],
  ['csv', 'text/csv', 'Comma-separated values'], ['md', 'text/markdown', 'Markdown'], ['yaml, yml', 'application/yaml', 'YAML'], ['ics', 'text/calendar', 'Calendar event'], ['pdf', 'application/pdf', 'PDF document'],
  ['png', 'image/png', 'PNG image'], ['jpg, jpeg', 'image/jpeg', 'JPEG image'], ['webp', 'image/webp', 'WebP image'], ['avif', 'image/avif', 'AVIF image'], ['gif', 'image/gif', 'GIF image'], ['svg', 'image/svg+xml', 'Vector image'], ['ico', 'image/vnd.microsoft.icon', 'Icon'],
  ['mp4', 'video/mp4', 'MP4 video'], ['webm', 'video/webm', 'WebM video'], ['mp3', 'audio/mpeg', 'MP3 audio'], ['wav', 'audio/wav', 'WAV audio'], ['ogg', 'audio/ogg', 'Ogg audio'],
  ['woff2', 'font/woff2', 'Web font'], ['woff', 'font/woff', 'Older web font'], ['ttf', 'font/ttf', 'TrueType font'], ['wasm', 'application/wasm', 'WebAssembly'],
  ['zip', 'application/zip', 'ZIP archive'], ['gz', 'application/gzip', 'Gzip archive'], ['tar', 'application/x-tar', 'Tar archive'], ['bin', 'application/octet-stream', 'Unknown binary; browsers download it'],
  ['docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'Word document'], ['xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Excel workbook'], ['pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'PowerPoint deck'],
  ['(form)', 'application/x-www-form-urlencoded', 'Default HTML form body'], ['(form)', 'multipart/form-data', 'Form body with files'], ['(stream)', 'text/event-stream', 'Server-sent events'],
]

export function searchStatus(q: string): StatusCode[] {
  const t = q.trim().toLowerCase()
  if (!t) return STATUS_CODES
  if (/^\dxx$/.test(t)) return STATUS_CODES.filter((s) => String(s.code)[0] === t[0])
  if (/^\d+$/.test(t)) return STATUS_CODES.filter((s) => String(s.code).startsWith(t))
  const words = t.split(/\s+/)
  return STATUS_CODES.filter((s) => words.every((w) => `${s.code} ${s.name} ${s.meaning} ${s.tip ?? ''}`.toLowerCase().includes(w)))
}
