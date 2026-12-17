/**
 * Zero-configuration ConcreteInfo licensing integration for browser-based apps
 * (React/Vite, Tauri UI, Electron renderer).
 *
 * The generated config.ts beside this file carries the app slug, server URL,
 * pinned RS256 public key and call-home cadence. The only runtime input is a
 * serial key (user-entered or VITE_LICENSING_KEY); server API keys must never
 * be bundled into browser code.
 *
 *   import { checkState, activate, requireLicensed } from '@/lib/licensing'
 *   const state = await checkState()
 *   if (!state.licensed) await activate(userEnteredKey)
 */
import { licensingConfig } from './config'

export interface LicensingConfig {
  app_slug: string
  server_url: string
  public_key: string
  call_home: { interval_hours: number; grace_hours: number; enforced: boolean }
  endpoints?: Record<string, string>
}

export interface LicenseState {
  licensed: boolean
  status: string
  app_slug: string
  subject_type: string
  subject_value: string
  plan: string | null
  features: string[]
  seats_used: number
  seat_limit: number | null
  expires_at: string | null
  grace_until: string | null
  next_check_seconds: number
  reason: string
  entitlement_id: string | null
  license_id: string | null
  state_token: string
}

export interface VerifyResult {
  valid: boolean
  offline?: boolean
  reason?: string
}

export interface LicenseInfo {
  valid: boolean
  status?: string
  plan?: string | null
  expires_at?: string | null
  days_remaining?: number | null
  grace_until?: string | null
  features?: string[]
  message?: string
}

export interface StateRequestOptions {
  subjectType?: 'user' | 'domain' | 'subscriber' | 'device'
  subjectValue?: string
  deviceFingerprint?: string
  appVersion?: string
}

export interface ConfigureOptions {
  appSlug?: string
  serverUrl?: string
  publicKeyPem?: string
  licenseKey?: string
  apiKey?: string
  deviceFingerprint?: string
  callHomeGraceSeconds?: number
  callHomeEnforced?: boolean
}

export class LicensingError extends Error {
  state?: LicenseState
  reason?: string

  constructor(message: string, state?: LicenseState, reason?: string) {
    super(message)
    this.name = 'LicensingError'
    this.state = state
    this.reason = reason ?? message
  }
}

const ROLLBACK_TOLERANCE_MS = 300000
const timeoutMs = 10000

interface Persisted {
  token?: string
  last_seen_at?: number
  state_token?: string
  state_checked_at?: number
  state?: Record<string, unknown>
  license_key?: string
}

const memoryStore: Record<string, string> = {}

function storageGet(key: string): string | null {
  try {
    if (typeof localStorage !== 'undefined') return localStorage.getItem(key)
  } catch {
    /* storage blocked — fall back to memory */
  }
  return memoryStore[key] ?? null
}

function storageSet(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value)
      return
    }
  } catch {
    /* storage blocked — fall back to memory */
  }
  memoryStore[key] = value
}

function storageRemove(key: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key)
  } catch {
    /* ignore */
  }
  delete memoryStore[key]
}

function viteEnv(): Record<string, string | undefined> {
  try {
    // @ts-ignore import.meta.env exists in Vite builds; guarded for other toolchains.
    const env = typeof import.meta !== 'undefined' ? import.meta.env : undefined
    return (env ?? {}) as Record<string, string | undefined>
  } catch {
    return {}
  }
}

function parseEnvBool(value: string | undefined): boolean | undefined {
  if (value === undefined) return undefined
  const normalized = value.trim().toLowerCase()
  if (['1', 'true', 'yes', 'on'].includes(normalized)) return true
  if (['0', 'false', 'no', 'off'].includes(normalized)) return false
  return undefined
}

let activeConfig: LicensingConfig = {
  app_slug: licensingConfig.app_slug,
  server_url: licensingConfig.server_url.replace(/\/+$/, ''),
  public_key: licensingConfig.public_key,
  call_home: { ...licensingConfig.call_home },
  endpoints: { ...(licensingConfig.endpoints ?? {}) },
}

const enforcedEnv = parseEnvBool(viteEnv().VITE_LICENSING_CALL_HOME_ENFORCED)
if (enforcedEnv !== undefined) activeConfig.call_home.enforced = enforcedEnv
let apiKey: string | undefined
let licenseKey: string | undefined
let deviceFingerprint: string | undefined
let callHomeGraceSeconds: number | undefined

