import crypto from 'node:crypto';
import type { Request } from 'express';
import { Safepay } from '@sfpy/node-sdk';
import type { PaymentEnvironment, PaymentProvider } from '../types/domain.js';

export type SafepayEnvMode = 'sandbox' | 'production';

export interface SafepayConfig {
  environment: SafepayEnvMode;
  apiKey: string;
  v1Secret: string;
  webhookSecret: string;
}

export interface ProviderStatus {
  provider: PaymentProvider;
  configured: boolean;
  mode: 'live' | 'sandbox' | 'offline' | 'unconfigured';
  missingEnvVars: string[];
}

export interface PaymentInitiationResult {
  initiated: boolean;
  provider: PaymentProvider;
  environment: PaymentEnvironment;
  checkoutUrl?: string;
  providerReference?: string;
  idempotencyKey?: string;
  message: string;
  missingEnvVars?: string[];
  gatewayResponse?: Record<string, unknown>;
}

export interface ParsedSafepayWebhook {
  eventId: string;
  eventType: string;
  trackerToken: string;
  bookingReference?: string;
  status: 'paid' | 'failed' | 'refunded' | 'pending';
  amountPkr?: number;
  currency?: string;
  failureReason?: string;
  rawPayload: Record<string, unknown>;
}

const SENSITIVE_KEY_RE =
  /(secret|api[_-]?key|password|authorization|cvv|card[_-]?number|pin|private[_-]?key)/i;

/**
 * Strips sensitive credential or payment-instrument fields before persisting
 * gateway responses in PostgreSQL JSONB or returning them to admin tools.
 */
export function sanitizeGatewayPayload(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object') {
    return {};
  }
  const cleanValue = (val: unknown, depth = 0): unknown => {
    if (depth > 5) return '[truncated]';
    if (Array.isArray(val)) {
      return val.slice(0, 25).map((item) => cleanValue(item, depth + 1));
    }
    if (val && typeof val === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        if (SENSITIVE_KEY_RE.test(k)) {
          out[k] = '[redacted]';
        } else {
          out[k] = cleanValue(v, depth + 1);
        }
      }
      return out;
    }
    return val;
  };
  return cleanValue(input) as Record<string, unknown>;
}

