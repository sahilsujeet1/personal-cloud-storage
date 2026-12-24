/**
 * Sharing types and errors.
 */

export type ShareAccess = 'restricted' | 'anyone';

export interface ShareItemInput {
  root: string;
  path: string;
  name: string;
  type: 'file' | 'dir';
}

export interface CreateShareInput {
  deviceId: string;
  items: ShareItemInput[];
  access: ShareAccess;
  emails?: string[];
  allowDownload?: boolean;
  expiresInDays?: number | null; // null/undefined = never
  title?: string;
}

export interface UpdateShareInput {
  access?: ShareAccess;
  emails?: string[];
  allowDownload?: boolean;
  expiresInDays?: number | null;
}

/** What the owner sees about a share. */
export interface ShareSummary {
  id: string;
  token: string;
  url: string; // link to the viewer page (APP_URL/s/<token>)
  title: string;
  deviceId: string;
  access: ShareAccess;
  allowDownload: boolean;
  expiresAt: string | null;
  createdAt: string;
  items: ShareItemInput[];
  recipients: string[];
}

/** What someone opening a link sees. */
export interface PublicShareView {
  title: string;
  ownerName: string;
  access: ShareAccess;
  allowDownload: boolean;
  expiresAt: string | null;
  isOwner: boolean;
  deviceOnline: boolean;
  items: { index: number; name: string; type: 'file' | 'dir' }[];
}

/** A share someone else sent to me. */
export interface ReceivedShare {
  token: string;
  url: string;
  title: string;
  ownerName: string;
  createdAt: string;
  expiresAt: string | null;
  itemCount: number;
}

export class SharingError extends Error {
  constructor(message: string, public readonly code: string) {
    super(message);
    this.name = 'SharingError';
  }
}

export class ShareValidationError extends SharingError {
  constructor(message: string) {
    super(message, 'VALIDATION_ERROR');
  }
}

export class ShareNotFoundError extends SharingError {
  constructor() {
    super('This link doesn’t exist', 'SHARE_NOT_FOUND');
  }
}

export class ShareGoneError extends SharingError {
  constructor(reason: 'revoked' | 'expired') {
    super(reason === 'revoked' ? 'The owner stopped sharing this link' : 'This link has expired', `SHARE_${reason.toUpperCase()}`);
  }
}

export class SignInRequiredError extends SharingError {
  constructor() {
    super('Sign in with the email address this was shared with', 'SIGN_IN_REQUIRED');
  }
}

export class NotInvitedError extends SharingError {
  constructor() {
    super('This link was shared with other people. Ask the owner for access.', 'NOT_INVITED');
  }
}
