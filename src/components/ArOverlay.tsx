import { projectNormalizedBoxToContainer } from "../ar/videoProjection";
import type { ArTrackerPhase, TrackedCar } from "../types";

export interface VideoViewportMetrics {
  videoWidth: number;
  videoHeight: number;
  containerWidth: number;
  containerHeight: number;
}

export interface ArOverlayProps {
  cars: TrackedCar[];
  phase: ArTrackerPhase;
  paused: boolean;
  lockProgress?: number;
  isLocking?: boolean;
  isScanning?: boolean;
  hasResult?: boolean;
  viewport: VideoViewportMetrics;
  onSelectCar: (carId: string) => void;
}

const GTA_ENVELOP_GRADIENT =
  "linear-gradient(155deg, rgba(96, 165, 250, 0.42) 0%, rgba(167, 139, 250, 0.46) 52%, rgba(244, 114, 182, 0.38) 100%)";

const GTA_LOCKED_TINT =
  "linear-gradient(155deg, rgba(96, 165, 250, 0.2) 0%, rgba(167, 139, 250, 0.24) 52%, rgba(244, 114, 182, 0.18) 100%)";

function VehicleEnvelopFill({
  lockProgress,
  isLocking,
  isScanning,
  hasResult,
}: {
  lockProgress: number;
  isLocking: boolean;
  isScanning: boolean;
  hasResult: boolean;
}) {
  const clampedPct = Math.max(0, Math.min(100, Math.round(lockProgress * 100)));

  if (isScanning) {
    return (
      <div
        data-testid="ar-envelop-overlay"
        data-envelop-state="scanning"
        aria-hidden="true"
        className="pointer-events-none absolute inset-[2px] overflow-hidden rounded-[10px] border border-[#a78bfa]/60"
      >
        <div
          className="waink-envelop-pulse absolute inset-0"
          style={{ background: GTA_ENVELOP_GRADIENT }}
        />
        <div
          data-testid="ar-scanline-animation"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <div className="waink-scanline-sweep h-full w-full">
            <div className="h-[2px] w-full bg-white/95" />
            <div className="h-8 w-full bg-gradient-to-b from-[#60a5fa]/35 to-transparent" />
          </div>
        </div>
      </div>
    );
  }

  if (isLocking && clampedPct > 0) {
    return (
      <div
        data-testid="ar-envelop-overlay"
        data-envelop-state="locking"
        aria-hidden="true"
        className="pointer-events-none absolute inset-[2px] overflow-hidden rounded-[10px] border border-white/30"
      >
        {/* Progressive bottom-to-top translucent GTA VI sweep */}
        <div
          className="absolute right-0 bottom-0 left-0 transition-[height] duration-75"
          style={{
            height: `${clampedPct}%`,
            background: GTA_ENVELOP_GRADIENT,
          }}
        >
          <div className="h-[2px] w-full bg-white/95" />
        </div>
      </div>
    );
  }

  if (hasResult) {
    return (
      <div
        data-testid="ar-envelop-overlay"
        data-envelop-state="found"
        aria-hidden="true"
        className="pointer-events-none absolute inset-[2px] overflow-hidden rounded-[10px] border border-[#a78bfa]/45"
        style={{ background: GTA_LOCKED_TINT }}
      />
    );
  }

  return null;
}

