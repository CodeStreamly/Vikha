// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The person's own places for files, as the browser gives them: its window «where to save» in one that has it, else a
 * usual download by the page's own hidden link, which goes where the browser keeps those.
 *
 * @remarks
 * The window makes the file, empty, as soon as it is chosen. What is written goes beside it and takes its place once it
 * is whole ([File System API](https://developer.mozilla.org/en-US/docs/Web/API/FileSystemFileHandle/createWritable)), so a
 * file cut short leaves the empty one, and that is taken away.
 */
import type { FilePlace, FilePlaces } from '../application/backup.ts';

/** A file the person chose in the browser's window. */
interface ChosenFile {
  readonly name: string;
  getFile(): Promise<{ readonly size: number }>;
  createWritable(): Promise<WritableStream<Uint8Array>>;
  remove?(): Promise<void>;
}

/** The page's link that downloads what it leads to (`index.html`, `#download`). */
interface DownloadLink {
  href: string;
  download: string;
  click(): void;
}

/** What of the browser's window files are saved through. */
interface FilesWindow {
  readonly showSaveFilePicker?: (options: { suggestedName: string }) => Promise<ChosenFile>;
  readonly document: { readonly links: { namedItem(id: string): DownloadLink | null } };
  readonly URL: { createObjectURL(file: Blob): string; revokeObjectURL(url: string): void };
  setTimeout(call: () => void, ms: number): unknown;
}

/** How long a download is given to be taken from the page's memory, in milliseconds. */
const TAKEN = 60_000;

/** Whether the person closed the browser's window without choosing. */
const isClosed = (error: unknown): boolean => error instanceof Error && error.name === 'AbortError';

/** The chosen file as a place. */
function placeOf(chosen: ChosenFile): FilePlace {
  return {
    file: chosen.name,
    save: async (content) => {
      await content.pipeTo(await chosen.createWritable());
    },
    leave: async () => {
      const { size } = await chosen.getFile();
      if (size === 0) await chosen.remove?.();
    },
  };
}

/** The browser's own folder for downloads as a place: the file is gathered whole, then downloaded under this name. */
function downloads(window: FilesWindow, file: string): FilePlace {
  const link = window.document.links.namedItem('download');
  if (link === null) throw new Error('This page has no link to download a file by');
  return {
    file,
    save: async (content) => {
      const url = window.URL.createObjectURL(await new Response(content).blob());
      Object.assign(link, { href: url, download: file });
      link.click();
      window.setTimeout(() => {
        window.URL.revokeObjectURL(url);
      }, TAKEN);
    },
    leave: () => Promise.resolve(),
  };
}

/** The places this window gives. */
export function browserFiles(window: FilesWindow): FilePlaces {
  return {
    choose: async (suggestedName) => {
      if (window.showSaveFilePicker === undefined) return downloads(window, suggestedName);
      try {
        return placeOf(await window.showSaveFilePicker({ suggestedName }));
      } catch (error: unknown) {
        if (isClosed(error)) return null;
        throw error;
      }
    },
  };
}
