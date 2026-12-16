/**
 * Minimal 16-bit PCM WAV encoder/decoder (pure, testable in Node).
 * Used for processed-audio export and for generating sample assets.
 */

export function encodeWavPcm16(channels: Float32Array[], sampleRate: number): Uint8Array {
  const numChannels = Math.max(1, channels.length);
  const frames = channels[0]?.length ?? 0;
  const bytesPerFrame = numChannels * 2;
  const dataBytes = frames * bytesPerFrame;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // fmt chunk size
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * bytesPerFrame, true); // byte rate
  view.setUint16(32, bytesPerFrame, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);
  let offset = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < numChannels; c++) {
      const s = Math.max(-1, Math.min(1, channels[c]?.[i] ?? 0));
      view.setInt16(offset, Math.round(s * 32767), true);
      offset += 2;
    }
  }
  return new Uint8Array(buffer);
}

export interface WavInfo {
  channels: number;
  sampleRate: number;
  bitsPerSample: number;
  frames: number;
  durationSec: number;
  pcm: Float32Array[];
}

/** Parse a 16-bit PCM WAV (the format encodeWavPcm16 writes). Throws on invalid input. */
export function decodeWavPcm16(bytes: Uint8Array): WavInfo {
  if (bytes.length < 44) throw new Error('WAV too small: missing header');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const str = (o: number, n: number) => String.fromCharCode(...bytes.slice(o, o + n));
  if (str(0, 4) !== 'RIFF' || str(8, 4) !== 'WAVE') throw new Error('Not a RIFF/WAVE file');
  if (str(12, 4) !== 'fmt ') throw new Error('Missing fmt chunk');
  const audioFormat = view.getUint16(20, true);
  if (audioFormat !== 1) throw new Error(`Unsupported WAV format ${audioFormat} (only PCM=1)`);
  const channels = view.getUint16(22, true);
  const sampleRate = view.getUint32(24, true);
  const bitsPerSample = view.getUint16(34, true);
  if (bitsPerSample !== 16) throw new Error(`Unsupported bits per sample ${bitsPerSample} (only 16)`);
  // Find data chunk (may not be at 36 if extra chunks exist).
  let offset = 12;
  let dataStart = -1;
  let dataBytes = 0;
  while (offset + 8 <= bytes.length) {
    const id = str(offset, 4);
    const size = view.getUint32(offset + 4, true);
    if (id === 'data') {
      dataStart = offset + 8;
      dataBytes = Math.min(size, bytes.length - dataStart);
      break;
    }
    offset += 8 + size + (size % 2);
  }
  if (dataStart < 0) throw new Error('Missing data chunk');
  const frames = Math.floor(dataBytes / (channels * 2));
  const pcm: Float32Array[] = Array.from({ length: channels }, () => new Float32Array(frames));
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < channels; c++) {
      pcm[c]![i] = view.getInt16(dataStart + (i * channels + c) * 2, true) / 32767;
    }
  }
  return { channels, sampleRate, bitsPerSample, frames, durationSec: frames / sampleRate, pcm };
}
