import type {
  ScheduleReattemptPayload,
  TmsNdrRecord,
  TmsPincodeRecord,
  TmsPort,
  TmsShipmentRecord,
  TmsWriteResult,
  UpdateAddressPayload,
} from '../tms/client';
import { TmsError } from '../tms/errors';
import { addDays, daysBetween, istDateString, weekdayOf } from '../utils';

export interface MockTmsOptions {
  serviceablePins?: string[];
  unserviceablePins?: string[];
  /** If set, every Nth unique applied write throws an ambiguous network error AFTER applying. */
  loseWriteResponseEvery?: number;
  now?: () => Date;
  /** If true, valid 6-digit pincodes outside serviceablePins are unserviceable. */
  strictPincodes?: boolean;
}

export interface MockTmsStats {
  pincodeChecks: number;
  writeCalls: number;
  writesApplied: number;
  lostResponses: number;
  dedupedWrites: number;
  reads: number;
}

const SERVICEABLE_DEFAULT = [
  '560038', '226010', '411021', '400021', '110016', '600020', '500032', '641012', '800012', '400013', '110033',
];
const UNSERVICEABLE_DEFAULT = ['110001', '600001', '400001', '999999'];

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * In-memory TMS double for unit tests and the 300-conversation eval harness.
 * It mirrors the sandbox semantics we rely on: Idempotency-Key dedupe, one
 * timeline event per applied write, pincode serviceability and Sunday/past/>3d
 * validation for re-attempts.
 */
export class MemoryTms implements TmsPort {
  readonly ndrs = new Map<string, TmsNdrRecord>();
  readonly shipments = new Map<string, TmsShipmentRecord>();
  readonly idempotency = new Map<string, { awb: string; action: string; payload: string; response: TmsShipmentRecord }>();
  readonly stats: MockTmsStats = {
    pincodeChecks: 0,
    writeCalls: 0,
    writesApplied: 0,
    lostResponses: 0,
    dedupedWrites: 0,
    reads: 0,
  };
  private serviceable: Set<string>;
  private unserviceable: Set<string>;
  private strictPincodes: boolean;
  private loseEvery: number;
  private now: () => Date;

  constructor(opts: MockTmsOptions = {}) {
    this.serviceable = new Set(opts.serviceablePins || SERVICEABLE_DEFAULT);
    this.unserviceable = new Set(opts.unserviceablePins || UNSERVICEABLE_DEFAULT);
    this.strictPincodes = opts.strictPincodes ?? false;
    this.loseEvery = opts.loseWriteResponseEvery ?? 0;
    this.now = opts.now || (() => new Date());
    void this.serviceable;
  }

  setLoseWriteResponseEvery(n: number): void {
    this.loseEvery = n;
  }
  setNow(fn: () => Date): void {
    this.now = fn;
  }

  addNdr(ndr: TmsNdrRecord): void {
    const record = clone(ndr);
    this.ndrs.set(record.awb, record);
    this.shipments.set(record.awb, {
      awb: record.awb,
      brand: record.brand,
      status: 'NDR',
      payment_mode: record.payment_mode,
      cod_amount: record.cod_amount,
      address: clone(record.address),
      next_attempt: null,
      payment_link: null,
      opted_out: false,
      timeline: [
        {
          at: record.attempted_at || this.now().toISOString(),
          event: 'NDR_RAISED',
          detail: `${record.reason_code}: ${record.courier_remark}`,
        },
      ],
    });
  }

  shipment(awb: string): TmsShipmentRecord {
    const s = this.shipments.get(awb);
    if (!s) throw new TmsError(`Shipment ${awb} not found`, { status: 404, code: 'NOT_FOUND' });
    return s;
  }

  writeTimelineCount(awb: string, event: string): number {
    return (this.shipments.get(awb)?.timeline || []).filter((t) => t.event === event).length;
  }

  async getNdrByAwb(awb: string): Promise<{ data: TmsNdrRecord | null; attempts: number }> {
    this.stats.reads += 1;
    const ndr = this.ndrs.get(awb);
    return { data: ndr ? clone(ndr) : null, attempts: 1 };
  }

  async getShipment(awb: string): Promise<{ data: TmsShipmentRecord; attempts: number }> {
    this.stats.reads += 1;
    const s = this.shipments.get(awb);
    if (!s) throw new TmsError(`Shipment ${awb} not found`, { status: 404, code: 'NOT_FOUND' });
    return { data: clone(s), attempts: 1 };
  }

  async checkPincode(pincode: string): Promise<{ data: TmsPincodeRecord; attempts: number }> {
    this.stats.pincodeChecks += 1;
    const valid = /^[1-9]\d{5}$/.test(pincode);
    let serviceable = false;
    if (valid) {
      if (this.unserviceable.has(pincode)) serviceable = false;
      else if (this.strictPincodes) serviceable = this.serviceable.has(pincode);
      else serviceable = true;
    }
    return { data: { pincode, valid, serviceable }, attempts: 1 };
  }

