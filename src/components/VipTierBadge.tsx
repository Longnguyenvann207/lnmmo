import React, { useState } from 'react';
import { Award, Crown, Gem, Shield, Sparkles } from 'lucide-react';
import { MembershipLevel } from '../types';
import { VIP_TIER_ASSETS } from '../lib/constants';
import { normalizeVipLevel, VIP_TIER_META, VipTierKey } from '../lib/utils';

interface VipTierBadgeProps {
  level?: MembershipLevel | string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  showLabel?: boolean;
  showViLabel?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<VipTierBadgeProps['size']>, string> = {
  xs: 'w-6 h-6',
  sm: 'w-8 h-8',
  md: 'w-11 h-11',
  lg: 'w-14 h-14',
  xl: 'w-20 h-20',
};

const ICON_CLASSES: Record<NonNullable<VipTierBadgeProps['size']>, string> = {
  xs: 'w-3.5 h-3.5',
  sm: 'w-4 h-4',
  md: 'w-5 h-5',
  lg: 'w-6 h-6',
  xl: 'w-9 h-9',
};

function FallbackTierIcon({ tier, className }: { tier: VipTierKey; className: string }) {
  if (tier === 'Diamond') return <Gem className={className} />;
  if (tier === 'Platinum') return <Sparkles className={className} />;
  if (tier === 'Gold') return <Crown className={className} />;
  if (tier === 'Silver') return <Award className={className} />;
  return <Shield className={className} />;
}

export function VipTierBadge({
  level,
  size = 'md',
  showLabel = false,
  showViLabel = false,
  className = '',
}: VipTierBadgeProps) {
  const tier = normalizeVipLevel(level);
  const meta = VIP_TIER_META[tier];
  const imgSrc = VIP_TIER_ASSETS[tier];
  const [imgFailed, setImgFailed] = useState(false);

  const emblem = (
    <div
      className={`relative shrink-0 rounded-xl bg-[#080B12] border overflow-hidden ring-1 flex items-center justify-center ${SIZE_CLASSES[size]} ${meta.ringClass} ${size === 'lg' || size === 'xl' ? meta.glowClass : ''}`}
      title={`Hạng VIP ${meta.label} (${meta.viLabel})`}
    >
      {!imgFailed ? (
        <img
          src={imgSrc}
          alt={`Huy hiệu hạng ${meta.label}`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover scale-[1.06]"
        />
      ) : (
        <FallbackTierIcon tier={tier} className={`${ICON_CLASSES[size]} ${meta.textClass}`} />
      )}
    </div>
  );

  if (!showLabel) {
    return <span className={`inline-flex items-center shrink-0 ${className}`}>{emblem}</span>;
  }

  return (
    <span className={`inline-flex items-center gap-2.5 min-w-0 ${className}`}>
      {emblem}
      <span className="min-w-0 leading-tight">
        <span className={`block font-display font-semibold whitespace-nowrap ${size === 'xs' || size === 'sm' ? 'text-xs' : 'text-sm'} ${meta.textClass}`}>
          {meta.label}
        </span>
        {showViLabel && (
          <span className="block text-[11px] text-[#94A3B8] whitespace-nowrap">
            Hạng {meta.viLabel}
          </span>
        )}
      </span>
    </span>
  );
}
