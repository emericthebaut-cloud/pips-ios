interface PodiumIconProps {
  size?: number;
  className?: string;
  strokeWidth?: number;
}

export function PodiumIcon({ size = 24, className, strokeWidth = 2 }: PodiumIconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {/* Numbers above each podium */}
      <text
        x="12"
        y="4.5"
        fontSize="5"
        fontWeight="bold"
        fill="currentColor"
        stroke="none"
        textAnchor="middle"
        dominantBaseline="central"
      >
        1
      </text>
      <text
        x="5"
        y="9.5"
        fontSize="4.5"
        fontWeight="bold"
        fill="currentColor"
        stroke="none"
        textAnchor="middle"
        dominantBaseline="central"
      >
        2
      </text>
      <text
        x="19"
        y="12.5"
        fontSize="4"
        fontWeight="bold"
        fill="currentColor"
        stroke="none"
        textAnchor="middle"
        dominantBaseline="central"
      >
        3
      </text>
      {/* 1st place - center, tallest */}
      <rect x="9" y="6.5" width="6" height="14.5" rx="1" />
      {/* 2nd place - left, medium */}
      <rect x="2" y="11.5" width="6" height="9.5" rx="1" />
      {/* 3rd place - right, shortest */}
      <rect x="16" y="14.5" width="6" height="6.5" rx="1" />
    </svg>
  );
}
