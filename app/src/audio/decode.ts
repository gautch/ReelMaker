import { computePeaks, type Peaks } from './peaks';

export async function decodeAudioFile(file: File, ctx: AudioContext): Promise<{ buffer: AudioBuffer; peaks: Peaks }> {
  const bytes = await file.arrayBuffer();
  const buffer = await ctx.decodeAudioData(bytes);
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
  return { buffer, peaks: computePeaks(channels, buffer.sampleRate, 100) };
}
