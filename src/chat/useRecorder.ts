import { useCallback, useEffect, useRef, useState } from "react";

/** How the microphone is taken: a file after the stop (`blob`) or 16 kHz PCM frames while
 * the user speaks (`pcm`, FTR.NAB.CHAT-0007 R1). */
export type RecorderMode = "blob" | "pcm";

/** The samples of a dictation frame: 100 ms at 16 kHz (FTR.NAB.CHAT-0007 tech §4). */
const PCM_FRAME = 1600;

// The tap of the microphone: the worklet posts every block of samples to the page, which turns
// them into 100 ms frames of s16le. It stays a string: the kit ships no asset for it.
const PCM_WORKLET = `class PcmTap extends AudioWorkletProcessor {
  process(inputs) { const ch = inputs[0] && inputs[0][0]; if (ch) this.port.postMessage(ch.slice(0)); return true; }
}
registerProcessor("pcm-tap", PcmTap);`;

/** Starts the port used with addEventListener and turns its blocks into 100 ms PCM frames. */
export function startPcmPort(port: MessagePort, onFrame: (frame: ArrayBuffer) => void, onLevel: (level: number) => void): () => void {
  const pending: number[] = [];
  const onBlock = (ev: MessageEvent<Float32Array>) => {
    let peak = 0;
    for (const v of ev.data) {
      pending.push(v);
      peak = Math.max(peak, Math.abs(v));
    }
    onLevel(Math.min(1, peak));
    while (pending.length >= PCM_FRAME) {
      const out = new Int16Array(PCM_FRAME);
      for (let i = 0; i < PCM_FRAME; i += 1) {
        const v = Math.max(-1, Math.min(1, pending[i]));
        out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
      }
      pending.splice(0, PCM_FRAME);
      onFrame(out.buffer);
    }
  };
  port.addEventListener("message", onBlock);
  port.start();
  return () => port.removeEventListener("message", onBlock);
}

/** Recording with MediaRecorder (FTR.NAB.CHAT-0001 R20) or, with `onFrame`, with the PCM of the
 * dictation (FTR.NAB.CHAT-0007 R1): started and stopped by the user, stopped by itself at
 * `maxSeconds`; the level of the voice is sampled for the bar of the recording. */
