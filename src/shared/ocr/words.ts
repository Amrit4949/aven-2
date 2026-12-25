/* What the window and the main process tell each other about the words in pictures. */

/** The words of one picture. `failed`: they could not be read just now. */
export interface PictureWords {
  words: string;
  failed?: boolean;
}
export interface PictureCounts {
  read: number;
  waiting: number;
}
