import React from 'react';
import { Alert } from 'react-native';
import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import { ShareModal } from '../../src/components/ShareModal';
import SharedViewScreen from '../../src/screens/SharedViewScreen';
import SharedLinksScreen from '../../src/screens/SharedLinksScreen';
import { sharingService, ShareSummary } from '../../src/services/sharing.service';
import * as pendingShare from '../../src/state/pendingShare';
import { authService } from '../../src/services/auth.service';

const summary = (overrides: Partial<ShareSummary> = {}): ShareSummary => ({
  id: 'share-1',
  token: 'tok_abcdefghijklmnopqrstuvwxyz',
  url: 'http://app/s/tok_abcdefghijklmnopqrstuvwxyz',
  title: 'Holiday',
  deviceId: 'dev-1',
  access: 'restricted',
  allowDownload: true,
  expiresAt: null,
  createdAt: '2026-12-24T00:00:00Z',
  items: [{ root: 'r', path: 'Holiday', name: 'Holiday', type: 'dir' }],
  recipients: ['friend@example.com'],
  ...overrides,
});

describe('ShareModal', () => {
  beforeEach(() => jest.restoreAllMocks());

  it('requires an email for invite-only links', async () => {
    const onSubmit = jest.fn();
    render(<ShareModal visible mode="create" itemsLabel="Holiday" onSubmit={onSubmit} onClose={jest.fn()} />);
    fireEvent.press(screen.getByTestId('share-submit'));
    expect(await screen.findByTestId('share-error')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('rejects invalid email addresses', async () => {
    render(<ShareModal visible mode="create" itemsLabel="Holiday" onSubmit={jest.fn()} onClose={jest.fn()} />);
    fireEvent.changeText(screen.getByTestId('share-email-input'), 'not-an-email');
    fireEvent.press(screen.getByTestId('share-add-email'));
    expect(await screen.findByText('"not-an-email" is not a valid email address')).toBeTruthy();
  });

  it('creates an invite-only link (typed address counts) and shows it', async () => {
    const onSubmit = jest.fn().mockResolvedValue({ share: summary(), emailed: false });
    render(<ShareModal visible mode="create" itemsLabel="Holiday" onSubmit={onSubmit} onClose={jest.fn()} />);

    fireEvent.changeText(screen.getByTestId('share-email-input'), 'Friend@Example.com');
    fireEvent(screen.getByTestId('share-allow-download'), 'valueChange', false);
    fireEvent.press(screen.getByTestId('expiry-7'));
    fireEvent.press(screen.getByTestId('share-submit'));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({ access: 'restricted', emails: ['friend@example.com'], allowDownload: false, expiresInDays: 7 })
    );
    expect(await screen.findByTestId('share-result')).toBeTruthy();
    expect(screen.getByTestId('share-link').props.children).toBe('http://app/s/tok_abcdefghijklmnopqrstuvwxyz');
    expect(screen.getByText(/send them the link yourself/)).toBeTruthy();
  });

  it('creates an anyone-with-the-link share without emails', async () => {
    const onSubmit = jest.fn().mockResolvedValue({ share: summary({ access: 'anyone', recipients: [] }), emailed: false });
    render(<ShareModal visible mode="create" itemsLabel="2 items" onSubmit={onSubmit} onClose={jest.fn()} />);
    fireEvent.press(screen.getByTestId('access-anyone'));
    fireEvent.press(screen.getByTestId('share-submit'));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ access: 'anyone', emails: [] })));
    expect(await screen.findByText('Anyone with this link can open it.')).toBeTruthy();
  });

  it('shows server errors', async () => {
    const onSubmit = jest.fn().mockRejectedValue({ response: { data: { error: 'Device is offline' } } });
    render(<ShareModal visible mode="create" itemsLabel="x" onSubmit={onSubmit} onClose={jest.fn()} />);
    fireEvent.press(screen.getByTestId('access-anyone'));
    fireEvent.press(screen.getByTestId('share-submit'));
    expect(await screen.findByText('Device is offline')).toBeTruthy();
  });
});

