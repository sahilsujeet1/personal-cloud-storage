import { render, screen, fireEvent, waitFor, act } from '@testing-library/react-native';
import { useVideoPlayer } from 'expo-video';
import FileViewerScreen from '../../src/screens/FileViewerScreen';
import { fileService } from '../../src/services/file.service';

/**
 * FileViewerScreen — picks a viewer by file type.
 * Jest runs as iOS (jest-expo default), so this covers the native code paths.
 */
describe('FileViewerScreen', () => {
  const navigation = { setOptions: jest.fn(), goBack: jest.fn() };
  const STREAM_URL = 'http://pc:3001/api/v1/files/stream/token/file';

  const open = (name: string, size = 1234) =>
    render(
      <FileViewerScreen
        navigation={navigation}
        route={{ params: { deviceId: 'dev-1', root: 'root-d', path: `Folder/${name}`, name, size } }}
      />
    );

  beforeEach(() => {
    jest.restoreAllMocks();
    navigation.setOptions.mockReset();
    navigation.goBack.mockReset();
    jest.spyOn(fileService, 'getStreamUrl').mockResolvedValue(STREAM_URL);
  });

  it('requests a stream link for the file', async () => {
    open('holiday.mp4');
    await screen.findByTestId('video-player');
    expect(fileService.getStreamUrl).toHaveBeenCalledWith('dev-1', 'root-d', 'Folder/holiday.mp4');
  });

  it('streams videos through the player with native controls', async () => {
    open('holiday.mp4');
    const video = await screen.findByTestId('expo-video-view');
    expect(useVideoPlayer).toHaveBeenLastCalledWith(STREAM_URL, expect.any(Function));
    expect(video.props.nativeControls).toBe(true);
  });

  it('plays audio files', async () => {
    open('song.mp3');
    expect(await screen.findByTestId('audio-player')).toBeTruthy();
  });

  it('shows images', async () => {
    open('photo.jpg');
    expect(await screen.findByTestId('image-viewer')).toBeTruthy();
  });

  describe('gallery navigation and zoom', () => {
    const files = [
      { name: 'a.jpg', size: 100 },
      { name: 'b.mp4', size: 200 },
      { name: 'c.txt', size: 300 },
    ];
    const openGallery = (index: number) =>
      render(
        <FileViewerScreen
          navigation={navigation}
          route={{ params: { deviceId: 'dev-1', root: 'root-d', folder: 'Trip', files, index } }}
        />
      );

    beforeEach(() => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        text: () => Promise.resolve('text body'),
        headers: { get: () => 'bytes 0-8/9' },
      }) as any;
    });

    it('shows the position and moves with the next/previous buttons', async () => {
      openGallery(1);
      expect(await screen.findByTestId('video-player')).toBeTruthy();
      expect(screen.getByTestId('viewer-position').props.children.join('')).toContain('2 of 3');

      fireEvent.press(screen.getByTestId('viewer-next-button'));
      expect(await screen.findByTestId('text-viewer')).toBeTruthy();
      expect(fileService.getStreamUrl).toHaveBeenCalledWith('dev-1', 'root-d', 'Trip/c.txt');
      expect(screen.queryByTestId('viewer-next-button')).toBeNull(); // last file

      fireEvent.press(screen.getByTestId('viewer-prev-button'));
      fireEvent.press(await screen.findByTestId('viewer-prev-button'));
      expect(await screen.findByTestId('image-viewer')).toBeTruthy();
      expect(screen.queryByTestId('viewer-prev-button')).toBeNull(); // first file
    });

    it("doesn't pre-load neighbouring photos while a video streams", async () => {
      openGallery(1);
      await screen.findByTestId('video-player');
      await new Promise((resolve) => setTimeout(resolve, 1600)); // past the pre-load delay
      expect(fileService.getStreamUrl).not.toHaveBeenCalledWith('dev-1', 'root-d', 'Trip/a.jpg');
    });

    it('pre-loads only neighbouring photos (previews), after the current file', async () => {
      render(
        <FileViewerScreen
          navigation={navigation}
          route={{ params: { deviceId: 'dev-1', root: 'root-d', folder: 'Trip', files: [{ name: 'x.jpg', size: 1 }, { name: 'y.jpg', size: 1 }, { name: 'z.mp4', size: 1 }], index: 1 } }}
        />
      );
      await screen.findByTestId('image-viewer');
      await waitFor(() => expect(fileService.getStreamUrl).toHaveBeenCalledWith('dev-1', 'root-d', 'Trip/x.jpg'), { timeout: 3000 });
      expect(fileService.getStreamUrl).not.toHaveBeenCalledWith('dev-1', 'root-d', 'Trip/z.mp4');
    });

    it('shows a photo preview first and the original once zoomed in', async () => {
      openGallery(0);
      const image = await screen.findByTestId('image-viewer');
      const source = () => JSON.stringify(image.findAll((n: any) => n.props?.source?.uri).map((n: any) => n.props.source.uri));
      await waitFor(() => expect(source()).toContain('preview=1600'));
      fireEvent.press(screen.getByTestId('zoom-in-button'));
      await waitFor(() => expect(source()).not.toContain('preview='));
    });

    it('zooms images with the toolbar and resets when moving on', async () => {
      openGallery(0);
      await screen.findByTestId('image-viewer');
      expect(screen.getByText('100%')).toBeTruthy();

      fireEvent.press(screen.getByTestId('zoom-in-button'));
      expect(screen.getByText('125%')).toBeTruthy();
      fireEvent.press(screen.getByTestId('zoom-out-button'));
      fireEvent.press(screen.getByTestId('zoom-out-button')); // can't go below 100% for images
      expect(screen.getByText('100%')).toBeTruthy();

      fireEvent.press(screen.getByTestId('zoom-in-button'));
      fireEvent.press(screen.getByTestId('viewer-next-button'));
      await screen.findByTestId('video-player');
      expect(screen.queryByTestId('zoom-in-button')).toBeNull(); // no zoom for video
    });

    it('goes back with the back button', async () => {
      openGallery(0);
      fireEvent.press(await screen.findByTestId('viewer-back-button'));
      expect(navigation.goBack).toHaveBeenCalled();
    });
  });

  it('shows PDFs in a web view on iOS', async () => {
    open('report.pdf');
    expect(await screen.findByTestId('pdf-viewer')).toBeTruthy();
  });

  it('shows text files', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      text: () => Promise.resolve('hello from my PC'),
      headers: { get: () => 'bytes 0-15/16' },
    }) as any;

    open('notes.txt');

    expect(await screen.findByText('hello from my PC')).toBeTruthy();
    expect(global.fetch).toHaveBeenCalledWith(STREAM_URL, { headers: { Range: 'bytes=0-524287' } });
  });

  it('offers open-in-app and download for other formats', async () => {
    const openExternally = jest.spyOn(fileService, 'openExternally').mockResolvedValue();
    const download = jest.spyOn(fileService, 'download').mockResolvedValue();

    open('archive.zip');
    fireEvent.press(await screen.findByTestId('open-externally-button'));
    fireEvent.press(screen.getByTestId('fallback-download-button'));

    await waitFor(() => {
      expect(openExternally).toHaveBeenCalledWith('dev-1', 'root-d', 'Folder/archive.zip', expect.any(Function), expect.anything());
      expect(download).toHaveBeenCalledWith('dev-1', 'root-d', 'Folder/archive.zip', expect.any(Function), expect.anything());
    });
  });

  it('falls back when the player cannot play the format', async () => {
    open('old-camera.avi');
    await screen.findByTestId('expo-video-view');
    const player = (useVideoPlayer as jest.Mock).mock.results.at(-1)!.value;
    const onStatus = player.addListener.mock.calls.filter(([event]: [string]) => event === 'statusChange').at(-1)[1];

    act(() => onStatus({ status: 'error', error: { message: 'Unsupported codec' } }));

    expect(await screen.findByTestId('fallback-viewer')).toBeTruthy();
    expect(screen.getByText(/Unsupported codec/)).toBeTruthy();
  });

  it('explains when the computer is offline', async () => {
    (fileService.getStreamUrl as jest.Mock).mockRejectedValue({
      response: { status: 503, data: { code: 'DEVICE_OFFLINE', error: 'Device is offline' } },
    });

    open('holiday.mp4');

    expect(await screen.findByText(/This computer is offline/)).toBeTruthy();
    expect(screen.getByTestId('viewer-retry-button')).toBeTruthy();
  });
});

