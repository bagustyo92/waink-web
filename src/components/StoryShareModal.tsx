import { useEffect, useRef, useState } from "react";
import {
  renderStoryCardToBlob,
  shareOrDownloadStoryPng,
  type StoryCardTheme,
} from "../share/storyCardRenderer";
import type { CarProfile } from "../types";

export interface StoryShareModalProps {
  profile: CarProfile;
  capturedPhotoUrl?: string | null;
  onClose: () => void;
}

export function StoryShareModal({
  profile,
  capturedPhotoUrl = null,
  onClose,
}: StoryShareModalProps) {
  const [customPhotoUrl, setCustomPhotoUrl] = useState<string | null>(null);
  const activePhotoUrl = customPhotoUrl ?? capturedPhotoUrl;
  const [theme, setTheme] = useState<StoryCardTheme>(() =>
    capturedPhotoUrl ? "photo" : "poster",
  );
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [storyBlob, setStoryBlob] = useState<Blob | null>(null);
  const [isRendering, setIsRendering] = useState(true);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isSharing, setIsSharing] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Clean up any user-selected gallery object URL strictly in RAM on unmount
  useEffect(() => {
    return () => {
      if (customPhotoUrl) {
        URL.revokeObjectURL(customPhotoUrl);
      }
    };
  }, [customPhotoUrl]);

  useEffect(() => {
    let cancelled = false;
    let generatedUrl: string | null = null;
    setIsRendering(true);
    setStatusMessage(null);

    renderStoryCardToBlob({
      profile,
      theme: theme === "photo" && activePhotoUrl ? "photo" : "poster",
      photoUrl: activePhotoUrl,
    })
      .then((blob) => {
        if (cancelled) {
          return;
        }
        generatedUrl = URL.createObjectURL(blob);
        setStoryBlob(blob);
        setPreviewUrl(generatedUrl);
        setIsRendering(false);
      })
      .catch(() => {
        if (!cancelled) {
          setStoryBlob(null);
          setPreviewUrl(null);
          setIsRendering(false);
          setStatusMessage("Gagal menyiapkan gambar Story. Coba mode Dark Poster.");
        }
      });

    return () => {
      cancelled = true;
      if (generatedUrl) {
        URL.revokeObjectURL(generatedUrl);
      }
    };
  }, [profile, theme, activePhotoUrl]);

  const handleGalleryPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) {
      return;
    }
    if (customPhotoUrl) {
      URL.revokeObjectURL(customPhotoUrl);
    }
    const nextUrl = URL.createObjectURL(file);
    setCustomPhotoUrl(nextUrl);
    setTheme("photo");
  };

  const handleShareClick = async () => {
    if (!storyBlob || isSharing) {
      return;
    }
    setIsSharing(true);
    setStatusMessage(null);
    try {
      const outcome = await shareOrDownloadStoryPng(
        storyBlob,
        profile.slug,
        `${profile.identity.make} ${profile.identity.model}`,
      );
      if (outcome === "shared") {
        setStatusMessage("Siap dibagikan ke Instagram Story!");
      } else if (outcome === "downloaded") {
        setStatusMessage("Gambar PNG 9:16 tersimpan — siap upload ke IG Story.");
      }
    } catch {
      setStatusMessage("Gagal membuka Share Sheet. Coba ulangi.");
    } finally {
      setIsSharing(false);
    }
  };

  const hasPhoto = Boolean(activePhotoUrl);

  return (
    <div
      data-testid="story-share-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Bagikan kartu WAiNK ke IG Story"
      className="fixed inset-0 z-40 flex flex-col bg-[var(--waink-screen-bg)] text-[var(--waink-ink-primary)]"
    >
      <header className="border-b border-[var(--waink-border-subtle)] bg-[var(--waink-screen-bg)]">
        <div className="mx-auto flex w-full max-w-[480px] items-center justify-between gap-2 px-3 py-2 pt-[max(12px,env(safe-area-inset-top))]">
          <button
            type="button"
            onClick={onClose}
            className="font-hud inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[var(--r-btn)] border border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-3 text-[13px] font-extrabold tracking-[0.06em] uppercase text-[var(--waink-ink-primary)] hover:bg-[var(--waink-panel-bg)]"
          >
            ← KEMBALI
          </button>

          <h1 className="font-hud m-0 text-[16px] font-extrabold tracking-[0.06em] uppercase text-[var(--waink-ink-primary)]">
            IG STORY CARD (9:16)
          </h1>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="font-hud inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[var(--r-btn)] border border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-3 text-[12px] font-bold tracking-[0.05em] uppercase text-[var(--waink-ink-label)] hover:bg-[var(--waink-panel-bg)]"
          >
            + FOTO
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            aria-label="Pilih foto galeri untuk latar Story"
            onChange={handleGalleryPick}
            className="sr-only"
          />
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[480px] flex-1 flex-col items-center justify-between gap-3 overflow-y-auto px-4 py-3 pb-[max(20px,env(safe-area-inset-bottom))]">
        {/* Mode Switcher */}
        <div className="grid w-full grid-cols-2 gap-1.5 rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)] bg-[var(--waink-panel-bg)] p-1">
          <button
            type="button"
            disabled={!hasPhoto}
            onClick={() => setTheme("photo")}
            className={`font-hud min-h-[40px] cursor-pointer rounded-[var(--r-hud)] text-[12.5px] font-bold tracking-[0.06em] uppercase transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
              theme === "photo" && hasPhoto
                ? "bg-[var(--waink-ink-primary)] text-[var(--waink-screen-bg)]"
                : "text-[var(--waink-ink-label)] hover:bg-[var(--waink-header-bg)]"
            }`}
          >
            FOTO + HUD
          </button>
          <button
            type="button"
            onClick={() => setTheme("poster")}
            className={`font-hud min-h-[40px] cursor-pointer rounded-[var(--r-hud)] text-[12.5px] font-bold tracking-[0.06em] uppercase transition-colors ${
              theme === "poster" || !hasPhoto
                ? "bg-[var(--waink-ink-primary)] text-[var(--waink-screen-bg)]"
                : "text-[var(--waink-ink-label)] hover:bg-[var(--waink-header-bg)]"
            }`}
          >
            DARK POSTER
          </button>
        </div>

        {/* 9:16 Live Preview */}
        <div className="flex w-full flex-1 items-center justify-center py-1">
          <div className="relative aspect-[9/16] max-h-[56dvh] w-auto overflow-hidden rounded-[var(--r-btn)] border border-[var(--waink-border-subtle)] bg-[var(--waink-panel-bg)]">
            {isRendering || !previewUrl ? (
              <div className="flex h-full w-full min-w-[210px] items-center justify-center px-4 text-center">
                <span className="font-hud text-[13px] font-bold tracking-[0.06em] uppercase text-[var(--waink-ink-muted)]">
                  MENYIAPKAN CARD 1080×1920...
                </span>
              </div>
            ) : (
              <img
                src={previewUrl}
                alt={`Preview IG Story ${profile.identity.make} ${profile.identity.model}`}
                className="block h-full w-full object-contain"
              />
            )}
          </div>
        </div>

        {/* Action & Status */}
        <div className="flex w-full flex-col gap-2">
          {statusMessage && (
            <p
              role="status"
              aria-live="polite"
              className="m-0 text-center text-[12px] text-[var(--waink-ink-label)]"
            >
              {statusMessage}
            </p>
          )}

          <button
            type="button"
            disabled={isRendering || !storyBlob || isSharing}
            onClick={() => {
              void handleShareClick();
            }}
            className="font-hud inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center rounded-[var(--r-btn)] bg-[var(--waink-ink-primary)] px-4 text-[14px] font-extrabold tracking-[0.06em] uppercase text-[var(--waink-screen-bg)] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSharing ? "MEMBUKA SHARE..." : "SHARE TO IG STORY / SIMPAN PNG ↗"}
          </button>

          <p className="m-0 text-center text-[11px] text-[var(--waink-ink-muted)]">
            Foto hanya diproses di memori perangkat (tidak disimpan ke server).
          </p>
        </div>
      </div>
    </div>
  );
}
