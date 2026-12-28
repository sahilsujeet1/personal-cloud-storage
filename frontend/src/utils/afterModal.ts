/**
 * iOS presents system sheets (the Files picker, the photo picker) on top of the
 * view controller showing at that moment. If a React Native Modal (e.g. the
 * Upload menu) is still closing, the sheet attaches to the Modal and is torn
 * down with it: the picker never answers, and every later try fails with
 * "Different document picking in progress". So close the Modal first and open
 * the picker once it is gone (Modal `onDismiss`, iOS only; a timer as backup).
 */

import { Platform } from 'react-native';

export const modalTiming = { closeMs: 700 };

/** Closes a Modal, then resolves once it has finished closing. Pass `notify` to the Modal's onDismiss. */
export function closeModalThen(close: () => void): { done: Promise<void>; notify: () => void } {
  let notify = () => {};
  const done = new Promise<void>((resolve) => {
    if (Platform.OS !== 'ios') {
      resolve();
      return;
    }
    const timer = setTimeout(finish, modalTiming.closeMs);
    function finish() {
      clearTimeout(timer);
      resolve();
    }
    notify = finish;
  });
  close();
  return { done, notify };
}
