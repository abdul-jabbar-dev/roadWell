const ROAD = 'M170 412V112H272a84 84 0 0 1 0 168H170M258 280L356 412';

/** The R of the logo: a road with its dashed line. */
export function Mark({ size = 36 }: { size?: number }) {
  return (
    <svg viewBox="0 0 512 512" width={size} height={size} aria-hidden="true">
      <rect width="512" height="512" rx="112" fill="#fff" />
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d={ROAD} stroke="#0d443e" strokeWidth="72" />
        <path d={ROAD} stroke="#f5a623" strokeWidth="12" strokeDasharray="24 30" />
      </g>
    </svg>
  );
}