export function useRecorder(maxSeconds = 300, onLimit?: () => void, onFrame?: (frame: ArrayBuffer) => void, onStart?: () => Promise<boolean>) {
  const supported = typeof window !== "undefined" && "MediaRecorder" in window && !!navigator.mediaDevices?.getUserMedia;
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState(false);
  const [mode, setMode] = useState<RecorderMode>("blob");
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const audio = useRef<AudioContext | null>(null);
  const pcmStop = useRef<(() => Promise<void>) | null>(null);
  const stopped = useRef<((b: Blob | null) => void) | null>(null);
  const discard = useRef(false);
  const limit = useRef(onLimit);
  const frame = useRef(onFrame);
  const startLive = useRef(onStart);
  useEffect(() => {
    limit.current = onLimit;
    frame.current = onFrame;
    startLive.current = onStart;
  });

  const cleanup = useCallback(() => {
    window.clearInterval(timer.current);
    rec.current?.stream.getTracks().forEach((tr) => tr.stop());
    rec.current = null;
    stream.current?.getTracks().forEach((tr) => tr.stop());
    stream.current = null;
    void pcmStop.current?.().catch(() => undefined);
    pcmStop.current = null;
    void audio.current?.close().catch(() => undefined);
    audio.current = null;
    setRecording(false);
    setLevel(0);
  }, []);

  const tick = useCallback((began: number, analyser: AnalyserNode | null, samples: Uint8Array<ArrayBuffer> | null) => {
    let limited = false;
    timer.current = window.setInterval(() => {
      const s = Math.floor((Date.now() - began) / 1000);
      setSeconds(s);
      if (analyser && samples) {
        analyser.getByteTimeDomainData(samples);
        let peak = 0;
        for (const v of samples) peak = Math.max(peak, Math.abs(v - 128));
        setLevel(Math.min(1, peak / 64));
      }
      if (s >= maxSeconds && !limited) {
        limited = true;
        limit.current?.();
      }
    }, 100);
  }, [maxSeconds]);

  /** Takes the microphone for the PCM of a dictation: false when the browser cannot give 16 kHz. */
  const capture = useCallback(async (media: MediaStream): Promise<boolean> => {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx || typeof AudioWorkletNode === "undefined") return false;
    let ctx: AudioContext;
    try {
      ctx = new Ctx({ sampleRate: 16000 });
    } catch {
      return false;
    }
    if (ctx.sampleRate !== 16000 || !ctx.audioWorklet) {
      await ctx.close().catch(() => undefined);
      return false;
    }
    try {
      const url = URL.createObjectURL(new Blob([PCM_WORKLET], { type: "application/javascript" }));
      try {
        await ctx.audioWorklet.addModule(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      const node = new AudioWorkletNode(ctx, "pcm-tap");
      const silence = ctx.createGain();
      silence.gain.value = 0;
      const stopPort = startPcmPort(node.port, (out) => frame.current?.(out), setLevel);
      ctx.createMediaStreamSource(media).connect(node);
      node.connect(silence).connect(ctx.destination);
      audio.current = ctx;
      stream.current = media;
      pcmStop.current = async () => {
        stopPort();
        try {
          node.disconnect();
          silence.disconnect();
        } catch {
          // the context may be closed already
        }
        await ctx.close().catch(() => undefined);
      };
      setMode("pcm");
      return true;
    } catch {
      await ctx.close().catch(() => undefined);
      return false;
    }
  }, []);

  const start = useCallback(async () => {
    if (!supported || rec.current || stream.current) return;
    setError(false);
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
        video: false,
      });
      setSeconds(0);
      discard.current = false;
      const began = Date.now();
      // FTR.NAB.CHAT-0007 R4: the product opens the stream before the sound; a refusal is the old path
      let opened = false;
      if (frame.current) {
        opened = await (startLive.current ? startLive.current().catch(() => false) : Promise.resolve(true));
      }
      if (opened && (await capture(media))) {
        setRecording(true);
        tick(began, null, null);
        return;
      }
      const r = new MediaRecorder(media);
      chunks.current = [];
      r.ondataavailable = (e) => e.data.size > 0 && chunks.current.push(e.data);
      r.onstop = () => {
        const blob = !discard.current && chunks.current.length ? new Blob(chunks.current, { type: r.mimeType || "audio/webm" }) : null;
        cleanup();
        stopped.current?.(blob);
        stopped.current = null;
      };
      let analyser: AnalyserNode | null = null;
      try {
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (Ctx) {
          audio.current = new Ctx();
          analyser = audio.current.createAnalyser();
          analyser.fftSize = 256;
          audio.current.createMediaStreamSource(media).connect(analyser);
        }
      } catch {
        analyser = null; // the bar stays flat without Web Audio
      }
      setMode("blob");
      rec.current = r;
      r.start();
      setRecording(true);
      tick(began, analyser, analyser ? new Uint8Array(analyser.fftSize) : null);
    } catch {
      setError(true);
      cleanup();
    }
  }, [supported, cleanup, capture, tick]);

  const stop = useCallback(() => {
    if (pcmStop.current || (stream.current && !rec.current)) {
      // the PCM of a dictation: the frames have gone already, the text arrives from the product
      cleanup();
      return Promise.resolve<Blob | null>(null);
    }
    return new Promise<Blob | null>((resolve) => {
      const r = rec.current;
      if (!r || r.state === "inactive") return resolve(null);
      stopped.current = resolve;
      r.stop();
    });
  }, [cleanup]);

  /** Ends the recording and drops it. */
  const cancel = useCallback(() => {
    discard.current = true;
    void stop();
  }, [stop]);

  useEffect(() => () => cleanup(), [cleanup]);

  return { supported, recording, seconds, level, error, mode, start, stop, cancel };
}

/** m:ss of a number of seconds. */
export function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