let token: string | null = null
let lastSeenAt: number | null = null
let stateToken: string | null = null
let stateCheckedAt: number | null = null
let rawState: Record<string, unknown> | null = null

function storeKey(): string {
  return `applicense:${activeConfig.app_slug}`
}

function fpKey(): string {
  return `applicense:device:${activeConfig.app_slug}`
}

function loadPersisted(): void {
  token = null
  lastSeenAt = null
  stateToken = null
  stateCheckedAt = null
  rawState = null
  try {
    const parsed = JSON.parse(storageGet(storeKey()) ?? 'null') as Persisted | null
    if (parsed && typeof parsed === 'object') {
      if (typeof parsed.token === 'string') token = parsed.token
      if (typeof parsed.last_seen_at === 'number') lastSeenAt = parsed.last_seen_at
      if (typeof parsed.state_token === 'string') stateToken = parsed.state_token
      if (typeof parsed.state_checked_at === 'number') stateCheckedAt = parsed.state_checked_at
      if (parsed.state && typeof parsed.state === 'object') rawState = parsed.state
      if (typeof parsed.license_key === 'string' && parsed.license_key) licenseKey = parsed.license_key
    }
  } catch {
    /* corrupt/unavailable storage — start clean */
  }
  if (!licenseKey) licenseKey = viteEnv().VITE_LICENSING_KEY || undefined
  if (!deviceFingerprint) deviceFingerprint = storageGet(fpKey()) ?? undefined
}

function persist(): void {
  const payload: Persisted = {
    token: token ?? undefined,
    last_seen_at: lastSeenAt ?? undefined,
    state_token: stateToken ?? undefined,
    state_checked_at: stateCheckedAt ?? undefined,
    state: rawState ?? undefined,
    license_key: licenseKey,
  }
  storageSet(storeKey(), JSON.stringify(payload))
}

export function getDeviceFingerprint(): string {
  if (!deviceFingerprint) {
    const cryptoObj = globalThis.crypto as Crypto | undefined
    deviceFingerprint =
      cryptoObj && typeof cryptoObj.randomUUID === 'function'
        ? cryptoObj.randomUUID()
        : `web-${Date.now()}-${Math.random().toString(36).slice(2)}`
    storageSet(fpKey(), deviceFingerprint)
  }
  return deviceFingerprint
}

export function getConfig(): LicensingConfig {
  return {
    app_slug: activeConfig.app_slug,
    server_url: activeConfig.server_url,
    public_key: activeConfig.public_key,
    call_home: { ...activeConfig.call_home },
    endpoints: { ...(activeConfig.endpoints ?? {}) },
  }
}

export function configure(options: ConfigureOptions): void {
  if (options.appSlug) activeConfig.app_slug = options.appSlug
  if (options.serverUrl) activeConfig.server_url = options.serverUrl.replace(/\/+$/, '')
  if (options.publicKeyPem) activeConfig.public_key = options.publicKeyPem
  if (options.callHomeGraceSeconds !== undefined) callHomeGraceSeconds = options.callHomeGraceSeconds
  if (options.callHomeEnforced !== undefined) activeConfig.call_home.enforced = options.callHomeEnforced
  if (options.deviceFingerprint !== undefined) deviceFingerprint = options.deviceFingerprint
  if (options.apiKey !== undefined) apiKey = options.apiKey || undefined
  if (options.licenseKey !== undefined) licenseKey = options.licenseKey || undefined
  loadPersisted()
  if (options.apiKey && options.licenseKey) {
    throw new Error('Configure only one of apiKey or licenseKey')
  }
}

export function setLicenseKey(key: string): void {
  licenseKey = key
  persist()
}

export function getStoredLicenseKey(): string | undefined {
  return licenseKey
}

