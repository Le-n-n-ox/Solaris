/** Screen recorder for the 90 s demo, ported from the prototype. */
export interface RecordContext {
  countdown: (text: string) => void;
  setChromeHidden: (hidden: boolean) => void;
  runTour: () => Promise<void>;
}

export async function recordTour(ctx: RecordContext): Promise<void> {
  await document.documentElement.requestFullscreen().catch(() => undefined);
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: 30 },
    audio: true,
  });
  const mimeType =
    ["video/webm;codecs=vp9,opus", "video/webm"].find((m) => window.MediaRecorder.isTypeSupported(m)) ?? "";
  const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 8_000_000 });
  const chunks: BlobPart[] = [];
  rec.ondataavailable = (e: BlobEvent): void => {
    chunks.push(e.data);
  };
  const stopped = new Promise<void>((resolve) => {
    rec.onstop = (): void => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob(chunks, { type: "video/webm" }));
      a.download = "solaris_grid_ai_demo.webm";
      a.click();
      stream.getTracks().forEach((t) => t.stop());
      resolve();
    };
  });
  const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
  try {
    ctx.setChromeHidden(true);
    for (const n of [3, 2, 1]) {
      ctx.countdown(`Recording in ${n}`);
      await wait(1000);
    }
    rec.start();
    await ctx.runTour();
    rec.stop();
    await stopped;
  } finally {
    ctx.setChromeHidden(false);
  }
}