  private async performWrite(
    awb: string,
    action: string,
    key: string,
    payload: unknown,
    apply: (shipment: TmsShipmentRecord) => { event: string; detail: string },
  ): Promise<TmsWriteResult> {
    if (!key) {
      throw new TmsError('Idempotency-Key required', { status: 400, code: 'MISSING_IDEMPOTENCY_KEY' });
    }
    this.stats.writeCalls += 1;
    const payloadSig = JSON.stringify(payload ?? {});
    const existing = this.idempotency.get(key);
    if (existing) {
      if (existing.awb !== awb || existing.action !== action || existing.payload !== payloadSig) {
        throw new TmsError('Idempotency-Key reused with a different request', {
          status: 409,
          code: 'IDEMPOTENCY_KEY_REUSED',
        });
      }
      this.stats.dedupedWrites += 1;
      return { data: clone(existing.response), attempts: 1 };
    }
    const ship = this.shipments.get(awb);
    if (!ship) throw new TmsError(`Shipment ${awb} not found`, { status: 404, code: 'NOT_FOUND' });

    const { event, detail } = apply(ship);
    if (!ship.timeline) ship.timeline = [];
    ship.timeline.push({ at: this.now().toISOString(), event, detail });
    this.stats.writesApplied += 1;
    const response = clone(ship);
    this.idempotency.set(key, { awb, action, payload: payloadSig, response });

    if (this.loseEvery > 0 && this.stats.writesApplied % this.loseEvery === 0) {
      // The write WAS applied, but the caller never sees the response.
      this.stats.lostResponses += 1;
      throw new TmsError('Simulated lost response after write was applied', {
        status: 503,
        code: 'UPSTREAM_TIMEOUT',
        retryable: true,
        ambiguous: true,
        attempts: 1,
      });
    }
    return { data: clone(response), attempts: 1 };
  }

  async scheduleReattempt(awb: string, payload: ScheduleReattemptPayload, key: string): Promise<TmsWriteResult> {
    return this.performWrite(awb, 'reattempt', key, payload, (ship) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(payload.date)) {
        throw new TmsError('Invalid date', { status: 422, code: 'VALIDATION_ERROR' });
      }
      if (!['morning', 'afternoon', 'evening'].includes(payload.slot)) {
        throw new TmsError('Invalid slot', { status: 422, code: 'VALIDATION_ERROR' });
      }
      const today = istDateString(this.now());
      const dist = daysBetween(today, payload.date);
      if (dist < 0 || dist > 3) {
        throw new TmsError('Date must be between today and 3 days ahead', { status: 422, code: 'VALIDATION_ERROR' });
      }
      if (weekdayOf(payload.date) === 0) {
        throw new TmsError('Sunday is not a delivery day', { status: 422, code: 'SUNDAY_NOT_ALLOWED' });
      }
      // A different idempotency key (new customer intent) overwrites, like the sandbox.
      ship.next_attempt = { date: payload.date, slot: payload.slot as 'morning' | 'afternoon' | 'evening' };
      ship.status = 'REATTEMPT_SCHEDULED';
      return { event: 'REATTEMPT_SCHEDULED', detail: `${payload.date} ${payload.slot}` };
    });
  }

  async updateAddress(awb: string, payload: UpdateAddressPayload, key: string): Promise<TmsWriteResult> {
    return this.performWrite(awb, 'address', key, payload, (ship) => {
      if (!payload.line1 || !payload.pincode) {
        throw new TmsError('Address line and pincode are required', { status: 422, code: 'VALIDATION_ERROR' });
      }
      ship.address = {
        line1: payload.line1,
        landmark: payload.landmark,
        city: payload.city,
        pincode: payload.pincode,
      };
      return { event: 'ADDRESS_UPDATED', detail: `${payload.line1}, ${payload.landmark}, ${payload.pincode}` };
    });
  }

  async switchToPrepaid(awb: string, key: string): Promise<TmsWriteResult> {
    return this.performWrite(awb, 'prepaid', key, { mode: 'prepaid' }, (ship) => {
      ship.payment_mode = 'PREPAID_PENDING';
      ship.payment_link = `https://pay.dellivery.example/${awb}`;
      return { event: 'PAYMENT_MODE_CHANGED', detail: 'prepaid (payment link sent)' };
    });
  }

  async confirmRto(awb: string, reason: string, key: string): Promise<TmsWriteResult> {
    return this.performWrite(awb, 'rto', key, { reason }, (ship) => {
      ship.status = 'RTO_CONFIRMED';
      return { event: 'RTO_CONFIRMED', detail: reason };
    });
  }

  async optOut(awb: string, key: string): Promise<TmsWriteResult> {
    return this.performWrite(awb, 'optout', key, {}, (ship) => {
      ship.opted_out = true;
      return { event: 'CUSTOMER_OPTED_OUT', detail: 'Customer sent STOP' };
    });
  }
}

/** Helper to create a synthetic NDR for tests/harness. */
export function makeNdr(partial: Partial<TmsNdrRecord> & { awb: string }): TmsNdrRecord {
  return {
    ndr_id: `NDR-${partial.awb}`,
    awb: partial.awb,
    brand: partial.brand || 'Wakefit',
    reason_code: partial.reason_code || 'CUSTOMER_NOT_REACHABLE',
    courier_remark: partial.courier_remark || 'Phone switched off, no answer at door',
    attempt_no: partial.attempt_no ?? 1,
    attempted_at: partial.attempted_at || '2026-12-14T04:00:00.000Z',
    payment_mode: partial.payment_mode || 'COD',
    cod_amount: partial.cod_amount ?? 499,
    customer: partial.customer || { name: 'Test Customer', phone: '9876543210', preferred_language: 'en' },
    address: partial.address || { line1: '12, MG Road', city: 'Bengaluru', pincode: '560038' },
    items: partial.items || [{ sku: 'SKU-1', name: 'Kurta', qty: 1 }],
  };
}

/** Next non-Sunday date at least `minOffset` days from today, inside the 0–3 window. */
export function nextDeliverableDate(today: string, minOffset = 1): string {
  for (let offset = minOffset; offset <= 3; offset++) {
    const date = addDays(today, offset);
    if (weekdayOf(date) !== 0) return date;
  }
  return addDays(today, 1);
}
