/* The types of `incoming.mjs`, for the quick tests. */
export function png(width: number, height: number, shade?: number): Buffer;
export function md5(bytes: Uint8Array): string;
export const PDF: Buffer;
export function resource(bytes: Buffer, mime: string, name: string, data?: string): string;
export function noteXml(note: {
  title: string;
  content: string;
  created?: string;
  updated?: string;
  tags?: string[];
  resources?: string[];
  url?: string;
}): string;
export function enex(notes: string[], encoding?: string): string;
