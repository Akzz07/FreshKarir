import React from 'react';
import Image from 'next/image';

interface LogoProps {
  className?: string;
  size?: number; // Height in pixels when not fullWidth
  fullWidth?: boolean;
  textColor?: string;
  iconBg?: string;
  showText?: boolean;
}

export const Logo: React.FC<LogoProps> = ({
  className = '',
  size,
  fullWidth = false,
}) => {
  // Aspek rasio gambar asli terpotong ketat (1157 x 565 ≈ 2.05 : 1)
  if (fullWidth) {
    return (
      <div className={`w-full flex items-center justify-center shrink-0 ${className}`}>
        <Image
          src="/images/logo.png"
          alt="FreshCareer"
          width={1157}
          height={565}
          className="w-full h-auto object-contain block max-w-full"
          priority
        />
      </div>
    );
  }

  const h = size || 44;
  const w = Math.round(h * (1157 / 565));

  return (
    <div className={`inline-flex items-center shrink-0 ${className}`}>
      <Image
        src="/images/logo.png"
        alt="FreshCareer"
        width={w * 2}
        height={h * 2}
        style={{ height: `${h}px`, width: 'auto' }}
        className="object-contain block max-w-full"
        priority
      />
    </div>
  );
};
