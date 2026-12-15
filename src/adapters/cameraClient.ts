import type { CameraClient, CameraStreamHandle } from "../types";

export function createBrowserCameraClient(): CameraClient {
  return {
    async start(videoElement: HTMLVideoElement): Promise<CameraStreamHandle> {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Camera API is not supported in this browser");
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
        },
        audio: false,
      });

      videoElement.srcObject = stream;
      try {
        await videoElement.play();
      } catch {
        // Mobile browsers may defer autoplay until next gesture; stream remains attached
      }

      return {
        stop() {
          for (const track of stream.getTracks()) {
            track.stop();
          }
          if (videoElement.srcObject === stream) {
            videoElement.srcObject = null;
          }
        },
      };
    },
  };
}