describe('SharedViewScreen', () => {
  const navigation = { navigate: jest.fn(), setOptions: jest.fn() };
  const route = (params: object = {}) => ({ params: { token: 'tok_abcdefghijklmnopqrstuvwxyz', ...params } });

  beforeEach(() => {
    jest.restoreAllMocks();
    navigation.navigate.mockReset();
  });

  it('asks to sign in for invite-only links and remembers the link', async () => {
    jest.spyOn(sharingService, 'view').mockRejectedValue({ response: { status: 401, data: { code: 'SIGN_IN_REQUIRED', error: 'Sign in with the email address this was shared with' } } });
    const remember = jest.spyOn(pendingShare, 'setPendingShare');
    render(<SharedViewScreen navigation={navigation} route={route()} />);

    fireEvent.press(await screen.findByTestId('shared-sign-in'));
    expect(remember).toHaveBeenCalledWith('tok_abcdefghijklmnopqrstuvwxyz');
    expect(navigation.navigate).toHaveBeenCalledWith('Login');
  });

  it('explains when the viewer was not invited, or the link stopped working', async () => {
    jest.spyOn(sharingService, 'view').mockRejectedValueOnce({ response: { status: 403, data: { code: 'NOT_INVITED', error: 'Ask the owner for access.' } } });
    render(<SharedViewScreen navigation={navigation} route={route({ signedIn: true })} />);
    expect(await screen.findByText('You don’t have access')).toBeTruthy();
    expect(screen.getByTestId('shared-switch-account')).toBeTruthy();
  });

  it('shows revoked links as no longer working', async () => {
    jest.spyOn(sharingService, 'view').mockRejectedValue({ response: { status: 410, data: { code: 'SHARE_REVOKED', error: 'The owner stopped sharing this link' } } });
    render(<SharedViewScreen navigation={navigation} route={route()} />);
    expect(await screen.findByText('This link no longer works')).toBeTruthy();
  });

  it('re-checks access after signing in (the screen stays mounted across the sign-in)', async () => {
    let sessionListener: (token: string | null) => void = () => {};
    jest.spyOn(authService, 'onSessionChange').mockImplementation((listener) => {
      sessionListener = listener;
      return () => {};
    });
    const view = jest
      .spyOn(sharingService, 'view')
      .mockRejectedValueOnce({ response: { status: 401, data: { code: 'SIGN_IN_REQUIRED', error: 'Sign in' } } })
      .mockResolvedValueOnce({
        title: 'Holiday', ownerName: 'sahil', access: 'restricted', allowDownload: true, expiresAt: null, isOwner: false, deviceOnline: true,
        items: [{ index: 0, name: 'clip.mp4', type: 'file' }],
      });
    render(<SharedViewScreen navigation={navigation} route={route()} />);
    expect(await screen.findByText('Sign in to open this link')).toBeTruthy();

    sessionListener('new-token');

    expect(await screen.findByText('Shared by sahil')).toBeTruthy();
    expect(view).toHaveBeenCalledTimes(2);
  });

  it('lists items, browses a shared folder and opens files in the viewer', async () => {
    jest.spyOn(sharingService, 'view').mockResolvedValue({
      title: 'Holiday', ownerName: 'sahil', access: 'anyone', allowDownload: false, expiresAt: null, isOwner: false, deviceOnline: true,
      items: [{ index: 0, name: 'Photos', type: 'dir' }, { index: 1, name: 'notes.txt', type: 'file' }],
    });
    const list = jest.spyOn(sharingService, 'list').mockResolvedValue({
      path: '', truncated: false,
      entries: [{ name: 'beach.jpg', type: 'file', size: 100, modifiedAt: '2026-01-01T00:00:00Z' }],
    });
    render(<SharedViewScreen navigation={navigation} route={route()} />);

    expect(await screen.findByText('Shared by sahil')).toBeTruthy();
    expect(screen.getByText('View only')).toBeTruthy();
    expect(screen.queryByTestId('download-button-notes.txt')).toBeNull(); // downloads off

    fireEvent.press(screen.getByTestId('folder-button-Photos'));
    await waitFor(() => expect(list).toHaveBeenCalledWith('tok_abcdefghijklmnopqrstuvwxyz', 0, ''));
    fireEvent.press(await screen.findByTestId('file-button-beach.jpg'));

    expect(navigation.navigate).toHaveBeenCalledWith('FileViewer', {
      share: { token: 'tok_abcdefghijklmnopqrstuvwxyz', allowDownload: false },
      files: [{ name: 'beach.jpg', size: 100, shareIndex: 0, sharePath: 'beach.jpg' }],
      index: 0,
    });
  });
});

describe('SharedLinksScreen', () => {
  const navigation = { navigate: jest.fn(), setOptions: jest.fn() };

  beforeEach(() => {
    jest.restoreAllMocks();
    navigation.navigate.mockReset();
    jest.spyOn(sharingService, 'listMine').mockResolvedValue([summary()]);
    jest.spyOn(sharingService, 'listReceived').mockResolvedValue([
      { token: 'tok_received_abcdefghijkl', url: 'http://app/s/x', title: 'Report', ownerName: 'alex', createdAt: '', expiresAt: null, itemCount: 2 },
    ]);
  });

  it('lists links I shared, with recipients, and stops sharing after confirmation', async () => {
    const revoke = jest.spyOn(sharingService, 'revoke').mockResolvedValue();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    render(<SharedLinksScreen navigation={navigation} />);

    expect(await screen.findByTestId('share-row-Holiday')).toBeTruthy();
    expect(screen.getByText('friend@example.com')).toBeTruthy();

    fireEvent.press(screen.getByTestId('revoke-Holiday'));
    const stop = (alert.mock.calls[0][2] as any[]).find((b) => b.text === 'Stop sharing');
    await stop.onPress();
    await waitFor(() => expect(revoke).toHaveBeenCalledWith('share-1'));
  });

  it('manages access of an existing link', async () => {
    const update = jest.spyOn(sharingService, 'update').mockResolvedValue({ share: summary({ recipients: ['friend@example.com', 'boss@example.com'] }), emailed: false });
    render(<SharedLinksScreen navigation={navigation} />);

    fireEvent.press(await screen.findByTestId('manage-Holiday'));
    expect(await screen.findByTestId('email-chip-friend@example.com')).toBeTruthy();
    fireEvent.changeText(screen.getByTestId('share-email-input'), 'boss@example.com');
    fireEvent.press(screen.getByTestId('share-submit'));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith('share-1', { access: 'restricted', emails: ['friend@example.com', 'boss@example.com'], allowDownload: true })
    );
  });

  it('shows links shared with me and opens them', async () => {
    render(<SharedLinksScreen navigation={navigation} />);
    fireEvent.press(await screen.findByTestId('tab-received'));
    fireEvent.press(await screen.findByTestId('received-Report'));
    expect(navigation.navigate).toHaveBeenCalledWith('SharedView', { token: 'tok_received_abcdefghijkl', signedIn: true });
  });
});
