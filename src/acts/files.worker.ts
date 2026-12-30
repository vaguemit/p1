/** Reads the scenes' files and decodes their pictures away from the page, which stays free to draw. */
export type FileRequest = { id: number; priority: RequestPriority; url: string };
export type FileReply = { id: number; bytes?: ArrayBuffer; pictures?: Record<number, ImageBitmap>; error?: string };

const AS_STORED: ImageBitmapOptions = { premultiplyAlpha: "none", colorSpaceConversion: "none" };
type Glb = { images?: { bufferView?: number; mimeType?: string }[]; bufferViews?: { byteOffset?: number; byteLength: number }[] };

/** The pictures packed inside a .glb, by image number. One that fails is left for the loader to try. */
async function unpack(bytes: ArrayBuffer): Promise<Record<number, ImageBitmap>> {
  const out: Record<number, ImageBitmap> = {}, head = new DataView(bytes);
  if (head.getUint32(0, true) !== 0x46546c67) return out;
  const size = head.getUint32(12, true), json = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, size))) as Glb;
  await Promise.all((json.images ?? []).map(async (image, i) => {
    const view = image.bufferView === undefined ? undefined : json.bufferViews?.[image.bufferView];
    if (!view) return;
    const packed = new Uint8Array(bytes, 28 + size + (view.byteOffset ?? 0), view.byteLength);
    try {
      out[i] = await createImageBitmap(new Blob([packed], { type: image.mimeType }), AS_STORED);
    } catch {
      // left out
    }
  }));
  return out;
}

self.onmessage = async ({ data: { id, url, priority } }: MessageEvent<FileRequest>) => {
  const answer = (reply: FileReply, give: Transferable[] = []) => (self as unknown as Worker).postMessage(reply, give);
  try {
    const file = await fetch(url, { priority });
    if (!file.ok) throw new Error(`${url}: ${file.status}`);
    if (url.endsWith(".hdrz")) {
      // Planar low/high bytes of lossless half-float channel differences.
      const stream = file.body!.pipeThrough(new DecompressionStream("gzip"));
      const packed = new Uint8Array(await new Response(stream).arrayBuffer());
      const n = packed.length / 8;
      if (n !== 768*1024 && n !== 768*1024+512*256) throw Error("Invalid light map");
      const rgba = new Uint16Array(n*4);
      for (let c=0;c<4;c++) {
        let value=0;
        for (let i=0,j=c*n;i<n;i++,j++) {
          value += packed[j]! | (packed[j+4*n]! << 8);
          rgba[4*i+c] = value;
        }
      }
      answer({id,bytes:rgba.buffer},[rgba.buffer]);
    } else if (url.endsWith(".glb")) {
      const bytes = await file.arrayBuffer(), pictures = await unpack(bytes);
      answer({ id, bytes, pictures }, [bytes, ...Object.values(pictures)]);
    } else {
      const picture = await createImageBitmap(await file.blob(), AS_STORED);
      answer({ id, pictures: { 0: picture } }, [picture]);
    }
  } catch (e) {
    answer({ id, error: String(e) });
  }
};
