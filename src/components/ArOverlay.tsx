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
  viewport: VideoViewportMetrics;
  onSelectCar: (carId: string) => void;
}

export function ArOverlay({
  cars,
  phase,
  paused,
  viewport,
  onSelectCar,
}: ArOverlayProps) {
  if (cars.length === 0) {
    return (
      <div
        aria-hidden="true"
        data-testid="ar-standby-reticle"
        className="pointer-events-none absolute inset-0 z-[5] flex items-center justify-center"
      >
        <div className="relative h-44 w-64">
          <span className="absolute top-0 left-0 h-6 w-6 border-t-[2.5px] border-l-[2.5px] border-[var(--waink-reticle)]" />
          <span className="absolute top-0 right-0 h-6 w-6 border-t-[2.5px] border-r-[2.5px] border-[var(--waink-reticle)]" />
          <span className="absolute bottom-0 left-0 h-6 w-6 border-b-[2.5px] border-l-[2.5px] border-[var(--waink-reticle)]" />
          <span className="absolute right-0 bottom-0 h-6 w-6 border-r-[2.5px] border-b-[2.5px] border-[var(--waink-reticle)]" />
          <span className="absolute top-1/2 left-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--waink-reticle)]" />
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
          return (
            <button
              key={car.id}
              type="button"
              data-testid="ar-secondary-car"
              data-car-id={car.id}
              aria-label={`Tap to scan car ${idx}`}
              onClick={() => onSelectCar(car.id)}
              style={positionStyle}
              className="pointer-events-auto absolute min-h-[44px] min-w-[44px] cursor-pointer overflow-hidden rounded-[var(--r-hud)] border border-dashed border-[var(--waink-reticle-secondary)] bg-transparent text-left transition-colors hover:border-[var(--waink-reticle)] focus-visible:outline-2 focus-visible:outline-[var(--waink-ink-primary)]"
            >
              {/* Compact clamped inner tag — prevents overlapping/edge-clipping in multi-car traffic */}
              <span className="font-hud hud-text-legible absolute top-1 left-1 inline-flex items-center gap-1 whitespace-nowrap rounded-[var(--r-hud)] bg-[var(--waink-hud-scrim)] px-1.5 py-0.5 text-[9.5px] font-bold tracking-[0.06em] uppercase text-[var(--waink-ink-label)]">
                + TAP
              </span>
            </button>
          );
        }

        const isScanningPhase = phase === "SCANNING";
        const showProgress =
          !paused &&
          phase === "TRACKING" &&
          car.stabilityProgress > 0 &&
          car.stabilityProgress < 1;

        // Place scanning pill inside top of reticle if target is close to top edge
        const pillTopClass = rect.topPct < 14 ? "top-1.5" : "-top-7";

        return (
          <div
            key={car.id}
            data-testid="ar-active-reticle"
            data-car-id={car.id}
            data-phase={phase}
            style={positionStyle}
            className="pointer-events-none absolute"
          >
            {/* Authentic GTA 6 WAiNK sharp white L-corner brackets with gentle breathe while scanning */}
            <div
              className={`absolute inset-0 ${
                isScanningPhase ? "waink-bracket-breathe" : ""
              }`}
            >
              <span className="absolute top-0 left-0 h-5 w-5 border-t-[2.5px] border-l-[2.5px] border-[var(--waink-reticle)]" />
              <span className="absolute top-0 right-0 h-5 w-5 border-t-[2.5px] border-r-[2.5px] border-[var(--waink-reticle)]" />
              <span className="absolute bottom-0 left-0 h-5 w-5 border-b-[2.5px] border-l-[2.5px] border-[var(--waink-reticle)]" />
              <span className="absolute right-0 bottom-0 h-5 w-5 border-r-[2.5px] border-b-[2.5px] border-[var(--waink-reticle)]" />
              <span className="absolute top-1/2 left-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--waink-reticle)]" />
            </div>

            {/* Clean 60fps CSS-only vertical scanline sweep during SCANNING */}
            {isScanningPhase && (
              <div
                data-testid="ar-scanline-animation"
                aria-hidden="true"
                className="pointer-events-none absolute inset-1 overflow-hidden"
              >
                <div className="waink-scanline-sweep h-full w-full">
                  <div className="h-[1.5px] w-full bg-white/90" />
                  <div className="h-7 w-full bg-gradient-to-b from-white/20 to-transparent" />
                </div>
              </div>
            )}

            {/* Clean inline SCANNING... state on the active reticle */}
            {isScanningPhase && (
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
                  SCANNING...
                </span>
              </div>
            )}

            {/* Subtle 0.9s lock progress line */}
            {showProgress && (
              <div
                aria-hidden="true"
                className="absolute right-2 bottom-1.5 left-2 h-[2px] overflow-hidden bg-[var(--waink-reticle-secondary)]"
              >
                <div
                  className="h-full bg-[var(--waink-ink-primary)] transition-[width] duration-75"
                  style={{
                    width: `${Math.round(car.stabilityProgress * 100)}%`,
                  }}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
