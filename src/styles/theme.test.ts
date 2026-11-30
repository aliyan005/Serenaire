import { describe, expect, it } from 'vitest';
import { SERENAIRE_PALETTE, SERENAIRE_RADII } from './theme';
import { UI_COPY } from '../i18n/translations';

describe('Phase 1 Design System & Localization', () => {
  it('defines SERENAIRE brand color tokens', () => {
    expect(SERENAIRE_PALETTE.deepEmerald).toBe('#123B32');
    expect(SERENAIRE_PALETTE.champagneGold).toBe('#D4AF6A');
    expect(SERENAIRE_PALETTE.warmIvory).toBe('#F7F5EF');
    expect(SERENAIRE_PALETTE.softSage).toBe('#DCE8DF');
    expect(SERENAIRE_PALETTE.charcoal).toBe('#252925');
    expect(SERENAIRE_PALETTE.white).toBe('#FFFFFF');
  });

  it('preserves editorial geometry tokens', () => {
    expect(SERENAIRE_RADII.card).toBe('12px');
    expect(SERENAIRE_RADII.pill).toBe('999px');
  });

  it('provides complete English and Urdu copy', () => {
    expect(UI_COPY.en.brand).toBe('SERENAIRE');
    expect(UI_COPY.ur.brand.length).toBeGreaterThan(0);
  });
});
