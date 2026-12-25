import type { ValveState } from '../types/telemetry';

export interface InterlockDecision {
  allowed: boolean;
  reason: string;
}

/**
 * Validates whether a system reset is permitted under safety interlock rules.
 */
export function canPerformReset(gasAlert: boolean, gasAdc: number, threshold: number): InterlockDecision {
  if (gasAlert || gasAdc >= threshold) {
    return {
      allowed: false,
      reason: `Reset blocked: gas reading (${gasAdc} ADC) is at or above the safety threshold (${threshold} ADC).`,
    };
  }
  return {
    allowed: true,
    reason: 'Gas concentration is within safe limits. Reset permitted.',
  };
}

/**
 * Validates whether opening the motorized valve is permitted under safety interlock rules.
 */
export function canOpenValve(
  tripped: boolean,
  gasAlert: boolean,
  valve: ValveState
): InterlockDecision {
  if (gasAlert) {
    return {
      allowed: false,
      reason: 'Valve open blocked: active gas leak alert detected.',
    };
  }
  if (tripped) {
    return {
      allowed: false,
      reason: 'Valve open blocked: emergency trip is latched. Perform System Reset first.',
    };
  }
  if (valve === 'MOVING') {
    return {
      allowed: false,
      reason: 'Valve actuator motor is currently moving. Wait until motion completes.',
    };
  }
  return {
    allowed: true,
    reason: 'Safety interlocks clear. Valve open command allowed.',
  };
}

/**
 * Strict LAN IPv4 validator that blocks loopback, link-local metadata, multicast, and invalid hosts.
 */
export function validateLanIpv4(raw: string): { valid: boolean; normalized: string; error?: string } {
  const value = raw.trim();
  const match = value.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) {
    return { valid: false, normalized: value, error: 'Enter a valid IPv4 address (e.g., 192.168.1.40).' };
  }
  const octets = match.slice(1).map((o) => Number(o));
  if (octets.some((o) => !Number.isInteger(o) || o < 0 || o > 255)) {
    return { valid: false, normalized: value, error: 'Each IPv4 octet must be between 0 and 255.' };
  }
  const [a, b] = octets;
  if (a === 127) {
    return { valid: false, normalized: value, error: 'Loopback addresses (127.0.0.0/8) are not allowed.' };
  }
  if (a === 169 && b === 254) {
    return { valid: false, normalized: value, error: 'Link-local addresses (169.254.0.0/16) are blocked.' };
  }
  if (a === 0 || a >= 224) {
    return { valid: false, normalized: value, error: 'Unspecified or multicast IPv4 addresses are not allowed.' };
  }
  return { valid: true, normalized: octets.join('.') };
}

/**
 * Prevents CSV spreadsheet formula injection when exporting telemetry rows.
 */
export function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const guarded = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(guarded)) {
    return `"${guarded.replace(/"/g, '""')}"`;
  }
  return guarded;
}
