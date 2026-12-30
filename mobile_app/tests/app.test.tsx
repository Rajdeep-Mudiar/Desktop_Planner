import { describe, expect, it } from 'vitest';
import { formatMoney, parseMoneyToMinor, formatBytes } from '@/services/api';

describe('Financial exact integer math helpers', () => {
  it('parses decimal currency strings to integer minor units safely', () => {
    expect(parseMoneyToMinor('125.50')).toBe(12550);
    expect(parseMoneyToMinor('1000')).toBe(100000);
    expect(parseMoneyToMinor('0.99')).toBe(99);
    expect(parseMoneyToMinor('₹49.5')).toBe(4950);
    expect(parseMoneyToMinor('12.345')).toBe(1234);
  });

  it('avoids floating point addition bugs when summing minor units', () => {
    const a = parseMoneyToMinor('0.10');
    const b = parseMoneyToMinor('0.20');
    expect(a + b).toBe(30);
    expect(formatMoney(a + b, '$')).toBe('$0.30');
  });

  it('formats negative and zero balances cleanly', () => {
    expect(formatMoney(0, '₹')).toBe('₹0');
    expect(formatMoney(-25050, '₹')).toBe('-₹250.50');
    expect(formatMoney(150000, '₹')).toBe('₹1,500');
  });
});

describe('Formatting helpers', () => {
  it('formats byte sizes cleanly', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
  });
});
