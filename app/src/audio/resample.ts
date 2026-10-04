export async function resampleSlice(buffer: AudioBuffer, startSec: number, durSec: number, targetRate = 48000): Promise<AudioBuffer> {
  const channels = Math.min(2, buffer.numberOfChannels);
  const length = Math.max(1, Math.ceil(durSec * targetRate));
  const ctx = new OfflineAudioContext(channels, length, targetRate);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(ctx.destination);
  src.start(0, startSec, durSec);
  return ctx.startRendering();
}
