export const SERENAIRE_PALETTE = {
  deepEmerald: '#123B32',
  champagneGold: '#D4AF6A',
  warmIvory: '#F7F5EF',
  softSage: '#DCE8DF',
  charcoal: '#252925',
  white: '#FFFFFF',
  darkCanvas: '#0C100E',
  darkSurface: '#141A17',
} as const;

export const SERENAIRE_TYPOGRAPHY = {
  display: "'Playfair Display', Georgia, serif",
  sans: "'DM Sans', -apple-system, BlinkMacSystemFont, sans-serif",
  mono: "'DM Mono', monospace",
  urdu: "'Noto Nastaliq Urdu', 'DM Sans', serif",
} as const;

export const SERENAIRE_RADII = {
  card: '12px',
  pill: '999px',
} as const;

export const SERENAIRE_EASING = {
  out: 'cubic-bezier(0.23, 1, 0.32, 1)',
  inOut: 'cubic-bezier(0.77, 0, 0.175, 1)',
  drawer: 'cubic-bezier(0.32, 0.72, 0, 1)',
} as const;
