import { describe, expect, it } from 'vitest';
import { coverBox, fitWithin, orderBetween } from './layout';

describe('widget item sizes and places', () => {
  it('shrinks by the longer side and never enlarges', () => {
    expect(fitWithin(4000, 3000, 640)).toEqual({ width: 640, height: 480 });
    expect(fitWithin(40, 60, 640)).toEqual({ width: 40, height: 60 });
    expect(fitWithin(5000, 2, 640)).toEqual({ width: 640, height: 1 });
  });

  it('fills the cell only with a picture of nearly its shape', () => {
    expect(coverBox(660, 1000, 2 / 3)).toEqual({ width: 100, height: 100 });
    expect(coverBox(800, 600, 2 / 3)).toEqual({ width: 100, height: 50 });
    expect(coverBox(100, 300, 2 / 3).width).toBeCloseTo(50);
  });

  it('puts a moved item between its new neighbours', () => {
    expect(orderBetween(1, 2)).toBe(1.5);
    expect(orderBetween(undefined, -3)).toBe(-4);
    expect(orderBetween(7, undefined)).toBe(8);
  });
});
