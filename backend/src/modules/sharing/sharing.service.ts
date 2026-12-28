/**
 * SharingService — links to files/folders on an owner's device, with access control.
 *
 * - restricted: only invited emails (and the owner) after signing in
 * - anyone:     anyone with the link
 * Every access re-checks revocation, expiry and the device still existing.
 */

import { randomBytes } from 'crypto';
import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { DeviceService } from '../devices/device.service';
import { RelayRegistry } from '../relay/relay.registry';
import { ListResult } from '../relay/relay.protocol';
import { signedStreamUrl, STREAM_LINK_EXPIRY_SECONDS } from '../devices/remote-fs.controller';
import { StorageDeviceService } from '../devices/storage-device.service';
import { MailService } from './mail.service';
import { cleanSubPath } from './share-access';
import {
  CreateShareInput,
  NotInvitedError,
  PublicShareView,
  ReceivedShare,
  ShareAccess,
  ShareGoneError,
  ShareItemInput,
  ShareNotFoundError,
  ShareSummary,
  ShareValidationError,
  SignInRequiredError,
  UpdateShareInput,
} from './sharing.types';

const MAX_ITEMS = 100;
const MAX_RECIPIENTS = 50;
const MAX_EXPIRY_DAYS = 365;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface ShareRow {
  id: string;
  owner_id: string;
  device_id: string;
  token: string;
  title: string;
  access: ShareAccess;
  allow_download: boolean;
  expires_at: Date | null;
  created_at: Date;
  revoked_at: Date | null;
}

interface ItemRow {
  share_id: string;
  position: number;
  root: string;
  path: string;
  name: string;
  item_type: 'file' | 'dir';
}

export function appUrl(): string {
  return (process.env.APP_URL || 'http://localhost:19006').replace(/\/+$/, '');
}

function normalizeEmails(emails: unknown): string[] {
  if (emails === undefined || emails === null) return [];
  if (!Array.isArray(emails)) throw new ShareValidationError('emails must be a list');
  const cleaned = [...new Set(emails.map((e) => String(e).trim().toLowerCase()).filter(Boolean))];
  if (cleaned.length > MAX_RECIPIENTS) throw new ShareValidationError(`Share with at most ${MAX_RECIPIENTS} people at once`);
  const invalid = cleaned.find((e) => !EMAIL_PATTERN.test(e) || e.length > 255);
  if (invalid) throw new ShareValidationError(`"${invalid}" is not a valid email address`);
  return cleaned;
}

function expiryDate(days: unknown): Date | null {
  if (days === undefined || days === null) return null;
  const n = Number(days);
  if (!Number.isFinite(n) || n <= 0 || n > MAX_EXPIRY_DAYS) {
    throw new ShareValidationError(`Expiry must be between 1 and ${MAX_EXPIRY_DAYS} days`);
  }
  return new Date(Date.now() + n * 24 * 60 * 60 * 1000);
}

function validateAccess(access: unknown): ShareAccess {
  if (access !== 'restricted' && access !== 'anyone') {
    throw new ShareValidationError('access must be "restricted" or "anyone"');
  }
  return access;
}

function validateItems(items: unknown): ShareItemInput[] {
  if (!Array.isArray(items) || items.length === 0 || items.length > MAX_ITEMS) {
    throw new ShareValidationError(`Select 1 to ${MAX_ITEMS} items to share`);
  }
  return items.map((item: any) => {
    const path = cleanSubPath(item?.path);
    if (
      !item ||
      typeof item.root !== 'string' ||
      !item.root ||
      item.root.length > 1024 ||
      !path ||
      (item.type !== 'file' && item.type !== 'dir')
    ) {
      throw new ShareValidationError('Each item needs a root, a path inside it and a type');
    }
    const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim().slice(0, 255) : path.split('/').pop()!;
    return { root: item.root, path, name, type: item.type };
  });
}