export function ArOverlay({
  cars,
  phase,
  paused,
  lockProgress = 0,
  isLocking = false,
  isScanning = false,
  hasResult = false,
  viewport,
  onSelectCar,
}: ArOverlayProps) {
  const effectiveScanning = isScanning || phase === "SCANNING";
  const clampedPct = Math.max(0, Math.min(100, Math.round(lockProgress * 100)));

  if (cars.length === 0) {
    return (
      <div
        aria-hidden="true"
        data-testid="ar-standby-reticle"
        className="pointer-events-none absolute inset-0 z-[5] flex items-center justify-center"
      >
        <div className="relative h-44 w-64">
          <VehicleEnvelopFill
            lockProgress={lockProgress}
            isLocking={isLocking}
            isScanning={effectiveScanning && !hasResult}
            hasResult={false}
          />
          <div
            className={`absolute inset-0 ${
              (effectiveScanning && !hasResult) || isLocking
                ? "waink-bracket-breathe"
                : ""
            }`}
          >
            <span className="absolute top-0 left-0 h-6 w-6 border-t-[2.5px] border-l-[2.5px] border-[var(--waink-reticle)]" />
            <span className="absolute top-0 right-0 h-6 w-6 border-t-[2.5px] border-r-[2.5px] border-[var(--waink-reticle)]" />
            <span className="absolute bottom-0 left-0 h-6 w-6 border-b-[2.5px] border-l-[2.5px] border-[var(--waink-reticle)]" />
            <span className="absolute right-0 bottom-0 h-6 w-6 border-r-[2.5px] border-b-[2.5px] border-[var(--waink-reticle)]" />
            <span className="absolute top-1/2 left-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--waink-reticle)]" />
          </div>

          {isLocking && !effectiveScanning && (
            <div
              data-testid="locking-indicator"
              className="absolute -top-8 left-1/2 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-[var(--r-hud)] border border-[#a78bfa]/60 bg-[var(--waink-header-bg)] px-2.5 py-1"
            >
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#a78bfa]" />
              <span className="font-hud tabular-nums text-[11px] font-bold tracking-[0.08em] uppercase text-[var(--waink-ink-primary)]">
                LOCKING TARGET {clampedPct}%
              </span>
            </div>
          )}

          {effectiveScanning && !hasResult && (
            <div
              data-testid="scanning-indicator"
              role="status"
              aria-live="polite"
              className="absolute -top-8 left-1/2 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-2.5 py-1"
            >
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--waink-amber)]" />
              <span className="font-hud text-[11px] font-bold tracking-[0.08em] uppercase text-[var(--waink-ink-primary)]">
                LOCKED · SCANNING...
              </span>
            </div>
          )}
        </div>
      </div>
    );
  }

  let secondaryIndex = 0;

  return (
    <div
      data-testid="ar-overlay"
      className="pointer-events-none absolute inset-0 z-[5] overflow-hidden"
    >
      {/* Subtle center crosshair anchor */}
      <span
        aria-hidden="true"
        className="absolute top-1/2 left-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--waink-reticle-secondary)]"
      />

      {cars.map((car) => {
        const rect = projectNormalizedBoxToContainer(
          car.box,
          viewport.videoWidth,
          viewport.videoHeight,
          viewport.containerWidth,
          viewport.containerHeight,
        );
        if (!rect) {
          return null;
        }

        const positionStyle = {
          left: `${rect.leftPct.toFixed(2)}%`,
          top: `${rect.topPct.toFixed(2)}%`,
          width: `${rect.widthPct.toFixed(2)}%`,
          height: `${rect.heightPct.toFixed(2)}%`,
        };

        if (!car.isActive) {
          secondaryIndex += 1;
          const idx = secondaryIndex;
          const targetNoun = car.vehicleType === "motorcycle" ? "motor" : "car";
          return (
            <button
              key={car.id}
              type="button"
              data-testid="ar-secondary-car"
              data-car-id={car.id}
              aria-label={`Tap to focus ${targetNoun} ${idx}`}
              onClick={() => onSelectCar(car.id)}
              style={positionStyle}
              className="pointer-events-auto absolute min-h-[44px] min-w-[44px] cursor-pointer overflow-hidden rounded-[8px] border border-dashed border-[var(--waink-reticle-secondary)] bg-transparent text-left transition-colors hover:border-[var(--waink-reticle)] focus-visible:outline-2 focus-visible:outline-[var(--waink-ink-primary)]"
            >
              <span className="font-hud hud-text-legible absolute top-1 left-1 inline-flex items-center gap-1 whitespace-nowrap rounded-[var(--r-hud)] bg-[var(--waink-hud-scrim)] px-1.5 py-0.5 text-[9.5px] font-bold tracking-[0.06em] uppercase text-[var(--waink-ink-label)]">
                + {car.vehicleType === "motorcycle" ? "MOTOR" : "TAP"}
              </span>
            </button>
          );
        }

        const pillTopClass = rect.topPct < 14 ? "top-1.5" : "-top-7";
        const targetLabel =
          car.vehicleType === "motorcycle" ? "MOTOR TARGET" : "TARGET READY";

        return (
          <div
            key={car.id}
            data-testid="ar-active-reticle"
            data-car-id={car.id}
            data-phase={effectiveScanning ? "SCANNING" : phase}
            style={positionStyle}
            className="pointer-events-none absolute"
          >
            {/* GTA VI Translucent Gradient Envelop Fill */}
            <VehicleEnvelopFill
              lockProgress={lockProgress}
              isLocking={isLocking}
              isScanning={effectiveScanning}
              hasResult={hasResult}
            />

            {/* Authentic GTA 6 WAiNK sharp white L-corner brackets */}
            <div
              className={`absolute inset-0 ${
                effectiveScanning || isLocking ? "waink-bracket-breathe" : ""
              }`}
            >
              <span className="absolute top-0 left-0 h-5 w-5 border-t-[2.5px] border-l-[2.5px] border-[var(--waink-reticle)]" />
              <span className="absolute top-0 right-0 h-5 w-5 border-t-[2.5px] border-r-[2.5px] border-[var(--waink-reticle)]" />
              <span className="absolute bottom-0 left-0 h-5 w-5 border-b-[2.5px] border-l-[2.5px] border-[var(--waink-reticle)]" />
              <span className="absolute right-0 bottom-0 h-5 w-5 border-r-[2.5px] border-b-[2.5px] border-[var(--waink-reticle)]" />
              <span className="absolute top-1/2 left-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--waink-reticle)]" />
            </div>

            {/* Active state pill above reticle */}
            {effectiveScanning ? (
              <div
                data-testid="scanning-indicator"
                role="status"
                aria-live="polite"
                className={`absolute ${pillTopClass} left-1/2 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-2.5 py-1`}
              >
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--waink-amber)]"
                />
                <span className="font-hud text-[11px] font-bold tracking-[0.08em] uppercase text-[var(--waink-ink-primary)]">
                  LOCKED · SCANNING...
                </span>
              </div>
            ) : isLocking ? (
              <div
                data-testid="locking-indicator"
                className={`absolute ${pillTopClass} left-1/2 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-[var(--r-hud)] border border-[#a78bfa]/60 bg-[var(--waink-header-bg)] px-2.5 py-1`}
              >
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#a78bfa]"
                />
                <span className="font-hud tabular-nums text-[11px] font-bold tracking-[0.08em] uppercase text-[var(--waink-ink-primary)]">
                  LOCKING {clampedPct}%
                </span>
              </div>
            ) : !paused && !hasResult ? (
              <div
                className={`absolute ${pillTopClass} left-1/2 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-[var(--r-hud)] bg-[var(--waink-hud-scrim)] px-2 py-0.5`}
              >
                <span className="font-hud hud-text-legible text-[10px] font-bold tracking-[0.07em] uppercase text-[var(--waink-ink-label)]">
                  {targetLabel}
                </span>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
