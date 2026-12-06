export function LuggageIcon({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <span
      style={{ fontSize: size, lineHeight: 1 }}
      className={className}
      role="img"
      aria-label="valise"
    >
      🧳
    </span>
  );
}
