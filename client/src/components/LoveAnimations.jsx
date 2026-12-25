import { Heart } from 'lucide-react';

/**
 * Subtle translucent SVG hearts drifting gently in the background.
 * Designed for LoginPage and Wedding Hub Hero — romantic without emoji clutter.
 */
const HEART_CONFIGS = [
  { left: '8%', size: 14, delay: '0s', duration: '9s', opacity: 0.22 },
  { left: '22%', size: 10, delay: '2.2s', duration: '11s', opacity: 0.16 },
  { left: '42%', size: 16, delay: '4.1s', duration: '10s', opacity: 0.18 },
  { left: '65%', size: 12, delay: '1.4s', duration: '12s', opacity: 0.2 },
  { left: '81%', size: 15, delay: '3.3s', duration: '9.5s', opacity: 0.22 },
  { left: '92%', size: 11, delay: '5.5s', duration: '11.5s', opacity: 0.15 }
];

export function FloatingHearts({ count = 6, className = '' }) {
  return (
    <div
      className={`pointer-events-none absolute inset-0 overflow-hidden select-none ${className}`}
      aria-hidden="true"
    >
      {HEART_CONFIGS.slice(0, count).map((h, i) => (
        <span
          key={i}
          className="floating-heart"
          style={{
            left: h.left,
            animationDelay: h.delay,
            animationDuration: h.duration,
            opacity: h.opacity,
            color: 'var(--color-accent)'
          }}
        >
          <Heart width={h.size} height={h.size} fill="currentColor" strokeWidth={0} />
        </span>
      ))}
    </div>
  );
}

/**
 * Celebratory rose heart burst shown briefly when completing a wedding milestone,
 * making a savings deposit, or updating an investment pocket.
 */
const BURST_PARTICLES = [
  { tx: '-64px', ty: '-54px', rot: '-18deg', delay: '0ms', size: 18 },
  { tx: '-28px', ty: '-82px', rot: '-8deg', delay: '40ms', size: 22 },
  { tx: '24px', ty: '-86px', rot: '10deg', delay: '20ms', size: 20 },
  { tx: '66px', ty: '-52px', rot: '22deg', delay: '60ms', size: 17 },
  { tx: '-48px', ty: '-18px', rot: '-25deg', delay: '80ms', size: 14 },
  { tx: '50px', ty: '-16px', rot: '24deg', delay: '70ms', size: 15 },
  { tx: '0px', ty: '-98px', rot: '0deg', delay: '10ms', size: 26 }
];

export function HeartBurst({ active }) {
  if (!active) return null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-[130] flex items-center justify-center"
      aria-hidden="true"
    >
      <div className="relative">
        {BURST_PARTICLES.map((p, idx) => (
          <span
            key={idx}
            className="heart-burst-particle"
            style={{
              '--tx': p.tx,
              '--ty': p.ty,
              '--rot': p.rot,
              animationDelay: p.delay,
              color: 'var(--color-accent)'
            }}
          >
            <Heart width={p.size} height={p.size} fill="currentColor" strokeWidth={0} />
          </span>
        ))}
      </div>
    </div>
  );
}
