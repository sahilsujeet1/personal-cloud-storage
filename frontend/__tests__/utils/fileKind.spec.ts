import { fileKind } from '../../src/utils/fileKind';

describe('fileKind', () => {
  it.each([
    ['holiday.MP4', 'video'],
    ['clip.mov', 'video'],
    ['show.mkv', 'video'],
    ['song.mp3', 'audio'],
    ['track.FLAC', 'audio'],
    ['photo.jpeg', 'image'],
    ['icon.svg', 'image'],
    ['report.pdf', 'pdf'],
    ['letter.docx', 'docx'],
    ['notes.txt', 'text'],
    ['script.py', 'text'],
    ['index.html', 'text'],
    ['data.csv', 'text'],
    ['.gitignore', 'text'],
    ['archive.zip', 'other'],
    ['setup.exe', 'other'],
    ['old.doc', 'other'],
    ['README', 'other'],
  ])('%s → %s', (name, kind) => {
    expect(fileKind(name)).toBe(kind);
  });
});
