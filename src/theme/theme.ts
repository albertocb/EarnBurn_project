export const colors = {
  background: '#000000', // True black for OLED
  surface: '#0A0A0A', // Very dark grey for cards
  surfaceHighlight: '#1A1A1A', // Slightly lighter for interactive elements
  primary: '#E1FF00', // Brighter Neon Volt
  secondary: '#00E5FF', // Electric Blue
  accent: '#00FF85', // Vibrant Green for alerts/active states
  text: '#FFFFFF',
  textSecondary: '#A1A1AA',
  // Small or secondary text that still has to be read: 4.9:1 on black.
  textDim: '#7A7A84',
  // Locked, paused or unavailable items only; too faint for text that has to be read.
  textDisabled: '#52525B',
  border: '#262626', // Softer border
  success: '#00FF99',
  error: '#FF6B6B', // 7.6:1 on black: a darker red reads poorly next to the neon accents
  warning: '#FFC107', // Amber
  primaryBg: 'rgba(225, 255, 0, 0.1)',
  // Opaque, so that what is behind a floating bar does not show through.
  noticeBg: '#222608',
  warningBg: 'rgba(255, 193, 7, 0.1)',
  errorBg: 'rgba(255, 107, 107, 0.12)',
  dim: '#3F3F46', // Muted Gray
  overlay: 'rgba(0,0,0,0.8)',
};

export const spacing = {
  xs: 4,
  s: 8,
  m: 16,
  l: 24,
  xl: 32,
  xxl: 48,
};

export const borderRadius = {
  s: 8,
  m: 12,
  l: 16,
  xl: 24,
  round: 9999,
};

export const typography = {
  h1: { fontSize: 32, fontWeight: '700' as const, color: colors.text },
  h2: { fontSize: 24, fontWeight: '600' as const, color: colors.text },
  h3: { fontSize: 20, fontWeight: '600' as const, color: colors.text },
  body: { fontSize: 16, fontWeight: '400' as const, color: colors.textSecondary },
  bodyBold: { fontSize: 16, fontWeight: '600' as const, color: colors.text },
  caption: { fontSize: 12, fontWeight: '400' as const, color: colors.textDim },
  // Warnings and errors (set the colour): larger and heavier than a caption so they are not missed.
  alert: { fontSize: 14, fontWeight: '600' as const },
  button: { fontSize: 16, fontWeight: '700' as const, color: colors.background, textTransform: 'uppercase' as const }, // Primary button text
  sectionHeader: { fontSize: 18, fontWeight: '600' as const, color: colors.text, marginBottom: spacing.s },
};

