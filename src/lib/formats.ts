/**
 * Audio format detection. We claim support only for what the browser's
 * decodeAudioData can actually decode; the extension/MIME check is a
 * pre-filter, and decode failure is reported honestly to the user
 * (e.g. FLAC decodes in Chromium/Firefox but not everywhere).
 */

export const SUPPORTED_EXTENSIONS = ['wav', 'mp3', 'ogg', 'oga', 'flac', 'm4a', 'aac', 'webm'] as const;

export interface FormatCheck {
  ok: boolean;
  format: string;
  reason?: string;
}

export function checkAudioFile(name: string, mimeType: string): FormatCheck {
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : '';
  if ((SUPPORTED_EXTENSIONS as readonly string[]).includes(ext)) {
    return { ok: true, format: ext };
  }
  if (mimeType.startsWith('audio/')) {
    return { ok: true, format: mimeType.slice('audio/'.length) || 'audio' };
  }
  return {
    ok: false,
    format: ext || 'unknown',
    reason: `Unsupported file type ".${ext || '?'}". Supported: WAV, MP3, OGG, FLAC (browser permitting), M4A/AAC, WebM audio.`,
  };
}