function toLicenseState(data: Record<string, unknown>): LicenseState {
  return {
    licensed: typeof data.licensed === 'boolean' ? data.licensed : false,
    status: typeof data.status === 'string' ? data.status : '',
    app_slug: typeof data.app_slug === 'string' ? data.app_slug : '',
    subject_type: typeof data.subject_type === 'string' ? data.subject_type : '',
    subject_value: typeof data.subject_value === 'string' ? data.subject_value : '',
    plan: typeof data.plan === 'string' ? data.plan : null,
    features: Array.isArray(data.features)
      ? data.features.filter((f): f is string => typeof f === 'string')
      : [],
    seats_used:
      typeof data.seats_used === 'number' && Number.isFinite(data.seats_used) ? data.seats_used : 0,
    seat_limit:
      typeof data.seat_limit === 'number' && Number.isFinite(data.seat_limit) ? data.seat_limit : null,
    expires_at: typeof data.expires_at === 'string' ? data.expires_at : null,
    grace_until: typeof data.grace_until === 'string' ? data.grace_until : null,
    next_check_seconds:
      typeof data.next_check_seconds === 'number' && Number.isFinite(data.next_check_seconds)
        ? data.next_check_seconds
        : 0,
    reason: typeof data.reason === 'string' ? data.reason : '',
    entitlement_id: typeof data.entitlement_id === 'string' ? data.entitlement_id : null,
    license_id: typeof data.license_id === 'string' ? data.license_id : null,
    state_token: typeof data.state_token === 'string' ? data.state_token : '',
  }
}

export function licenseStateFromClaims(
  claims: Record<string, unknown>,
  signedToken: string,
): LicenseState {
  return toLicenseState({ ...claims, state_token: signedToken })
}

function parseTimestampMs(value: unknown): number | null {
  if (typeof value !== 'string') return null
  const ms = Date.parse(value)
  return Number.isNaN(ms) ? null : ms
}

