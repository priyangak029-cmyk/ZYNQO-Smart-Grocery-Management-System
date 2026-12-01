import React from 'react';

interface BrandProps {
  variant?: 'light' | 'dark';
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
}

/**
 * ZYNQO Creative Z-shaped Shopping Cart + Subtle Leaf Logo
 * Designed to stay crisp on both light (white/mint) and dark (emerald/slate) backgrounds.
 */
export const ZynqoCartMark: React.FC<{ variant?: 'light' | 'dark'; className?: string }> = ({
  variant = 'light',
  className = 'w-9 h-9',
}) => {
  const bg = variant === 'dark' ? '#FFFFFF' : '#064E3B';
  const strokePrimary = variant === 'dark' ? '#064E3B' : '#FFFFFF';
  const strokeAccent = variant === 'dark' ? '#059669' : '#34D399';

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="64" height="64" rx="16" fill={bg} />
      {/* Handle and top basket edge */}
      <path
        d="M12 18H19L23 28H47L42 40H21"
        stroke={strokePrimary}
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Creative Z-shaped cart body inside */}
      <path
        d="M23 28H46L22 40H44"
        stroke={strokeAccent}
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Cart wheels */}
      <circle cx="25" cy="48" r="3.2" fill={strokePrimary} />
      <circle cx="41" cy="48" r="3.2" fill={strokePrimary} />
      {/* Subtle leaf element emerging from the cart */}
      <path
        d="M44 23C44 16.5 49 12 54.5 13C55 18.5 50.5 23.5 44 23Z"
        fill={strokeAccent}
      />
      <path
        d="M44 23C47.2 20 50 17.5 52.2 15.2"
        stroke={bg}
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
};

export const ZynqoLogo: React.FC<BrandProps> = ({
  variant = 'light',
  size = 'md',
  showText = true,
}) => {
  const iconSize = size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-12 h-12' : 'w-9 h-9';
  const textSize = size === 'sm' ? 'text-lg' : size === 'lg' ? 'text-2xl' : 'text-xl';
  const textColor = variant === 'dark' ? 'text-white' : 'text-slate-900';

  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <ZynqoCartMark variant={variant} className={iconSize} />
      {showText && (
        <span className={`font-display font-extrabold tracking-tight ${textSize} ${textColor}`}>
          ZYNQO
        </span>
      )}
    </span>
  );
};

export const ZynqoAppIcon: React.FC<{ size?: number }> = ({ size = 72 }) => {
  return (
    <div
      style={{ width: size, height: size }}
      className="rounded-[24%] bg-[#064E3B] shadow-lg shadow-emerald-950/20 flex items-center justify-center p-2 border border-emerald-400/20"
    >
      <ZynqoCartMark variant="light" className="w-full h-full" />
    </div>
  );
};
