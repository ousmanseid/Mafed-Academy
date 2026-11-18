/**
 * MAFED Academy SMIS — Ethiopian Birr (ETB) Monetary Utility
 * Rules:
 * - BR-027: All monetary values in ETB with NUMERIC(12,2) fixed-point precision.
 * - DR-03: Zero floating-point rounding errors; internal representation in integer cents (1 ETB = 100 cents).
 * - UP-8: Right-aligned tabular representation 'ETB 1,234.56'.
 */

export class EtbCurrency {
  private readonly cents: bigint;

  private constructor(cents: bigint) {
    this.cents = cents;
  }

  public static fromCents(cents: number | bigint): EtbCurrency {
    return new EtbCurrency(BigInt(cents));
  }

  public static fromBirr(birr: number | string): EtbCurrency {
    if (typeof birr === 'number') {
      if (!Number.isFinite(birr)) {
        throw new Error('Invalid numeric value for ETB amount');
      }
      // Round to 2 decimal places to avoid floating point anomalies
      const cents = BigInt(Math.round(birr * 100));
      return new EtbCurrency(cents);
    }

    const trimmed = birr.trim().replace(/,/g, '');
    const parts = trimmed.split('.');
    if (parts.length > 2) {
      throw new Error(`Invalid ETB currency string: '${birr}'`);
    }

    const wholePart = parts[0] || '0';
    const whole = BigInt(wholePart);
    const fracStr = (parts[1] || '').padEnd(2, '0').slice(0, 2);
    const frac = BigInt(fracStr);

    const isNegative = wholePart.startsWith('-');
    const totalCents = isNegative ? whole * 100n - frac : whole * 100n + frac;

    return new EtbCurrency(totalCents);
  }

  public static zero(): EtbCurrency {
    return new EtbCurrency(0n);
  }

  public toCents(): bigint {
    return this.cents;
  }

  public toNumber(): number {
    return Number(this.cents) / 100;
  }

  public toFixed(): string {
    const isNeg = this.cents < 0n;
    const absCents = isNeg ? -this.cents : this.cents;
    const whole = (absCents / 100n).toString();
    const frac = (absCents % 100n).toString().padStart(2, '0');
    return `${isNeg ? '-' : ''}${whole}.${frac}`;
  }

  public format(options?: { includeCode?: boolean; locale?: string }): string {
    const includeCode = options?.includeCode ?? true;
    const isNeg = this.cents < 0n;
    const absCents = isNeg ? -this.cents : this.cents;
    const whole = absCents / 100n;
    const frac = (absCents % 100n).toString().padStart(2, '0');

    // Add thousands separators
    const wholeFormatted = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    const formatted = `${isNeg ? '-' : ''}${wholeFormatted}.${frac}`;

    return includeCode ? `ETB ${formatted}` : formatted;
  }

  public add(other: EtbCurrency): EtbCurrency {
    return new EtbCurrency(this.cents + other.cents);
  }

  public subtract(other: EtbCurrency): EtbCurrency {
    return new EtbCurrency(this.cents - other.cents);
  }

  public multiply(factor: number): EtbCurrency {
    const newCents = BigInt(Math.round(Number(this.cents) * factor));
    return new EtbCurrency(newCents);
  }

  public isZero(): boolean {
    return this.cents === 0n;
  }

  public isPositive(): boolean {
    return this.cents > 0n;
  }

  public isNegative(): boolean {
    return this.cents < 0n;
  }

  public compareTo(other: EtbCurrency): number {
    if (this.cents < other.cents) return -1;
    if (this.cents > other.cents) return 1;
    return 0;
  }

  public equals(other: EtbCurrency): boolean {
    return this.cents === other.cents;
  }

  public isGreaterThan(other: EtbCurrency): boolean {
    return this.cents > other.cents;
  }

  public isLessThan(other: EtbCurrency): boolean {
    return this.cents < other.cents;
  }
}
