/**
 * Header actions on every signed-in screen: inline on wide screens, a dropdown on phones.
 */

import { render, screen, fireEvent } from '@testing-library/react-native';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const useWindowDimensions = require('react-native/Libraries/Utilities/useWindowDimensions').default as jest.Mock;
import { HeaderActions } from '../../src/components/HeaderActions';
import { authService } from '../../src/services/auth.service';

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: jest.fn() }));

const setWidth = (width: number) =>
  useWindowDimensions.mockReturnValue({ width, height: 800, scale: 1, fontScale: 1 });

describe('HeaderActions', () => {
  const navigate = jest.fn();
  beforeEach(() => {
    jest.restoreAllMocks();
    navigate.mockReset();
  });

  it('shows the actions inline on wide screens', () => {
    setWidth(1280);
    render(<HeaderActions navigation={{ navigate }} routeName="DeviceList" />);
    expect(screen.queryByTestId('header-home')).toBeNull(); // already home
    fireEvent.press(screen.getByTestId('header-uploads'));
    expect(navigate).toHaveBeenCalledWith('Uploads');
    fireEvent.press(screen.getByTestId('header-shared'));
    expect(navigate).toHaveBeenCalledWith('SharedLinks');
    expect(screen.queryByTestId('header-menu-button')).toBeNull();
  });

  it('puts them in a dropdown on phones, with a way home from other screens', () => {
    setWidth(390);
    const logout = jest.spyOn(authService, 'signOut').mockResolvedValue(); // ends the session on the server too
    render(<HeaderActions navigation={{ navigate }} routeName="FileBrowser" />);
    expect(screen.queryByTestId('header-uploads')).toBeNull();

    fireEvent.press(screen.getByTestId('header-menu-button'));
    fireEvent.press(screen.getByTestId('header-menu-home'));
    expect(navigate).toHaveBeenCalledWith('DeviceList');

    fireEvent.press(screen.getByTestId('header-menu-button'));
    fireEvent.press(screen.getByTestId('header-menu-logout'));
    expect(logout).toHaveBeenCalled();
  });
});
