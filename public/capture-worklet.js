// Forwards raw microphone blocks to the main thread, stamped with the audio clock.
class Capture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.on = false;
    this.port.onmessage = (e) => { this.on = e.data === 'start'; };
  }
  process(inputs) {
    const channel = inputs[0][0];
    if (this.on && channel) this.port.postMessage({ time: currentTime, samples: channel.slice() });
    return true;
  }
}
registerProcessor('capture', Capture);