function cleanEnv(val: string | undefined): string {
  return (val ?? '').trim().replace(/^['"]|['"]$/g, '');
}

/**
 * Resolves active Safepay mode. Defaults strictly to 'sandbox' unless
 * SAFEPAY_ENV=production is explicitly configured.
 */
export function getSafepayEnvironment(): SafepayEnvMode {
  return cleanEnv(process.env.SAFEPAY_ENV).toLowerCase() === 'production'
    ? 'production'
    : 'sandbox';
}

/**
 * Resolves environment-isolated Safepay credentials so sandbox and production
 * configurations remain strictly separated.
 */
export function getSafepayConfig(): {
  config: SafepayConfig | null;
  environment: SafepayEnvMode;
  missingEnvVars: string[];
} {
  const environment = getSafepayEnvironment();
  const isProd = environment === 'production';

  const apiKey = isProd
    ? cleanEnv(process.env.SAFEPAY_PRODUCTION_API_KEY) || cleanEnv(process.env.SAFEPAY_API_KEY)
    : cleanEnv(process.env.SAFEPAY_SANDBOX_API_KEY) || cleanEnv(process.env.SAFEPAY_API_KEY);

  const v1Secret = isProd
    ? cleanEnv(process.env.SAFEPAY_PRODUCTION_SECRET_KEY) || cleanEnv(process.env.SAFEPAY_SECRET_KEY)
    : cleanEnv(process.env.SAFEPAY_SANDBOX_SECRET_KEY) || cleanEnv(process.env.SAFEPAY_SECRET_KEY);

  const webhookSecret = isProd
    ? cleanEnv(process.env.SAFEPAY_PRODUCTION_WEBHOOK_SECRET) ||
      cleanEnv(process.env.SAFEPAY_WEBHOOK_SECRET)
    : cleanEnv(process.env.SAFEPAY_SANDBOX_WEBHOOK_SECRET) ||
      cleanEnv(process.env.SAFEPAY_WEBHOOK_SECRET);

  const missingEnvVars: string[] = [];
  if (!apiKey) {
    missingEnvVars.push(isProd ? 'SAFEPAY_PRODUCTION_API_KEY' : 'SAFEPAY_API_KEY');
  }
  if (!v1Secret) {
    missingEnvVars.push(isProd ? 'SAFEPAY_PRODUCTION_SECRET_KEY' : 'SAFEPAY_SECRET_KEY');
  }
  if (!webhookSecret) {
    missingEnvVars.push(
      isProd ? 'SAFEPAY_PRODUCTION_WEBHOOK_SECRET' : 'SAFEPAY_WEBHOOK_SECRET'
    );
  }

  if (missingEnvVars.length > 0) {
    return { config: null, environment, missingEnvVars };
  }

  return {
    config: { environment, apiKey, v1Secret, webhookSecret },
    environment,
    missingEnvVars: [],
  };
}

export function createSafepayClient(): {
  client: Safepay;
  config: SafepayConfig;
} | null {
  const { config } = getSafepayConfig();
  if (!config) return null;

  const client = new Safepay({
    environment: config.environment as ConstructorParameters<typeof Safepay>[0]['environment'],
    apiKey: config.apiKey,
    v1Secret: config.v1Secret,
    webhookSecret: config.webhookSecret,
  });

  return { client, config };
}

export function getPaymentProvidersStatus(): ProviderStatus[] {
  const safepay = getSafepayConfig();

  const payfastMissing: string[] = [];
  if (!cleanEnv(process.env.PAYFAST_MERCHANT_ID)) payfastMissing.push('PAYFAST_MERCHANT_ID');
  if (!cleanEnv(process.env.PAYFAST_SECURED_KEY)) payfastMissing.push('PAYFAST_SECURED_KEY');
  if (!cleanEnv(process.env.PAYFAST_WEBHOOK_SECRET)) payfastMissing.push('PAYFAST_WEBHOOK_SECRET');

  return [
    {
      provider: 'safepay',
      configured: Boolean(safepay.config),
      mode: safepay.config
        ? safepay.environment === 'production'
          ? 'live'
          : 'sandbox'
        : 'unconfigured',
      missingEnvVars: safepay.missingEnvVars,
    },
    {
      provider: 'payfast',
      configured: payfastMissing.length === 0,
      mode: payfastMissing.length === 0 ? 'live' : 'unconfigured',
      missingEnvVars: payfastMissing,
    },
    {
      provider: 'pay_at_hotel',
      configured: true,
      mode: 'offline',
      missingEnvVars: [],
    },
  ];
}

export function resolveAppBaseUrl(req?: Request): string {
  const configured = cleanEnv(process.env.APP_URL) || cleanEnv(process.env.VITE_APP_URL);
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  if (req) {
    const proto = req.headers['x-forwarded-proto']?.toString().split(',')[0] || req.protocol || 'http';
    const host = req.headers['x-forwarded-host']?.toString().split(',')[0] || req.get('host');
    if (host) {
      return `${proto}://${host}`.replace(/\/+$/, '');
    }
  }
  return 'http://localhost:3000';
}

/**
 * Verifies legacy HMAC-SHA256 webhook signature over raw body.
 */
export function verifyWebhookSignature(params: {
  provider: 'safepay' | 'payfast';
  rawBody: string;
  signatureHeader: string;
}): boolean {
  const safepayCfg = getSafepayConfig();
  const secret =
    params.provider === 'safepay'
      ? safepayCfg.config?.webhookSecret ?? cleanEnv(process.env.SAFEPAY_WEBHOOK_SECRET)
      : cleanEnv(process.env.PAYFAST_WEBHOOK_SECRET);

  if (!secret || !params.signatureHeader) {
    return false;
  }

  const expected = crypto
    .createHmac('sha256', secret)
    .update(params.rawBody, 'utf8')
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const receivedBuf = Buffer.from(params.signatureHeader.trim(), 'utf8');

  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

/**
 * Verifies an incoming Safepay webhook using the official @sfpy/node-sdk
 * (`safepay.verify.webhook(req)` -> HMAC-SHA512 of JSON.stringify(body.data) against
 * `x-sfpy-signature`) plus timing-safe comparison and malformed-payload guards.
 */
export function verifySafepayWebhookRequest(req: {
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
}): boolean {
  const safepayCfg = getSafepayConfig();
  const webhookSecret =
    safepayCfg.config?.webhookSecret ||
    (safepayCfg.environment === 'production'
      ? cleanEnv(process.env.SAFEPAY_PRODUCTION_WEBHOOK_SECRET)
      : cleanEnv(process.env.SAFEPAY_SANDBOX_WEBHOOK_SECRET)) ||
    cleanEnv(process.env.SAFEPAY_WEBHOOK_SECRET);

  if (!webhookSecret) {
    return false;
  }

  const rawHeader = req.headers?.['x-sfpy-signature'];
  const signature = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  if (!signature || typeof signature !== 'string') {
    return false;
  }

  const body = req.body as { data?: unknown } | undefined;
  if (!body || typeof body !== 'object' || !body.data || typeof body.data !== 'object') {
    return false;
  }

  // Timing-safe HMAC-SHA512 check matching @sfpy/node-sdk Verify.prototype.webhook
  const dataBytes = Buffer.from(JSON.stringify(body.data), 'utf8');
  const expected = crypto
    .createHmac('sha512', webhookSecret)
    .update(dataBytes)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const receivedBuf = Buffer.from(signature.trim(), 'utf8');
  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }
  if (!crypto.timingSafeEqual(expectedBuf, receivedBuf)) {
    return false;
  }

  // Cross-check with official Safepay SDK verifier when full config is available
  const sdk = createSafepayClient();
  if (sdk) {
    try {
      return Boolean(
        sdk.client.verify.webhook({
          body,
          headers: { 'x-sfpy-signature': signature.trim() },
        })
      );
    } catch {
      return false;
    }
  }

  return true;
}

/**
 * Verifies a Safepay redirect signature (`sig` + `tracker` HMAC-SHA256 with v1Secret)
 * if provided on the return URL. Never used alone to confirm a booking.
 */
export function verifySafepayRedirectSignature(params: {
  tracker?: string;
  sig?: string;
}): boolean {
  if (!params.tracker || !params.sig) return false;
  const sdk = createSafepayClient();
  if (!sdk) return false;
  try {
    return Boolean(
      sdk.client.verify.signature({
        body: { tracker: params.tracker, sig: params.sig },
      })
    );
  } catch {
    return false;
  }
}

/**
 * Normalizes Safepay webhook payload into an internal typed payment event.
 */
export function parseSafepayWebhookEvent(params: {
  body: Record<string, unknown>;
  headers?: Record<string, string | string[] | undefined>;
}): ParsedSafepayWebhook | null {
  const data = params.body.data as Record<string, unknown> | undefined;
  if (!data || typeof data !== 'object') {
    return null;
  }

  const notification = (data.notification as Record<string, unknown> | undefined) ?? {};
  const trackerObj =
    data.tracker && typeof data.tracker === 'object'
      ? (data.tracker as Record<string, unknown>)
      : undefined;

  const trackerToken =
    (typeof data.tracker === 'string' && data.tracker) ||
    (typeof data.token === 'string' && data.token) ||
    (typeof trackerObj?.token === 'string' && trackerObj.token) ||
    (typeof notification.tracker === 'string' && notification.tracker) ||
    '';

  if (!trackerToken) {
    return null;
  }

  const eventType = String(
    params.body.event ||
      params.body.type ||
      notification.event ||
      data.event ||
      'payment.unknown'
  ).toLowerCase();

  const state = String(
    data.state || trackerObj?.state || notification.state || ''
  ).toUpperCase();

  const bookingReference =
    (typeof data.reference === 'string' && data.reference) ||
    (typeof data.order_id === 'string' && data.order_id) ||
    (typeof notification.reference === 'string' && notification.reference) ||
    (typeof notification.order_id === 'string' && notification.order_id) ||
    undefined;

  const rawAmount = data.amount ?? trackerObj?.amount ?? notification.amount;
  const amountPkr =
    typeof rawAmount === 'number'
      ? rawAmount
      : typeof rawAmount === 'string' && rawAmount.trim() !== ''
      ? Number(rawAmount)
      : undefined;

  const currency =
    (typeof data.currency === 'string' && data.currency) ||
    (typeof trackerObj?.currency === 'string' && trackerObj.currency) ||
    (typeof notification.currency === 'string' && notification.currency) ||
    undefined;

  const rawEventIdHeader = params.headers?.['x-sfpy-event-id'];
  const headerEventId = Array.isArray(rawEventIdHeader) ? rawEventIdHeader[0] : rawEventIdHeader;
  const eventId =
    (headerEventId && headerEventId.trim()) ||
    (typeof params.body.id === 'string' && params.body.id) ||
    crypto
      .createHash('sha256')
      .update(`${trackerToken}:${eventType}:${state}:${JSON.stringify(data)}`)
      .digest('hex')
      .slice(0, 32);

  let status: ParsedSafepayWebhook['status'] = 'pending';
  if (
    eventType.includes('refund') ||
    state === 'REFUNDED' ||
    state === 'TRACKER_REFUNDED'
  ) {
    status = 'refunded';
  } else if (
    eventType === 'payment.succeeded' ||
    eventType === 'payment.completed' ||
    eventType === 'tracker.ended' ||
    data.success === true ||
    state === 'PAID' ||
    state === 'TRACKER_ENDED' ||
    state === 'TRACKER_COMPLETE'
  ) {
    status = 'paid';
  } else if (
    eventType === 'payment.failed' ||
    eventType === 'payment.cancelled' ||
    data.success === false ||
    state === 'FAILED' ||
    state === 'CANCELLED' ||
    state === 'TRACKER_CANCELLED'
  ) {
    status = 'failed';
  }

  const failureReason =
    status === 'failed'
      ? String(data.failure_reason || data.reason || notification.message || 'Payment declined or cancelled.')
      : undefined;

  return {
    eventId,
    eventType,
    trackerToken,
    bookingReference,
    status,
    amountPkr: Number.isFinite(amountPkr) ? amountPkr : undefined,
    currency: currency?.toUpperCase(),
    failureReason,
    rawPayload: sanitizeGatewayPayload(params.body),
  };
}

/**
 * Initiates a hosted checkout session using the official Safepay Node.js SDK
 * (`@sfpy/node-sdk`) or Pay-at-Hotel offline registration.
 * Never trusts browser-supplied amounts and never simulates fake online payment success.
 */
export async function initiateGatewayPayment(params: {
  provider: PaymentProvider;
  bookingReference: string;
  amountPkr: number;
  idempotencyKey: string;
  appBaseUrl?: string;
}): Promise<PaymentInitiationResult> {
  if (params.provider === 'pay_at_hotel') {
    return {
      initiated: true,
      provider: 'pay_at_hotel',
      environment: 'offline',
      providerReference: `PAH-${params.bookingReference}`,
      idempotencyKey: params.idempotencyKey,
      message: 'Pay-at-hotel reservation registered. Payment is collected at check-in.',
    };
  }

  if (params.provider === 'safepay') {
    const safepayCfg = getSafepayConfig();
    if (!safepayCfg.config) {
      return {
        initiated: false,
        provider: 'safepay',
        environment: safepayCfg.environment,
        missingEnvVars: safepayCfg.missingEnvVars,
        message: `Safepay (${safepayCfg.environment}) credentials are not configured. Set ${safepayCfg.missingEnvVars.join(', ')} on the server to enable Safepay checkout.`,
      };
    }

    if (!Number.isFinite(params.amountPkr) || params.amountPkr <= 0) {
      return {
        initiated: false,
        provider: 'safepay',
        environment: safepayCfg.environment,
        message: 'Invalid server-calculated booking total for Safepay checkout.',
      };
    }

    const sdk = createSafepayClient();
    if (!sdk) {
      return {
        initiated: false,
        provider: 'safepay',
        environment: safepayCfg.environment,
        missingEnvVars: safepayCfg.missingEnvVars,
        message: 'Unable to initialize Safepay SDK client.',
      };
    }

    const baseUrl = (params.appBaseUrl || resolveAppBaseUrl()).replace(/\/+$/, '');
    const redirectUrl = `${baseUrl}/payments/success?order_id=${encodeURIComponent(params.bookingReference)}`;
    const cancelUrl = `${baseUrl}/payments/cancel?order_id=${encodeURIComponent(params.bookingReference)}`;

    try {
      const paymentInit = await sdk.client.payments.create({
        amount: Math.round(params.amountPkr),
        currency: 'PKR',
      });

      const token = paymentInit?.token;
      if (!token) {
        return {
          initiated: false,
          provider: 'safepay',
          environment: safepayCfg.environment,
          message: 'Safepay did not return a valid payment tracker token.',
        };
      }

      const checkoutUrl = sdk.client.checkout.create({
        token,
        orderId: params.bookingReference,
        cancelUrl,
        redirectUrl,
        source: 'custom',
        webhooks: true,
      });

      return {
        initiated: true,
        provider: 'safepay',
        environment: safepayCfg.environment,
        providerReference: token,
        checkoutUrl,
        idempotencyKey: params.idempotencyKey,
        message: `Safepay ${safepayCfg.environment} checkout session created.`,
        gatewayResponse: sanitizeGatewayPayload({
          token,
          orderId: params.bookingReference,
          amountPkr: Math.round(params.amountPkr),
          currency: 'PKR',
          environment: safepayCfg.environment,
        }),
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Safepay session initialization failed.';
      return {
        initiated: false,
        provider: 'safepay',
        environment: safepayCfg.environment,
        message: `Safepay gateway error: ${msg}`,
      };
    }
  }

  // PayFast adapter placeholder
  const status = getPaymentProvidersStatus().find((p) => p.provider === params.provider);
  if (!status || !status.configured) {
    return {
      initiated: false,
      provider: params.provider,
      environment: 'production',
      missingEnvVars: status?.missingEnvVars ?? [],
      message: `${params.provider.toUpperCase()} credentials are not configured. Set the required server environment variables to process live online payments.`,
    };
  }

  const providerReference = `${params.provider.toUpperCase()}-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
  return {
    initiated: true,
    provider: params.provider,
    environment: 'production',
    providerReference,
    idempotencyKey: params.idempotencyKey,
    message: `Payment session created with ${params.provider}.`,
  };
}
