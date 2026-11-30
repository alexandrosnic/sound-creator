/** Captures raw mono microphone samples, timed against the AudioContext clock. */
export class MicCapture {
  private node: AudioWorkletNode | null = null;
  private opening: Promise<void> | null = null;
  private chunks: Float32Array[] = [];
  private startTime = 0;
  /** Seconds the browser reports between sound reaching the mic and samples arriving. */
  inputLatency = 0;

  get isOpen(): boolean {
    return this.node !== null;
  }

  /** Safe to call repeatedly; concurrent calls share one microphone stream. */
  open(ctx: AudioContext): Promise<void> {
    this.opening ??= this.connect(ctx).catch((error) => {
      this.opening = null;
      throw error;
    });
    return this.opening;
  }

  private async connect(ctx: AudioContext): Promise<void> {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    this.inputLatency = (stream.getAudioTracks()[0].getSettings() as { latency?: number }).latency ?? 0;
    await ctx.audioWorklet.addModule(`${import.meta.env.BASE_URL}capture-worklet.js`);
    const node = new AudioWorkletNode(ctx, 'capture');
    node.port.onmessage = (e: MessageEvent<{ time: number; samples: Float32Array }>) => {
      if (this.chunks.length === 0) this.startTime = e.data.time;
      this.chunks.push(e.data.samples);
    };
    // A silent path to the output keeps the browser pulling audio through the capture node.
    const silent = ctx.createGain();
    silent.gain.value = 0;
    ctx.createMediaStreamSource(stream).connect(node).connect(silent).connect(ctx.destination);
    this.node = node;
  }

  start(): void {
    this.chunks = [];
    this.node!.port.postMessage('start');
  }

  /** `startTime` is the AudioContext time of the first sample. */
  stop(): { samples: Float32Array; startTime: number } {
    this.node!.port.postMessage('stop');
    const samples = new Float32Array(this.chunks.reduce((n, c) => n + c.length, 0));
    let at = 0;
    for (const c of this.chunks) {
      samples.set(c, at);
      at += c.length;
    }
    this.chunks = [];
    return { samples, startTime: this.startTime };
  }
}