function b64UrlToBytes(segment: string): Uint8Array {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

function b64UrlToJson(segment: string): unknown {
  const bytes = b64UrlToBytes(segment)
  const text = new TextDecoder().decode(bytes)
  return JSON.parse(text)
}

function pemToDer(pem: string): ArrayBuffer {
  const body = pem
    .replace(/-----BEGIN [^-]+-----/g, '')
    .replace(/-----END [^-]+-----/g, '')
    .replace(/\s+/g, '')
  const binary = atob(body)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes.buffer
}

async function verifyRs256(tokenToVerify: string): Promise<Record<string, unknown>> {
  const parts = tokenToVerify.split('.')
  if (parts.length !== 3 || parts.some((p) => !p)) throw new Error('Malformed token')
  let header: Record<string, unknown>
  try {
    header = b64UrlToJson(parts[0]) as Record<string, unknown>
  } catch {
    throw new Error('Malformed token')
  }
  if (!header || header.alg !== 'RS256') throw new Error('Unsupported token algorithm')

  const subtle = globalThis.crypto?.subtle
  if (!subtle) throw new Error('Web Crypto is unavailable')
  let key: CryptoKey
  try {
    key = await subtle.importKey(
      'spki',
      pemToDer(activeConfig.public_key),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    )
  } catch {
    throw new Error('Invalid pinned public key')
  }
  const signingInput = new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
  let ok = false
  try {
    ok = await subtle.verify(
      'RSASSA-PKCS1-v1_5',
      key,
      b64UrlToBytes(parts[2]) as unknown as BufferSource,
      signingInput,
    )
  } catch {
    ok = false
  }
  if (!ok) throw new Error('Invalid token signature')

  let payload: unknown
  try {
    payload = b64UrlToJson(parts[1])
  } catch {
    throw new Error('Malformed token')
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Malformed token')
  }
  return payload as Record<string, unknown>
}

export async function verifyStateToken(candidate?: string): Promise<Record<string, unknown>> {
  const value = candidate ?? stateToken
  if (!value) throw new Error('No state token to verify')
  const claims = await verifyRs256(value)
  if (claims.app_slug !== activeConfig.app_slug) {
    throw new Error('State token issued for a different application')
  }
  return claims
}

async function verifiedCache(): Promise<{ cached: LicenseState; ageMs: number } | null> {
  if (!stateToken) return null
  let claims: Record<string, unknown>
  try {
    claims = await verifyStateToken(stateToken)
  } catch {
    return null
  }
  const iat = claims.iat
  if (typeof iat !== 'number' || !Number.isFinite(iat)) return null
  const iatMs = iat * 1000
  const now = Date.now()
  if (now + ROLLBACK_TOLERANCE_MS < iatMs) return null
  return { cached: licenseStateFromClaims(claims, stateToken), ageMs: Math.max(0, now - iatMs) }
}

function graceSeconds(): number {
  return callHomeGraceSeconds ?? (activeConfig.call_home.grace_hours || 72) * 3600
}

function effectiveCachedState(cached: LicenseState, ageMs: number): LicenseState {
  const nextMs = cached.next_check_seconds * 1000
  if (ageMs < nextMs) return cached
  if (!cached.licensed) return cached
  if (ageMs < nextMs + graceSeconds() * 1000) {
    return { ...cached, licensed: true, status: 'grace', reason: 'call_home_grace' }
  }
  return { ...cached, licensed: false, status: 'unlicensed', reason: 'call_home_overdue' }
}

function callHomeAuth(): { prefix: string; headers: Record<string, string> } {
  if (apiKey) {
    return { prefix: '/api/v1/licensing', headers: { Authorization: `Bearer ${apiKey}` } }
  }
  if (licenseKey) {
    return { prefix: '/api/verify', headers: { 'X-License-Key': licenseKey } }
  }
  throw new Error('License key is required: enter a serial key or set VITE_LICENSING_KEY')
}

function storeCallHomeState(data: Record<string, unknown>): LicenseState {
  stateToken = typeof data.state_token === 'string' ? data.state_token : null
  stateCheckedAt = Date.now()
  rawState = data
  persist()
  return toLicenseState(data)
}

async function callHome(
  action: 'state' | 'bind',
  options: StateRequestOptions & { licenseKey?: string },
  errorLabel: string,
): Promise<LicenseState> {
  const { prefix, headers } = callHomeAuth()
  const subjectType = options.subjectType ?? 'device'
  let subjectValue = options.subjectValue
  if (subjectValue === undefined) {
    if (subjectType === 'device') {
      subjectValue = options.deviceFingerprint ?? getDeviceFingerprint()
    } else {
      throw new Error('subject_value is required for non-device subjects')
    }
  }
  const body: Record<string, unknown> = {
    app_slug: activeConfig.app_slug,
    subject: { type: subjectType, value: subjectValue },
  }
  if (options.deviceFingerprint !== undefined) {
    body.device_fingerprint = options.deviceFingerprint
  } else if (subjectType === 'device') {
    body.device_fingerprint = getDeviceFingerprint()
  }
  if (options.appVersion !== undefined) body.app_version = options.appVersion
  if (options.licenseKey !== undefined) body.license_key = options.licenseKey

  const resp = await fetch(`${activeConfig.server_url}${prefix}/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (resp.status < 200 || resp.status >= 300) {
    throw new Error(`Call-home ${errorLabel} failed: HTTP ${resp.status}`)
  }
  const data = (await resp.json()) as Record<string, unknown>
  return storeCallHomeState(data)
}

export async function getState(options: StateRequestOptions = {}): Promise<LicenseState> {
  return callHome('state', options, 'state')
}

export async function bind(
  options: StateRequestOptions & { licenseKey?: string } = {},
): Promise<LicenseState> {
  return callHome('bind', options, 'bind')
}

export async function checkState(
  options: StateRequestOptions & { force?: boolean } = {},
): Promise<LicenseState> {
  const { force = false, ...requestOptions } = options
  const subjectType = requestOptions.subjectType ?? 'device'
  if (subjectType !== 'device' && requestOptions.subjectValue === undefined) {
    throw new Error('subject_value is required for non-device subjects')
  }
  const cache = await verifiedCache()
  if (cache && !force && cache.ageMs < cache.cached.next_check_seconds * 1000) {
    return cache.cached
  }
  try {
    return await getState(requestOptions)
  } catch (err) {
    if (cache) return effectiveCachedState(cache.cached, cache.ageMs)
    throw err
  }
}

export async function status(
  options: StateRequestOptions & { force?: boolean } = {},
): Promise<LicenseState> {
  try {
    return await checkState(options)
  } catch (err) {
    return {
      licensed: false,
      status: 'unavailable',
      app_slug: activeConfig.app_slug,
      subject_type: options.subjectType ?? 'device',
      subject_value: options.subjectValue ?? '',
      plan: null,
      features: [],
      seats_used: 0,
      seat_limit: null,
      expires_at: null,
      grace_until: null,
      next_check_seconds: 0,
      reason: err instanceof Error ? err.message : String(err),
      entitlement_id: null,
      license_id: null,
      state_token: '',
    }
  }
}

export async function requireLicensed(
  options: StateRequestOptions & { force?: boolean } = {},
): Promise<LicenseState> {
  const state = await checkState(options)
  if (!state.licensed) {
    const reason = state.reason || state.status || 'License required'
    throw new LicensingError(`License required: ${reason}`, state, reason)
  }
  return state
}

export async function hasFeature(feature: string, options: StateRequestOptions = {}): Promise<boolean> {
  try {
    const state = await checkState(options)
    return Boolean(state.licensed && state.features.includes(feature))
  } catch {
    return false
  }
}

export async function activate(licenseKeyToUse: string, deviceName?: string): Promise<boolean> {
  if (!licenseKeyToUse) return false
  const fp = getDeviceFingerprint()
  const resp = await fetch(`${activeConfig.server_url}/api/verify/activate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      key: licenseKeyToUse,
      app_slug: activeConfig.app_slug,
      device_fingerprint: fp,
      device_name: deviceName ?? 'Browser',
      device_os: navigator.platform || 'web',
    }),
    signal: AbortSignal.timeout(timeoutMs),
  })
  const data = (await resp.json()) as { valid?: boolean; license_jwt?: string }
  if (data.valid && data.license_jwt) {
    token = data.license_jwt
    lastSeenAt = Date.now()
    if (!apiKey) licenseKey = licenseKeyToUse
    persist()
    return true
  }
  return false
}

