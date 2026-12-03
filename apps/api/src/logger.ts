import { pino, stdSerializers, type DestinationStream } from 'pino'
import type { Config } from './config'
import { redactDeep, scrubString, scrubUrl } from './redact'

/** Keys pino-http logs as raw Node objects; they are scrubbed by the serializers below instead. */
const SERIALIZED_KEYS = new Set(['req', 'res', 'err', 'error'])

type Serialized = Record<string, unknown>

/**
 * pino-http hands serializers an object it already mapped (`{ id, method, url, headers, ... }`);
 * the base logger may get a raw Node request/response. Only raw objects need the std serializer.
 */
const isRaw = (value: unknown) => typeof (value as { on?: unknown } | null)?.on === 'function'

/** Request serializer: method, scrubbed URL, request id and scrubbed headers. Bodies are never logged. */
export function serializeRequest(req: Parameters<typeof stdSerializers.req>[0]) {
  const s = (isRaw(req) ? stdSerializers.req(req) : req) as unknown as Serialized
  return redactDeep({ ...s, url: typeof s.url === 'string' ? scrubUrl(s.url) : s.url }) as Serialized
}

/** Response serializer: status code only. Response headers (incl. Set-Cookie) are never logged. */
export function serializeResponse(res: Parameters<typeof stdSerializers.res>[0]) {
  const s = (isRaw(res) ? stdSerializers.res(res) : res) as unknown as Serialized
  return { statusCode: s.statusCode }
}

export function serializeError(err: Error) {
  return redactDeep(stdSerializers.err(err)) as Serialized
}

export const logSerializers = {
  req: serializeRequest,
  res: serializeResponse,
  err: serializeError,
  error: serializeError,
}

/**
 * Structured logger. Credentials, cookies, tokens and email addresses are removed from every
 * log line: header paths by pino's redaction, everything else by `redactDeep` (any depth).
 */
export function createLogger(config: Pick<Config, 'logLevel' | 'nodeEnv'>, destination?: DestinationStream) {
  const options: pino.LoggerOptions = {
    level: config.logLevel,
    serializers: logSerializers,
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers.cookie',
        'req.headers["x-csrf-token"]',
        'res.headers["set-cookie"]',
      ],
      censor: '[redacted]',
    },
    formatters: {
      log(object) {
        const serialized: Record<string, unknown> = {}
        const rest: Record<string, unknown> = {}
        for (const [key, value] of Object.entries(object)) {
          if (SERIALIZED_KEYS.has(key)) serialized[key] = value
          else rest[key] = value
        }
        return { ...(redactDeep(rest) as Record<string, unknown>), ...serialized }
      },
    },
    hooks: {
      logMethod(args, method) {
        const scrubbed = args.map((a) => (typeof a === 'string' ? scrubString(a) : a)) as Parameters<typeof method>
        method.apply(this, scrubbed)
      },
    },
    ...(config.nodeEnv === 'development' && !destination
      ? { transport: { target: 'pino-pretty', options: { colorize: true, singleLine: true } } }
      : {}),
  }
  return destination ? pino(options, destination) : pino(options)
}

export type Logger = ReturnType<typeof createLogger>
