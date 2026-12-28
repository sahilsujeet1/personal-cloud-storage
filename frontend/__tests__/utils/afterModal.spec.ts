import { closeModalThen, modalTiming } from '../../src/utils/afterModal';

/** Jest runs as iOS: a picker may only open once the menu Modal has gone. */
describe('closeModalThen', () => {
  const saved = modalTiming.closeMs;
  beforeEach(() => {
    jest.useFakeTimers();
    modalTiming.closeMs = 700;
  });
  afterEach(() => {
    jest.useRealTimers();
    modalTiming.closeMs = saved;
  });

  it('closes at once and resolves when the Modal reports it was dismissed', async () => {
    const close = jest.fn();
    const opened = jest.fn();
    const closing = closeModalThen(close);
    closing.done.then(opened);

    expect(close).toHaveBeenCalled();
    await Promise.resolve();
    expect(opened).not.toHaveBeenCalled();

    closing.notify();
    await closing.done;
    expect(opened).toHaveBeenCalled();
  });

  it('resolves after a while even without a dismissal event', async () => {
    const closing = closeModalThen(() => {});
    jest.advanceTimersByTime(700);
    await expect(closing.done).resolves.toBeUndefined();
  });
});