async function verifyOfflineJwt(): Promise<VerifyResult> {
  if (!token) return { valid: false, reason: 'No license token stored' }
  const now = Date.now()
  if (lastSeenAt !== null && now < lastSeenAt - ROLLBACK_TOLERANCE_MS) {
    return { valid: false, reason: 'System clock moved backwards' }
  }
  let payload: Record<string, unknown>
  try {
    payload = await verifyRs256(token)
  } catch (err) {
    return { valid: false, reason: err instanceof Error ? err.message : 'Malformed token' }
  }
  if (payload.app_slug !== activeConfig.app_slug) {
    return { valid: false, reason: 'Token issued for a different application' }
  }
  const graceUntilMs = parseTimestampMs(payload.grace_until)
  if (graceUntilMs === null) return { valid: false, reason: 'Invalid grace_until in token' }
  if (now >= graceUntilMs) return { valid: false, reason: 'Offline grace period expired' }
  const expiresAtMs = parseTimestampMs(payload.expires_at)
  if (expiresAtMs !== null && now >= expiresAtMs) {
    return { valid: false, reason: 'License expired' }
  }
  lastSeenAt = now
  persist()
  return { valid: true, offline: true }
}

export async function verify(): Promise<VerifyResult> {
  if (!token) return { valid: false, reason: 'No license token stored' }
  try {
    const resp = await fetch(`${activeConfig.server_url}/api/verify/check`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ app_slug: activeConfig.app_slug }),
      signal: AbortSignal.timeout(timeoutMs),
    })
    const data = (await resp.json()) as {
      valid?: boolean
      license_jwt?: string
      message?: string
    }
    if (data.valid && data.license_jwt) {
      token = data.license_jwt
      lastSeenAt = Date.now()
      persist()
      return { valid: true }
    }
    return { valid: false, reason: data.message ?? 'License check failed' }
  } catch {
    return verifyOfflineJwt()
  }
}

export async function info(): Promise<LicenseInfo> {
  if (!token) return { valid: false, message: 'No license token stored' }
  try {
    const resp = await fetch(`${activeConfig.server_url}/api/verify/info`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!resp.ok) return { valid: false, message: `HTTP ${resp.status}` }
    return (await resp.json()) as LicenseInfo
  } catch {
    return { valid: false, message: 'License server unreachable' }
  }
}

export async function deactivate(): Promise<boolean> {
  if (!token) return false
  try {
    const resp = await fetch(`${activeConfig.server_url}/api/verify/deactivate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        app_slug: activeConfig.app_slug,
        device_fingerprint: getDeviceFingerprint(),
      }),
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (resp.ok) {
      token = null
      stateToken = null
      stateCheckedAt = null
      rawState = null
      storageRemove(storeKey())
      return true
    }
  } catch {
    /* unreachable server — leave local state alone */
  }
  return false
}

export async function fetchIntegration(slug?: string): Promise<LicensingConfig> {
  const resp = await fetch(
    `${activeConfig.server_url}/api/public/apps/${slug ?? activeConfig.app_slug}/integration`,
    { signal: AbortSignal.timeout(timeoutMs) },
  )
  if (!resp.ok) throw new Error(`Integration fetch failed: HTTP ${resp.status}`)
  return (await resp.json()) as LicensingConfig
}

loadPersisted()
