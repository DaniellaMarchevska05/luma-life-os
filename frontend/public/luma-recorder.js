/* Runs in the browser's audio rendering thread. Audio stays in memory. */
class LumaRecorder extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0]?.[0];
    if (channel) this.port.postMessage(channel.slice());
    return true;
  }
}
registerProcessor("luma-recorder", LumaRecorder);
