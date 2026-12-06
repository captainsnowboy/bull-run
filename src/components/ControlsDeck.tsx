import { useRef } from 'react';
import { CHARGE_MAX } from '../game/simulation';

export interface ControlsDeckProps {
  visible: boolean;
  chargeMeter: number;
  chargeActive: boolean;
  chargeRatio: number;
  onJump: () => void;
  onDodgeChange: (held: boolean) => void;
  onCharge: () => void;
}

export function ControlsDeck({
  visible,
  chargeMeter,
  chargeActive,
  chargeRatio,
  onJump,
  onDodgeChange,
  onCharge,
}: ControlsDeckProps) {
  const dodgePointerId = useRef<number | null>(null);

  if (!visible) return null;

  const ready = chargeMeter >= CHARGE_MAX && !chargeActive;
  const fillFrac = chargeActive ? chargeRatio : Math.min(1, chargeMeter / CHARGE_MAX);
  const r = 24;
  const circ = 2 * Math.PI * r;
  const dashOff = circ * (1 - fillFrac);

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex items-end justify-between gap-2 px-3"
      style={{
        paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom, 0px))',
        paddingLeft: 'max(0.85rem, env(safe-area-inset-left, 0px))',
        paddingRight: 'max(0.85rem, env(safe-area-inset-right, 0px))',
      }}
    >
      {/* Left thumb: DODGE (hold, pointerId isolated) */}
      <button
        type="button"
        aria-label="Dodge (hold)"
        onPointerDown={(e) => {
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          dodgePointerId.current = e.pointerId;
          onDodgeChange(true);
        }}
        onPointerUp={(e) => {
          e.stopPropagation();
          if (dodgePointerId.current === e.pointerId) {
            dodgePointerId.current = null;
            onDodgeChange(false);
          }
        }}
        onPointerCancel={(e) => {
          e.stopPropagation();
          if (dodgePointerId.current === e.pointerId) {
            dodgePointerId.current = null;
            onDodgeChange(false);
          }
        }}
        onLostPointerCapture={() => {
          if (dodgePointerId.current !== null) {
            dodgePointerId.current = null;
            onDodgeChange(false);
          }
        }}
        className="btn-bronze pointer-events-auto !min-h-[56px] min-w-[112px] !rounded-xl !px-4 active:!translate-y-[2px] [@media(max-height:480px)]:!min-h-[46px] [@media(max-height:480px)]:min-w-[96px]"
      >
        <svg viewBox="0 0 16 16" className="h-4 w-4 text-[var(--gold)]" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M8 3v10" />
          <path d="M4 9l4 4 4-4" />
        </svg>
        <span className="f-anton text-[18px] tracking-wider [@media(max-height:480px)]:text-[15px]">DODGE</span>
      </button>

      {/* Center: CHARGE radial ring (fills 0..12, pulses gold when ready) */}
      <button
        type="button"
        aria-label={ready ? 'Activate Charge' : `Charge ${chargeMeter} of ${CHARGE_MAX}`}
        onPointerDown={(e) => {
          e.stopPropagation();
          onCharge();
        }}
        className={`pointer-events-auto relative flex h-[66px] w-[66px] shrink-0 items-center justify-center rounded-full border-3 bg-[rgba(14,13,12,0.92)] transition [@media(max-height:480px)]:h-[54px] [@media(max-height:480px)]:w-[54px] ${
          chargeActive
            ? 'scale-105 border-[var(--gold)] shadow-[0_0_0_4px_rgba(242,178,74,0.35)]'
            : ready
              ? 'pulse-slow border-[var(--gold)] shadow-[0_0_0_4px_rgba(242,178,74,0.4)]'
              : 'border-[var(--bronze)]/70'
        }`}
      >
        <svg viewBox="0 0 58 58" className="h-full w-full -rotate-90" aria-hidden="true">
          <circle cx="29" cy="29" r={r} fill="none" stroke="rgba(232,223,201,0.16)" strokeWidth="5" />
          <circle
            cx="29"
            cy="29"
            r={r}
            fill="none"
            stroke={chargeActive ? '#2FD27A' : ready ? '#F2B24A' : '#C97B1A'}
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={dashOff}
          />
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center leading-none">
          <span
            className={`f-anton text-[12px] tracking-wider [@media(max-height:480px)]:text-[10px] ${
              chargeActive || ready ? 'text-[var(--gold)]' : 'text-[var(--newsprint)]'
            }`}
          >
            {chargeActive ? 'RUSH' : 'CHARGE'}
          </span>
          <span className="f-plex mt-0.5 text-[9px] font-semibold tabular-nums text-[var(--newsprint)]/85">
            {chargeActive ? 'ON' : `${chargeMeter}/${CHARGE_MAX}`}
          </span>
        </div>
      </button>

      {/* Right thumb: JUMP (instant on pointerdown) */}
      <button
        type="button"
        aria-label="Jump"
        onPointerDown={(e) => {
          e.stopPropagation();
          onJump();
        }}
        className="btn-bronze btn-primary pointer-events-auto !min-h-[56px] min-w-[112px] !rounded-xl !px-4 [@media(max-height:480px)]:!min-h-[46px] [@media(max-height:480px)]:min-w-[96px]"
      >
        <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M8 13V3" />
          <path d="M4 7l4-4 4 4" />
        </svg>
        <span className="f-anton text-[18px] tracking-wider [@media(max-height:480px)]:text-[15px]">JUMP</span>
      </button>
    </div>
  );
}
