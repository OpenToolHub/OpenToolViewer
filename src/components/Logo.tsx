export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" aria-hidden="true" className="logo">
      <defs>
        <linearGradient id="otv-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4F7BFF" />
          <stop offset="1" stopColor="#7B3FF2" />
        </linearGradient>
      </defs>
      <rect x="16" y="16" width="480" height="480" rx="112" fill="url(#otv-bg)" />
      <rect x="104" y="128" width="304" height="256" rx="40" fill="#fff" />
      <circle cx="320" cy="198" r="30" fill="#FFB84D" />
      <path d="M128 360l84-104a16 16 0 0 1 25 0l59 73 32-36a16 16 0 0 1 24 0l52 67z" fill="#6B5CF6" />
    </svg>
  );
}
