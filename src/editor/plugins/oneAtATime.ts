/* One thing plays at a time: a recording or a video that starts stops the one that was playing. */

let playing: HTMLMediaElement | null = null;

/** Told as `media` starts. */
export function nowPlaying(media: HTMLMediaElement): void {
  if (playing && playing !== media) playing.pause();
  playing = media;
}

export function donePlaying(media: HTMLMediaElement): void {
  if (playing === media) playing = null;
}