/**
 * iPhone HEIC photos are shown as previews made on the computer, which can take a
 * while: the viewer tries again before offering a download, and never shows a
 * file with the previous file's link.
 */
describe('FileViewerScreen: HEIC photos', () => {
  const navigation = { setOptions: jest.fn(), goBack: jest.fn() };
  const linkFor = (path: string) => `http://pc:3001/api/v1/files/stream/token/${encodeURIComponent(path)}`;
  const openGallery = (names: string[], index = 0) =>
    render(
      <FileViewerScreen
        navigation={navigation}
        route={{ params: { deviceId: 'dev-1', root: 'root-d', folder: 'Trip', files: names.map((name) => ({ name, size: 10 })), index } }}
      />
    );
  const image = () => screen.getByTestId('image-viewer').findAll((n: any) => n.props?.source?.uri && n.props?.onError)[0];
  const failImage = () => act(() => image().props.onError());

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(fileService, 'getStreamUrl').mockImplementation(async (_d, _r, path) => linkFor(path));
  });

  it('tries the preview again while the computer prepares it', async () => {
    jest.useFakeTimers();
    try {
      openGallery(['IMG_1.HEIC']);
      await screen.findByTestId('image-viewer');
      expect(image().props.source.uri).toContain('preview=1600');

      failImage();
      expect(screen.getByTestId('viewer-preparing')).toBeTruthy();
      expect(screen.getByText('Preparing photo…')).toBeTruthy();
      act(() => jest.advanceTimersByTime(2_000));
      expect(image().props.source.uri).toContain('retry=1');
      expect(screen.queryByTestId('fallback-viewer')).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('offers the download only after the retries fail', async () => {
    jest.useFakeTimers();
    try {
      openGallery(['IMG_1.HEIC']);
      await screen.findByTestId('image-viewer');
      for (let attempt = 1; attempt <= 4; attempt++) {
        failImage();
        act(() => jest.advanceTimersByTime(2_000 * attempt));
        expect(image().props.source.uri).toContain(`retry=${attempt}`);
      }
      failImage();
      expect(screen.getByTestId('fallback-viewer')).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it("never shows the next file with the previous file's link", async () => {
    let finish: (url: string) => void = () => {};
    (fileService.getStreamUrl as jest.Mock).mockImplementation((_d: string, _r: string, path: string) =>
      path.endsWith('.HEIC') ? new Promise<string>((resolve) => (finish = resolve)) : Promise.resolve(linkFor(path))
    );
    openGallery(['a.jpg', 'IMG_2.HEIC']);
    await screen.findByTestId('image-viewer');
    expect(image().props.source.uri).toContain('a.jpg');

    fireEvent.press(screen.getByTestId('viewer-next-button'));
    expect(screen.getByTestId('viewer-loading')).toBeTruthy(); // not a.jpg's link under the HEIC's name
    await act(async () => finish(linkFor('Trip/IMG_2.HEIC')));
    expect(image().props.source.uri).toContain('IMG_2.HEIC');
    expect(screen.queryByTestId('fallback-viewer')).toBeNull();
  });
});

/**
 * Zooming into a HEIC photo loads the original where the device shows HEIC itself (Apple),
 * falls back to the preview if it can't be shown, and stays a preview elsewhere.
 */
describe('FileViewerScreen: HEIC zoom on Apple devices', () => {
  const heicSupport = jest.requireActual('../../src/utils/heicSupport');
  const navigation = { setOptions: jest.fn(), goBack: jest.fn() };
  const link = 'http://pc:3001/api/v1/files/stream/token/Trip%2FIMG_1.HEIC';
  const open = () =>
    render(<FileViewerScreen navigation={navigation} route={{ params: { deviceId: 'dev-1', root: 'root-d', folder: 'Trip', files: [{ name: 'IMG_1.HEIC', size: 10 }], index: 0 } }} />);
  const image = () => screen.getByTestId('image-viewer').findAll((n: any) => n.props?.source?.uri && n.props?.onError)[0];

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(fileService, 'getStreamUrl').mockResolvedValue(link);
  });

  it('loads the original HEIC once zoomed in on an Apple device', async () => {
    jest.spyOn(heicSupport, 'showsHeicNatively').mockReturnValue(true);
    open();
    await screen.findByTestId('image-viewer');
    expect(image().props.source.uri).toContain('preview=1600');
    fireEvent.press(screen.getByTestId('zoom-in-button'));
    await waitFor(() => expect(image().props.source.uri).toBe(link)); // the original, no preview
  });

  it('goes back to the preview (no error) if the original cannot be shown, and stays there', async () => {
    jest.spyOn(heicSupport, 'showsHeicNatively').mockReturnValue(true);
    open();
    await screen.findByTestId('image-viewer');
    fireEvent.press(screen.getByTestId('zoom-in-button'));
    await waitFor(() => expect(image().props.source.uri).toBe(link));
    act(() => image().props.onError());
    await waitFor(() => expect(image().props.source.uri).toContain('preview=1600'));
    expect(screen.queryByTestId('fallback-viewer')).toBeNull();
    fireEvent.press(screen.getByTestId('zoom-in-button'));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(image().props.source.uri).toContain('preview=1600');
  });

  it('keeps the preview when zoomed in elsewhere (e.g. Chrome on Windows, Android)', async () => {
    jest.spyOn(heicSupport, 'showsHeicNatively').mockReturnValue(false);
    open();
    await screen.findByTestId('image-viewer');
    fireEvent.press(screen.getByTestId('zoom-in-button'));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(image().props.source.uri).toContain('preview=1600');
  });
});
