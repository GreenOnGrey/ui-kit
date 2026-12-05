import { describe, expect, it, vi } from "vitest";
import { startPcmPort } from "./useRecorder";

class FakePort {
  started = false;
  private listener?: (event: MessageEvent<Float32Array>) => void;

  addEventListener(_type: string, listener: (event: MessageEvent<Float32Array>) => void) {
    this.listener = listener;
  }

  removeEventListener(_type: string, listener: (event: MessageEvent<Float32Array>) => void) {
    if (this.listener === listener) this.listener = undefined;
  }

  start() {
    this.started = true;
  }

  send(data: Float32Array) {
    if (this.started) this.listener?.({ data } as MessageEvent<Float32Array>);
  }
}

describe("PCM dictation", () => {
  it("FTR.NAB.CHAT-0007 STR-18 starts the message port, frames samples and removes its listener", () => {
    const port = new FakePort();
    const onFrame = vi.fn<(frame: ArrayBuffer) => void>();
    const onLevel = vi.fn<(level: number) => void>();

    port.send(new Float32Array(1600).fill(0.5));
    expect(onFrame).not.toHaveBeenCalled();

    const stop = startPcmPort(port as unknown as MessagePort, onFrame, onLevel);
    expect(port.started).toBe(true);
    port.send(new Float32Array(800).fill(0.25));
    expect(onFrame).not.toHaveBeenCalled();
    port.send(new Float32Array(800).fill(0.5));

    expect(onFrame).toHaveBeenCalledTimes(1);
    const frame = onFrame.mock.calls[0][0];
    expect(frame.byteLength).toBe(3200);
    expect(new Int16Array(frame)[0]).toBe(8191);
    expect(new Int16Array(frame)[800]).toBe(16383);
    expect(onLevel).toHaveBeenLastCalledWith(0.5);

    stop();
    port.send(new Float32Array(1600).fill(1));
    expect(onFrame).toHaveBeenCalledTimes(1);
  });
});
