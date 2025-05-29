// Uploads downloaded student submission files to Google Drive v3 organized by assignment and roll number.
import fs from 'node:fs';
import { google, drive_v3 } from 'googleapis';
import { DriveUploadResult, IntegrationsConfig, SubmissionRecord } from '../shared/types.js';
import { resolveGoogleAuth } from './googleAuth.js';

export class GoogleDriveUploader {
  private driveClient: drive_v3.Drive | null = null;
  private readonly folderCache = new Map<string, string>();

  constructor(private readonly config: IntegrationsConfig['googleDrive']) {}

  private async getClient(): Promise<drive_v3.Drive> {
    if (this.driveClient) {
      return this.driveClient;
    }

    const auth = await resolveGoogleAuth(['https://www.googleapis.com/auth/drive.file']);
    this.driveClient = google.drive({ version: 'v3', auth });
    return this.driveClient;
  }

  private async ensureFolder(
    drive: drive_v3.Drive,
    folderName: string,
    parentId?: string,
  ): Promise<string> {
    const cacheKey = `${parentId ?? 'root'}::${folderName}`;
    const cached = this.folderCache.get(cacheKey);
    if (cached) {
      return cached;
    }

    const escapedName = folderName.replace(/'/g, "\\'");
    const parentQuery = parentId ? ` and '${parentId}' in parents` : '';
    const existing = await drive.files.list({
      q: `mimeType='application/vnd.google-apps.folder' and name='${escapedName}' and trashed=false${parentQuery}`,
      fields: 'files(id, name)',
      spaces: 'drive',
    });

    const existingId = existing.data.files?.[0]?.id;
    if (existingId) {
      this.folderCache.set(cacheKey, existingId);
      return existingId;
    }

    const created = await drive.files.create({
      requestBody: {
        name: folderName,
        mimeType: 'application/vnd.google-apps.folder',
        parents: parentId ? [parentId] : undefined,
      },
      fields: 'id',
    });

    const newId = created.data.id;
    if (!newId) {
      throw new Error(`Failed to create Drive folder "${folderName}"`);
    }
    this.folderCache.set(cacheKey, newId);
    return newId;
  }

  async uploadSubmission(record: SubmissionRecord): Promise<DriveUploadResult | undefined> {
    if (!this.config.enabled || !record.localFilePath || !record.fileName) {
      return undefined;
    }

    const drive = await this.getClient();
    const assignmentSegment = sanitizeSegment(record.assignmentTitle);
    const folderPath = this.config.createRollSubfolders
      ? `${assignmentSegment}/${sanitizeSegment(record.rollNumber)}`
      : assignmentSegment;

    const rootFolderId =
      this.config.folderId.trim() || process.env.GOOGLE_DRIVE_FOLDER_ID?.trim() || undefined;
    const assignmentFolderId = await this.ensureFolder(drive, assignmentSegment, rootFolderId);
    const targetFolderId = this.config.createRollSubfolders
      ? await this.ensureFolder(drive, sanitizeSegment(record.rollNumber), assignmentFolderId)
      : assignmentFolderId;

    const response = await drive.files.create({
      requestBody: {
        name: record.fileName,
        parents: [targetFolderId],
        description: `Student Roll: ${record.rollNumber} | Status: ${record.overallStatus}`,
      },
      media: {
        body: fs.createReadStream(record.localFilePath),
      },
      fields: 'id, webViewLink',
    });

    const fileId = response.data.id ?? '';
    if (!fileId) {
      throw new Error(`Google Drive upload returned no file ID for ${record.fileName}`);
    }

    return {
      fileId,
      webViewLink: response.data.webViewLink ?? `https://drive.google.com/file/d/${fileId}/view`,
      uploadedAtIso: new Date().toISOString(),
      folderPath,
    };
  }
}

function sanitizeSegment(value: string): string {
  return value.replace(/[<>:"/\\|?*]+/g, '_').trim() || 'Uncategorized';
}