@Injectable()
export class SharingService {
  constructor(
    private readonly db: DatabaseService,
    private readonly devices: DeviceService,
    private readonly storage: StorageDeviceService,
    private readonly relay: RelayRegistry,
    private readonly mail: MailService
  ) {}

  // ---- owner -----------------------------------------------------------------

  async create(
    ownerId: string,
    input: CreateShareInput,
    unlockToken?: string,
    storageUnlock?: string
  ): Promise<{ share: ShareSummary; emailed: boolean }> {
    const items = validateItems(input?.items);
    const access = validateAccess(input?.access);
    const emails = normalizeEmails(input?.emails);
    if (access === 'restricted' && emails.length === 0) {
      throw new ShareValidationError('Add at least one email address, or choose "Anyone with the link"');
    }
    const expiresAt = expiryDate(input?.expiresInDays);
    if (typeof input?.deviceId !== 'string') throw new ShareValidationError('deviceId is required');
    await this.devices.assertCanAccess(ownerId, input.deviceId, unlockToken);
    // Sharing from a password-protected storage needs it unlocked
    await this.storage.assertRootAccess(ownerId, input.deviceId, items.map((i) => i.root), storageUnlock);

    const title =
      (typeof input.title === 'string' && input.title.trim().slice(0, 255)) ||
      (items.length === 1 ? items[0].name : `${items[0].name} and ${items.length - 1} more`);

    const share = await this.db.queryOne<ShareRow>(
      `INSERT INTO file_shares (owner_id, device_id, token, title, access, allow_download, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [ownerId, input.deviceId, randomBytes(24).toString('base64url'), title, access, input.allowDownload !== false, expiresAt]
    );

    try {
      for (const [position, item] of items.entries()) {
        await this.db.query(
          'INSERT INTO file_share_items (share_id, position, root, path, name, item_type) VALUES ($1, $2, $3, $4, $5, $6)',
          [share!.id, position, item.root, item.path, item.name, item.type]
        );
      }
      await this.addRecipients(share!.id, emails);
    } catch (error) {
      await this.db.query('DELETE FROM file_shares WHERE id = $1', [share!.id]);
      throw error;
    }

    const summary = await this.getOwned(ownerId, share!.id);
    const emailed = await this.mail.sendShareInvite({
      to: emails,
      ownerName: await this.username(ownerId),
      title,
      url: summary.url,
    });
    return { share: summary, emailed };
  }

  async listOwned(ownerId: string): Promise<ShareSummary[]> {
    const shares = await this.db.query<ShareRow>(
      'SELECT * FROM file_shares WHERE owner_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC',
      [ownerId]
    );
    return this.summaries(shares);
  }

  async listReceived(userId: string): Promise<ReceivedShare[]> {
    const email = await this.email(userId);
    const rows = await this.db.query<ShareRow & { owner_name: string; item_count: string }>(
      `SELECT s.*, u.username AS owner_name,
              (SELECT COUNT(*) FROM file_share_items i WHERE i.share_id = s.id) AS item_count
       FROM file_shares s
       JOIN file_share_recipients r ON r.share_id = s.id
       JOIN users u ON u.id = s.owner_id
       WHERE r.email = $1 AND s.revoked_at IS NULL AND (s.expires_at IS NULL OR s.expires_at > NOW())
       ORDER BY s.created_at DESC`,
      [email]
    );
    return rows.map((row) => ({
      token: row.token,
      url: `${appUrl()}/s/${row.token}`,
      title: row.title,
      ownerName: row.owner_name,
      createdAt: new Date(row.created_at).toISOString(),
      expiresAt: row.expires_at ? new Date(row.expires_at).toISOString() : null,
      itemCount: Number(row.item_count),
    }));
  }

  async update(ownerId: string, shareId: string, input: UpdateShareInput): Promise<{ share: ShareSummary; emailed: boolean }> {
    const current = await this.getOwned(ownerId, shareId);
    const access = input?.access !== undefined ? validateAccess(input.access) : current.access;
    const emails = input?.emails !== undefined ? normalizeEmails(input.emails) : current.recipients;
    if (access === 'restricted' && emails.length === 0) {
      throw new ShareValidationError('Add at least one email address, or choose "Anyone with the link"');
    }

    const sets: string[] = ['access = $2', 'updated_at = NOW()'];
    const params: unknown[] = [shareId, access];
    if (input?.allowDownload !== undefined) {
      params.push(!!input.allowDownload);
      sets.push(`allow_download = $${params.length}`);
    }
    if (input?.expiresInDays !== undefined) {
      params.push(expiryDate(input.expiresInDays));
      sets.push(`expires_at = $${params.length}`);
    }
    await this.db.query(`UPDATE file_shares SET ${sets.join(', ')} WHERE id = $1`, params);

    let emailed = false;
    if (input?.emails !== undefined) {
      const added = emails.filter((e) => !current.recipients.includes(e));
      await this.db.query('DELETE FROM file_share_recipients WHERE share_id = $1', [shareId]);
      await this.addRecipients(shareId, emails);
      emailed = await this.mail.sendShareInvite({
        to: added,
        ownerName: await this.username(ownerId),
        title: current.title,
        url: current.url,
      });
    }
    return { share: await this.getOwned(ownerId, shareId), emailed };
  }

  async revoke(ownerId: string, shareId: string): Promise<void> {
    await this.getOwned(ownerId, shareId);
    await this.db.query('UPDATE file_shares SET revoked_at = NOW(), updated_at = NOW() WHERE id = $1', [shareId]);
  }

  // ---- viewers (link holders) ----------------------------------------------

  async view(token: string, viewerId: string | null): Promise<PublicShareView> {
    const { share, items } = await this.resolve(token, viewerId);
    return {
      title: share.title,
      ownerName: await this.username(share.owner_id),
      access: share.access,
      allowDownload: share.allow_download,
      expiresAt: share.expires_at ? new Date(share.expires_at).toISOString() : null,
      isOwner: viewerId === share.owner_id,
      deviceOnline: this.relay.isOnline(share.device_id),
      items: items.map((item) => ({ index: item.position, name: item.name, type: item.item_type })),
    };
  }

  /** Lists a folder inside a shared folder item. */
  async list(token: string, viewerId: string | null, index: number, subPath: unknown): Promise<ListResult> {
    const { share, items } = await this.resolve(token, viewerId);
    const item = this.item(items, index);
    if (item.item_type !== 'dir') throw new ShareValidationError('Only shared folders can be listed');
    const inner = cleanSubPath(subPath);
    if (inner === null) throw new ShareValidationError('Invalid path');
    const listing = await this.relay
      .get(share.device_id)
      .request<ListResult>({ op: 'list', root: item.root, path: inner ? `${item.path}/${inner}` : item.path });
    return { ...listing, path: inner };
  }

  /** Signed stream link for a shared file (or a file inside a shared folder). */
  async link(token: string, viewerId: string | null, index: number, subPath: unknown): Promise<{ url: string; expiresIn: number; allowDownload: boolean }> {
    const { share, items } = await this.resolve(token, viewerId);
    const item = this.item(items, index);
    const inner = cleanSubPath(subPath);
    if (inner === null) throw new ShareValidationError('Invalid path');
    if (item.item_type === 'file' && inner) throw new ShareValidationError('Invalid path');
    if (item.item_type === 'dir' && !inner) throw new ShareValidationError('Choose a file inside the folder');

    const fullPath = inner ? `${item.path}/${inner}` : item.path;
    return {
      url: signedStreamUrl(share.owner_id, share.device_id, item.root, fullPath, {
        shareId: share.id,
        dl: share.allow_download,
      }),
      expiresIn: STREAM_LINK_EXPIRY_SECONDS,
      allowDownload: share.allow_download,
    };
  }

  // ---- helpers ---------------------------------------------------------------

  /**
   * @throws ShareNotFoundError | ShareGoneError | SignInRequiredError | NotInvitedError
   */
  private async resolve(token: string, viewerId: string | null): Promise<{ share: ShareRow; items: ItemRow[] }> {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{20,64}$/.test(token)) throw new ShareNotFoundError();
    const share = await this.db.queryOne<ShareRow>(
      `SELECT s.* FROM file_shares s JOIN devices d ON d.id = s.device_id AND d.deleted_at IS NULL
       WHERE s.token = $1`,
      [token]
    );
    if (!share) throw new ShareNotFoundError();
    if (share.revoked_at) throw new ShareGoneError('revoked');
    if (share.expires_at && new Date(share.expires_at).getTime() <= Date.now()) throw new ShareGoneError('expired');

    if (share.access === 'restricted' && viewerId !== share.owner_id) {
      if (!viewerId) throw new SignInRequiredError();
      const email = await this.email(viewerId);
      const invited = await this.db.queryOne(
        'SELECT 1 FROM file_share_recipients WHERE share_id = $1 AND email = $2',
        [share.id, email]
      );
      if (!invited) throw new NotInvitedError();
    }

    const items = await this.db.query<ItemRow>(
      'SELECT * FROM file_share_items WHERE share_id = $1 ORDER BY position',
      [share.id]
    );
    return { share, items };
  }

  private item(items: ItemRow[], index: number): ItemRow {
    const item = items.find((i) => i.position === Number(index));
    if (!item) throw new ShareNotFoundError();
    return item;
  }

  private async getOwned(ownerId: string, shareId: string): Promise<ShareSummary> {
    const share = await this.db.queryOne<ShareRow>(
      'SELECT * FROM file_shares WHERE id = $1 AND owner_id = $2 AND revoked_at IS NULL',
      [shareId, ownerId]
    );
    if (!share) throw new ShareNotFoundError();
    return (await this.summaries([share]))[0];
  }

  private async summaries(shares: ShareRow[]): Promise<ShareSummary[]> {
    if (shares.length === 0) return [];
    const ids = shares.map((s) => s.id);
    const items = await this.db.query<ItemRow>(
      'SELECT * FROM file_share_items WHERE share_id = ANY($1::uuid[]) ORDER BY share_id, position',
      [ids]
    );
    const recipients = await this.db.query<{ share_id: string; email: string }>(
      'SELECT share_id, email FROM file_share_recipients WHERE share_id = ANY($1::uuid[]) ORDER BY email',
      [ids]
    );
    return shares.map((share) => ({
      id: share.id,
      token: share.token,
      url: `${appUrl()}/s/${share.token}`,
      title: share.title,
      deviceId: share.device_id,
      access: share.access,
      allowDownload: share.allow_download,
      expiresAt: share.expires_at ? new Date(share.expires_at).toISOString() : null,
      createdAt: new Date(share.created_at).toISOString(),
      items: items
        .filter((i) => i.share_id === share.id)
        .map((i) => ({ root: i.root, path: i.path, name: i.name, type: i.item_type })),
      recipients: recipients.filter((r) => r.share_id === share.id).map((r) => r.email),
    }));
  }

  private async addRecipients(shareId: string, emails: string[]): Promise<void> {
    for (const email of emails) {
      await this.db.query(
        'INSERT INTO file_share_recipients (share_id, email) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [shareId, email]
      );
    }
  }

  private async email(userId: string): Promise<string> {
    const user = await this.db.queryOne<{ email: string }>('SELECT email FROM users WHERE id = $1 AND deleted_at IS NULL', [userId]);
    if (!user) throw new SignInRequiredError();
    return user.email.toLowerCase();
  }

  private async username(userId: string): Promise<string> {
    const user = await this.db.queryOne<{ username: string }>('SELECT username FROM users WHERE id = $1', [userId]);
    return user?.username || 'Someone';
  }
}
