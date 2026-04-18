export default function Logo({ size = 'md', showText = true }) {
  const sizes = {
    sm: { ball: 28, font: '1rem' },
    md: { ball: 40, font: '1.4rem' },
    lg: { ball: 64, font: '2rem' },
    xl: { ball: 96, font: '2.8rem' },
  };
  const s = sizes[size] || sizes.md;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <svg
        width={s.ball}
        height={s.ball}
        viewBox="0 0 64 64"
        xmlns="http://www.w3.org/2000/svg"
        style={{ flexShrink: 0 }}
      >
        <circle cx="32" cy="32" r="30" fill="#F5E642" stroke="#d4c515" strokeWidth="2" />
        {/* Holes pattern */}
        {[
          [22, 22], [42, 22], [32, 32],
          [22, 42], [42, 42], [14, 32],
          [50, 32], [32, 14], [32, 50],
        ].map(([cx, cy], i) => (
          <circle key={i} cx={cx} cy={cy} r="3.5" fill="white" opacity="0.75" />
        ))}
      </svg>
      {showText && (
        <span style={{
          fontSize: s.font,
          fontWeight: 800,
          color: '#1A1A1A',
          letterSpacing: '-0.02em',
          lineHeight: 1,
        }}>
          Nova<span style={{ color: '#4CAF50' }}>Pickle</span>
        </span>
      )}
    </div>
  );
}
