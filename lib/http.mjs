/**
 * Request gates and response plumbing for this bundle's two local routes.
 *
 * The gates are the same two the provider puts in front of its own status and
 * control routes, because they stop different things:
 *
 * 1. **Host + Origin trust.** Loopback is always accepted; a LAN authority must
 *    be listed in the row's `allowedHosts`. This drops DNS-rebinding pages, whose
 *    Host names the attacker's domain even though the socket reached this process.
 * 2. **An in-process random key.** Loopback alone authenticates nobody — any
 *    local process can send `Host: 127.0.0.1` — so every state-changing request
 *    must carry the key this process minted, which only the same-origin card was
 *    ever told.
 *
 * @module dsh-workbuddy-kit/lib/http
 */
import { randomBytes } from 'node:crypto'

/** Loopback hostnames a local surface may be addressed by. */
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]'])

/** Default cap on one request body: an account carries two JWTs, ~3.4 KB each. */
export const DEFAULT_BODY_LIMIT = 512 * 1024

/** Strip the optional `:port` from a Host header value, IPv6-bracket aware. */
function hostnameOfHost(host) {
  let hostname = host.trim().toLowerCase()
  if (hostname.startsWith('[')) {
    const end = hostname.indexOf(']')
    return end === -1 ? hostname : hostname.slice(0, end + 1)
  }
  const colon = hostname.lastIndexOf(':')
  if (colon !== -1 && !hostname.slice(0, colon).includes(':') && /^\d+$/.test(hostname.slice(colon + 1))) {
    hostname = hostname.slice(0, colon)
  }
  return hostname
}

/** Whether a Host header names the loopback interface. */
function hostIsLoopback(host) {
  if (host === undefined || host.trim() === '') return false
  return LOOPBACK_HOSTS.has(hostnameOfHost(host))
}

/** Whether a present Origin header is loopback; an absent Origin passes. */
function originIsLoopback(origin) {
  if (origin === undefined || origin.trim() === '') return true
  try {
    const { hostname } = new URL(origin)
    return LOOPBACK_HOSTS.has(hostname) || hostname === '::1'
  } catch {
    return false
  }
}

/** Lowercase hostname from a configured authority (`host` or `host:port`). */
function normalizeAllowedHost(value) {
  return hostnameOfHost(value.trim().toLowerCase())
}

/** Host is trusted when it is loopback or an explicitly listed LAN authority. */
export function hostIsTrusted(host, allowedHosts = []) {
  if (hostIsLoopback(host)) return true
  if (host === undefined || host.trim() === '') return false
  const name = hostnameOfHost(host)
  return allowedHosts.some((entry) => normalizeAllowedHost(entry) === name)
}

/** Origin is trusted when absent, loopback, or a listed LAN authority. */
export function originIsTrusted(origin, allowedHosts = []) {
  if (originIsLoopback(origin)) return true
  try {
    const { hostname } = new URL(origin ?? '')
    const name = hostname === '::1' ? '[::1]' : hostname.toLowerCase()
    return allowedHosts.some((entry) => {
      const allowed = normalizeAllowedHost(entry)
      return allowed === name || allowed === hostname.toLowerCase()
    })
  } catch {
    return false
  }
}

/** Combined Host + Origin gate. */
export function requestIsTrusted(request, allowedHosts = []) {
  return (
    hostIsTrusted(request.headers.host, allowedHosts) &&
    originIsTrusted(request.headers.origin, allowedHosts)
  )
}

/** A fresh per-process key for state-changing routes. */
export function mintControlKey() {
  return randomBytes(24).toString('hex')
}

/**
 * Write one JSON response.
 *
 * @param response - the server response.
 * @param status - HTTP status code.
 * @param payload - JSON-serializable body.
 */
export function sendJson(response, status, payload) {
  const body = `${JSON.stringify(payload)}\n`
  response.statusCode = status
  response.setHeader('content-type', 'application/json; charset=utf-8')
  response.setHeader('cache-control', 'no-store')
  response.setHeader('content-length', Buffer.byteLength(body))
  response.end(body)
}

/**
 * Read and parse one JSON request body.
 *
 * @param request - the incoming request.
 * @param limit - maximum accepted bytes.
 * @returns the parsed body.
 * @throws {Error} `BODY_TOO_LARGE` or `INVALID_JSON`.
 */
export async function readJsonBody(request, limit = DEFAULT_BODY_LIMIT) {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > limit) {
      const error = new Error(`request body exceeds ${limit} bytes`)
      error.code = 'BODY_TOO_LARGE'
      throw error
    }
    chunks.push(chunk)
  }
  if (size === 0) return {}
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch (error) {
    const parseError = new Error(`request body is not valid JSON: ${error instanceof Error ? error.message : String(error)}`)
    parseError.code = 'INVALID_JSON'
    throw parseError
  }
}

/**
 * A short, token-free message for a failed request.
 *
 * @param error - anything thrown by a handler.
 * @returns the message, capped for a JSON payload.
 */
export function safeMessage(error) {
  const message = error instanceof Error ? error.message : String(error)
  return message.length > 400 ? `${message.slice(0, 400)}…` : message
}
