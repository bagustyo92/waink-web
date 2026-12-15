import type { GoogleAuthClient, GoogleAuthHandlers } from "../types";

interface GisCredentialResponse {
  credential?: string;
}

interface GisPromptNotification {
  isNotDisplayed?(): boolean;
  isSkippedMoment?(): boolean;
  isDismissedMoment?(): boolean;
}

interface GisAccountsId {
  initialize(config: {
    client_id: string;
    callback: (response: GisCredentialResponse) => void;
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
    use_fedcm_for_prompt?: boolean;
  }): void;
  prompt(listener?: (notification: GisPromptNotification) => void): void;
  renderButton(
    parent: HTMLElement,
    options: {
      theme?: "outline" | "filled_blue" | "filled_black";
      size?: "large" | "medium" | "small";
      text?: "signin_with" | "signup_with" | "continue_with" | "signin";
      shape?: "rectangular" | "pill" | "circle" | "square";
      width?: number;
      locale?: string;
    },
  ): void;
  disableAutoSelect(): void;
  cancel(): void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GisAccountsId;
      };
    };
  }
}

const GIS_POLL_INTERVAL_MS = 100;
const GIS_POLL_MAX_ATTEMPTS = 50; // 5 seconds max wait for async GSI script

export function createGoogleAuthClient(clientId: string): GoogleAuthClient {
  let handlers: GoogleAuthHandlers | null = null;
  let initialized = false;
  let pendingPrompt = false;
  let pollTimerId: number | null = null;

  function getGis(): GisAccountsId | null {
    return window.google?.accounts?.id ?? null;
  }

  function ensureInitialized(): GisAccountsId | null {
    const gis = getGis();
    if (!gis || !handlers || !clientId) {
      return null;
    }

    if (!initialized) {
      gis.initialize({
        client_id: clientId,
        callback: (response) => {
          if (response.credential) {
            handlers?.onCredential(response.credential);
          }
        },
        auto_select: true,
        cancel_on_tap_outside: false,
        use_fedcm_for_prompt: true,
      });
      initialized = true;
    }

    return gis;
  }

  function clearPollTimer(): void {
    if (pollTimerId !== null) {
      window.clearInterval(pollTimerId);
      pollTimerId = null;
    }
  }

  function triggerPrompt(notifyIfUnavailable: boolean): void {
    const gis = ensureInitialized();
    if (!gis) {
      if (notifyIfUnavailable) {
        pendingPrompt = true;
      }
      return;
    }

    gis.prompt((notification) => {
      const blocked =
        notification.isNotDisplayed?.() === true ||
        notification.isSkippedMoment?.() === true ||
        notification.isDismissedMoment?.() === true;

      if (notifyIfUnavailable && blocked) {
        handlers?.onPromptUnavailable("suppressed");
      }
    });
  }

  return {
    initialize(nextHandlers: GoogleAuthHandlers): void {
      handlers = nextHandlers;
      clearPollTimer();

      if (!clientId || ensureInitialized()) {
        return;
      }

      let attempts = 0;
      pollTimerId = window.setInterval(() => {
        attempts += 1;
        if (ensureInitialized()) {
          clearPollTimer();
          if (pendingPrompt) {
            pendingPrompt = false;
            triggerPrompt(true);
          }
        } else if (attempts >= GIS_POLL_MAX_ATTEMPTS) {
          clearPollTimer();
          if (pendingPrompt) {
            pendingPrompt = false;
            handlers?.onPromptUnavailable("unconfigured");
          }
        }
      }, GIS_POLL_INTERVAL_MS);
    },

    promptSignIn(): void {
      if (!clientId) {
        handlers?.onPromptUnavailable("unconfigured");
        return;
      }
      triggerPrompt(true);
    },

    renderFallbackButton(container: HTMLElement): boolean {
      const gis = ensureInitialized();
      if (!gis) {
        return false;
      }
      container.innerHTML = "";
      gis.renderButton(container, {
        theme: "outline",
        size: "large",
        text: "continue_with",
        shape: "rectangular",
        width: 300,
        locale: "id",
      });
      return true;
    },

    requestSilentRefresh(): void {
      triggerPrompt(false);
    },

    signOut(): void {
      const gis = getGis();
      gis?.disableAutoSelect();
      gis?.cancel();
    },

    dispose(): void {
      clearPollTimer();
      handlers = null;
    },
  };
}
