/**
 * Decides how the file viewer presents a file, from its extension.
 */

export type FileKind = 'video' | 'audio' | 'image' | 'pdf' | 'docx' | 'text' | 'other';

const KINDS: Record<Exclude<FileKind, 'other'>, string[]> = {
  video: ['mp4', 'm4v', 'mov', 'webm', 'mkv', 'avi', 'wmv', 'flv', '3gp', 'mpg', 'mpeg', 'ts', 'm2ts', 'ogv'],
  audio: ['mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg', 'oga', 'opus', 'wma', 'aiff', 'aif'],
  image: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'ico', 'avif', 'heic', 'heif', 'tif', 'tiff'],
  pdf: ['pdf'],
  docx: ['docx'],
  // Shown as plain text (HTML/SVG source is never rendered as a page)
  text: [
    'txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'xml', 'yaml', 'yml', 'log', 'ini', 'cfg', 'conf', 'toml',
    'env', 'gitignore', 'srt', 'vtt', 'sql', 'html', 'htm', 'css', 'scss', 'less', 'js', 'jsx', 'ts', 'tsx',
    'mjs', 'cjs', 'py', 'java', 'kt', 'c', 'h', 'cpp', 'hpp', 'cs', 'go', 'rs', 'rb', 'php', 'swift',
    'sh', 'bash', 'bat', 'cmd', 'ps1', 'r', 'lua', 'pl', 'dart', 'vue', 'gradle', 'properties',
  ],
};

const BY_EXTENSION = new Map<string, FileKind>();
for (const [kind, extensions] of Object.entries(KINDS) as [FileKind, string[]][]) {
  for (const ext of extensions) {
    // "ts" is listed for both TypeScript and MPEG-TS video; video wins only if not already text
    if (!BY_EXTENSION.has(ext) || kind === 'text') BY_EXTENSION.set(ext, kind);
  }
}

export function fileExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : '';
}

export function fileKind(name: string): FileKind {
  return BY_EXTENSION.get(fileExtension(name)) || 'other';
}
