/* The two signs without width that some Hindi keyboards put into a word: the joiner (U+200D) and the non-joiner
   (U+200C). They change how a word is drawn and not which word it is: क्‍षेत्र and क्षेत्र are one. A search compares
   words without them; the notes keep them as they were written. Only those that follow a letter or a figure count
   here: the joiners that hold an emoji together stay. */

const IN_WORD = /(?<=[\p{L}\p{M}\p{N}])[\u200c\u200d]+/gu;

/** The text as a search compares it, in NFC and without joiners in its words. */
export const withoutJoiners = (text: string): string => {
  const whole = text.normalize('NFC');
  return /[\u200c\u200d]/.test(whole) ? whole.replace(IN_WORD, '').normalize('NFC') : whole;
};
