export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="512" height="512" rx="112" fill="#191B24" stroke="#303341" strokeWidth="16" />
      <path
        d="M156 264L224 332L364 184"
        stroke="#55D69A"
        strokeWidth="42"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="364" cy="140" r="26" fill="#9275F5" />
    </svg>
  );
}
