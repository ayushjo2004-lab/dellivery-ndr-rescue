import { shortHash } from '../utils';

/**
 * Deterministic idempotency keys.
 * Same AWB + action + canonical payload => same key forever, across retries,
 * duplicate confirmations, serverless cold starts and even a restarted
 * conversation. TMS dedupes on this key, so a lost response can never create a
 * second reschedule.
 */
export const idempotencyKeys = {
  reattempt(awb: string, date: string, slot: string): string {
    return `ndr:${awb}:reattempt:${shortHash(`${date}|${slot}`, 20)}`;
  },
  address(awb: string, line1: string, landmark: string, pincode: string): string {
    const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
    return `ndr:${awb}:address:${shortHash(`${norm(line1)}|${norm(landmark)}|${pincode}`, 20)}`;
  },
  prepaid(awb: string): string {
    return `ndr:${awb}:prepaid`;
  },
  rto(awb: string): string {
    return `ndr:${awb}:rto`;
  },
  optOut(awb: string): string {
    return `ndr:${awb}:optout`;
  },
};
