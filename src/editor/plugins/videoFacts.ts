/* What a video file says of itself, read in the window from the file: how long it is, how large its picture, and the
   first picture. A video is taken for one only if the window can play it. */

export interface VideoFacts {
  seconds: number;
  width: number;
  height: number;
}

/** Long enough for a large file on a slow disk. */
const PATIENCE = 30_000;

/** Calls `found` with the length once it is known. A file made while it was recorded does not say how long it is until
    the player has once been sent to its end. The player is back at the start after that. */
export function whenLength(video: HTMLVideoElement, found: (seconds: number) => void): void {
  const look = () => {
    if (!Number.isFinite(video.duration)) return;
    video.removeEventListener('durationchange', look);
    video.currentTime = 0;
    found(video.duration);
  };
  const first = () => {
    if (Number.isFinite(video.duration)) return found(video.duration);
    video.addEventListener('durationchange', look);
    video.currentTime = 1e10;
  };
  if (video.readyState) first();
  else video.addEventListener('loadedmetadata', first, { once: true });
}

/** Loads the file at `url` far enough to read it. Null: the window cannot play it as a video. */
export function probeVideo(url: string): Promise<VideoFacts | null> {
  return new Promise((done) => {
    const video = document.createElement('video');
    video.muted = true;
    video.preload = 'auto';
    let late: ReturnType<typeof setTimeout>;
    const end = (facts: VideoFacts | null) => {
      clearTimeout(late);
      video.removeAttribute('src');
      video.load();
      done(facts);
    };
    late = setTimeout(end, PATIENCE, null);
    video.addEventListener('error', () => end(null), { once: true });
    video.addEventListener(
      'loadedmetadata',
      () => {
        // Sound alone, or a picture in a form this window cannot draw.
        const { videoWidth: width, videoHeight: height } = video;
        if (!width || !height) return end(null);
        whenLength(video, (seconds) => end({ seconds, width, height }));
      },
      { once: true },
    );
    video.src = url;
  });
}

/** The first picture of the file at `url`, drawn; null if it cannot be. */
export function firstPicture(url: string): Promise<{ picture: HTMLCanvasElement; seconds: number } | null> {
  return new Promise((done) => {
    const video = document.createElement('video');
    video.muted = true;
    video.preload = 'auto';
    let late: ReturnType<typeof setTimeout>;
    const end = (out: { picture: HTMLCanvasElement; seconds: number } | null) => {
      clearTimeout(late);
      video.removeAttribute('src');
      video.load();
      done(out);
    };
    late = setTimeout(end, PATIENCE, null);
    video.addEventListener('error', () => end(null), { once: true });
    video.addEventListener(
      'loadeddata',
      () => {
        if (!video.videoWidth) return end(null);
        const picture = document.createElement('canvas');
        picture.width = video.videoWidth;
        picture.height = video.videoHeight;
        // Drawn before the player is sent to the end to find the length.
        picture.getContext('2d')!.drawImage(video, 0, 0);
        whenLength(video, (seconds) => end({ picture, seconds }));
      },
      { once: true },
    );
    video.src = url;
  });
}
