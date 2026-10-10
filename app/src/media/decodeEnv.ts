import { DecodedVideo } from './decodedVideo';
import type { DecodeEnv } from './exportDecode';
import { isMp4Container, ptsUs, qualifyClip, type Mp4Index } from './fastDecode';
import type { DecodeDeps } from './frameCache';
import { indexFromParsed, makeFileReader } from './mp4Index';
import { readMp4Track } from './mp4Read';

/**
 * Software decoding keeps decoded frames out of the small hardware picture pool, so holding a reverse block of
 * frames cannot stall the decoder. Measured against 'no-preference' on the soak page (see the spec's deviations).
 */
export const DECODE_HW: HardwareAcceleration = 'prefer-software';

export function browserDecodeEnv(): DecodeEnv {
  return {
    async prepare(item) {
      if (typeof VideoDecoder === 'undefined' || typeof EncodedVideoChunk === 'undefined') return { reason: 'WebCodecs not available' };
      if (!isMp4Container(item.name, item.file.type)) return { reason: 'not MP4 or MOV' };
      let index: Mp4Index | null = null;
      let readError: string | null = null;
      try {
        const parsed = await readMp4Track(item.file);
        index = parsed ? indexFromParsed(parsed) : null;
      } catch (e) {
        readError = e instanceof Error ? e.message : String(e);
      }
      const verdict = qualifyClip({ name: item.name, mime: item.file.type, width: item.width, height: item.height, index, readError });
      if (!verdict.ok) return { reason: verdict.reason };
      const ix = index!;
      const config: VideoDecoderConfig = {
        codec: ix.codec, codedWidth: ix.codedWidth, codedHeight: ix.codedHeight, description: ix.description!,
        // The track's display size (equal to the item size, see qualifyClip) sets the frames' display aspect, so a
        // non-square pixel aspect shows like the video element does.
        displayAspectWidth: ix.displayWidth, displayAspectHeight: ix.displayHeight,
        hardwareAcceleration: DECODE_HW, optimizeForLatency: false,
      };
      const support = await VideoDecoder.isConfigSupported(config).catch(() => null);
      if (!support?.supported) return { reason: `decoder does not support ${ix.codec}` };
      const makeDeps = (): DecodeDeps => ({
        makeDecoder: (output, error) => new VideoDecoder({ output, error }),
        makeChunk: (s, data) => new EncodedVideoChunk({ type: s.key ? 'key' : 'delta', timestamp: ptsUs(s), duration: Math.max(0, Math.round(s.duration * 1e6)), data }),
        readBytes: makeFileReader(item.file),
        now: () => performance.now(),
      });
      return new DecodedVideo(item, ix, config, makeDeps);
    },
  };
}
