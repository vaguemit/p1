import type { FileReply, FileRequest } from "./files.worker";

let worker: Worker | null | undefined;
let count = 0;
const waiting = new Map<number, (r: FileReply | null) => void>();

function start(): Worker | null {
  try {
    const w = new Worker(new URL("./files.worker.ts", import.meta.url));
    w.onmessage = ({ data }: MessageEvent<FileReply>) => {
      waiting.get(data.id)?.(data.error ? null : data);
      waiting.delete(data.id);
    };
    w.onerror = () => {
      worker = null; // from now on the page loads its own files
      w.terminate();
      waiting.forEach((done) => done(null));
      waiting.clear();
    };
    return w;
  } catch {
    return null;
  }
}

/** A file read and decoded in the background, or null when that did not work and the page should load it itself. */
export function readAway(path: string): Promise<FileReply | null> {
  if (worker === undefined) worker = start();
  const w = worker;
  if (!w) return Promise.resolve(null);
  return new Promise((done) => {
    waiting.set(++count, done);
    w.postMessage({ id: count, url: new URL(path, location.href).href } satisfies FileRequest);
  });
}
