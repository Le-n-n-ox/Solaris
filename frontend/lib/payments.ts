/**
 * Paystack (TEST MODE) client. Every call is same-origin (`/api/pay/*`),
 * which next.config.ts rewrites to the FastAPI `/payments/*` routes. That way
 * one ngrok tunnel to :3000 serves the dashboard, the rider page, the
 * callback page and the webhook. The secret key never reaches the browser.
 */

export interface PayPackage {
  id: string;
  label: string;
  kwh: number;
  blurb: string;
  amount_kes: number;
}

export interface PayConfig {
  enabled: boolean;
  mode: "test" | "live" | "missing" | "unknown";
  public_key: string | null;
  currency: string;
  callback_url: string;
  public_base_url: string | null;
  sim_hour: number;
  tariff: "solar" | "standard";
  price_per_kwh_kes: number;
  recommendation: { kind: "solar" | "peak" | "standard"; text: string };
  packages: PayPackage[];
  note: string;
  /** Who sends M-Pesa prompts to real numbers: Safaricom Daraja sandbox (real PIN prompt) or Paystack test mode. */
  mpesa_provider?: "daraja" | "paystack" | null;
  mpesa_enabled?: boolean;
  card_enabled?: boolean;
  paystack_enabled?: boolean;
  daraja_sandbox_amount?: number | null;
}

export interface Payment {
  reference: string;
  ts_created: number;
  ts_paid: number | null;
  package_id: string;
  package_label: string;
  kwh: number;
  amount_kes: number;
  currency: string;
  status: "pending" | "paid" | "simulated" | "failed" | "mismatch";
  mode: string;
  channel: string | null;
  fulfilled_by: string | null;
  provider?: string | null;
  note?: string | null;
}

export interface InitResult {
  reference: string;
  access_code: string | null;
  authorization_url: string | null;
  amount_kes: number;
  kwh: number;
  package_label: string;
}

export interface MpesaResult {
  reference: string;
  phone: string; // masked, e.g. "+254712 *** 678"
  amount_kes: number;
  kwh: number;
  package_label: string;
  paystack_status: string;
  display_text: string;
  timeout_s: number;
  payment: Payment;
}

export interface PaymentList {
  payments: Payment[];
  totals: {
    paid_count: number;
    paid_kes: number;
    paid_kwh: number;
    simulated_count: number;
    simulated_kes: number;
    simulated_kwh: number;
  };
  mode: string;
}

export interface EvStatusResponse {
  sim_hour: number;
  ev: { active: boolean; delivered_wh: number; session_wh: number; state: string; solar_share_pct: number };
  ev_w: number;
  headline: string | null;
  reason: string | null;
}

/** Error that tells the UI whether to offer the offline "simulate payment" path. */
export class PayError extends Error {
  constructor(
    message: string,
    public readonly offline: boolean,
    /** Paystack sandbox declined a real phone: only its test number works in test mode. */
    public readonly sandboxNumberRequired = false,
  ) {
    super(message);
  }
}

const BASE = "/api/pay";

async function call<T>(path: string, init?: RequestInit, timeoutMs = 15000): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch {
    throw new PayError("Payment service is unreachable.", true);
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) {
    const detail = (body as { detail?: unknown } | null)?.detail;
    if (detail && typeof detail === "object") {
      const d = detail as { message?: string; offline?: boolean; sandbox_number_required?: boolean };
      throw new PayError(d.message ?? "Payment failed.", d.offline === true, d.sandbox_number_required === true);
    }
    // 5xx from the Next proxy itself means the backend is down.
    throw new PayError(typeof detail === "string" ? detail : `Payment error (HTTP ${res.status}).`, res.status >= 500 && detail === undefined);
  }
  return body as T;
}

export const payApi = {
  config: () => call<PayConfig>("/config", undefined, 5000),
  initialize: (packageId: string, email: string) =>
    call<InitResult>("/initialize", { method: "POST", body: JSON.stringify({ package_id: packageId, email }) }),
  verify: (reference: string) =>
    call<{ payment: Payment; fulfilled_now: boolean; paystack_status?: string; message?: string | null }>(`/verify/${encodeURIComponent(reference)}`),
  mpesa: (packageId: string, phone: string, email: string) =>
    call<MpesaResult>("/mpesa", { method: "POST", body: JSON.stringify({ package_id: packageId, phone, email }) }, 30000),
  simulate: (packageId: string, email: string) =>
    call<{ payment: Payment; fulfilled_now: boolean }>("/simulate", {
      method: "POST",
      body: JSON.stringify({ package_id: packageId, email }),
    }),
  list: () => call<PaymentList>("/list?limit=8", undefined, 5000),
  evStatus: () => call<EvStatusResponse>("/ev-status", undefined, 4000),
};

export type PopupOutcome =
  | { kind: "success"; reference: string }
  | { kind: "cancel" }
  | { kind: "error"; message: string };

/** Open Paystack's inline checkout for a server-initialised transaction. */
export async function openPaystackPopup(accessCode: string): Promise<PopupOutcome> {
  const { default: PaystackPop } = await import("@paystack/inline-js");
  return new Promise<PopupOutcome>((resolve) => {
    try {
      new PaystackPop().resumeTransaction(accessCode, {
        onSuccess: (t) => resolve({ kind: "success", reference: t.reference }),
        onCancel: () => resolve({ kind: "cancel" }),
        onError: (e) => resolve({ kind: "error", message: e.message }),
      });
    } catch (e) {
      resolve({ kind: "error", message: e instanceof Error ? e.message : "Popup failed to open" });
    }
  });
}

export const kes = (n: number): string => `KES ${n.toLocaleString("en-KE", { maximumFractionDigits: 2 })}`;

export const STATUS_STYLE: Record<Payment["status"], { label: string; color: string }> = {
  paid: { label: "Paid (test)", color: "#3ddc84" },
  simulated: { label: "Simulated", color: "#c79bff" },
  pending: { label: "Pending", color: "#f5b301" },
  failed: { label: "Failed", color: "#ff5d5d" },
  mismatch: { label: "Rejected", color: "#ff5d5d" },
};
