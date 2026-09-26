/** The app icon (clock on the brand blue), inline so it needs no asset fetch. */
export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" aria-hidden>
      <rect width="512" height="512" rx="112" fill="#0b3b5e" />
      <circle cx="256" cy="256" r="150" fill="#fff" />
      <circle cx="256" cy="256" r="14" fill="#0b3b5e" />
      <path d="M256 256V150" stroke="#0b3b5e" strokeWidth="22" strokeLinecap="round" />
      <path d="M256 256l74 44" stroke="#0b3b5e" strokeWidth="22" strokeLinecap="round" />
      <path
        d="M256 128v18M384 256h-18M256 384v-18M128 256h18"
        stroke="#0b3b5e"
        strokeWidth="14"
        strokeLinecap="round"
      />
    </svg>
  );
}
