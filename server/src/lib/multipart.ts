import type { FastifyRequest } from 'fastify';
import fs from 'node:fs';
import path from 'node:path';

export interface ParsedMultipartFile {
  filename: string;
  mimetype: string;
  buffer: Buffer;
}

export interface ParsedMultipartPayload {
  fields: Record<string, string>;
  file?: ParsedMultipartFile;
}

export async function parseMultipartRequest(
  req: FastifyRequest
): Promise<ParsedMultipartPayload> {
  const fields: Record<string, string> = {};
  let file: ParsedMultipartFile | undefined;

  for await (const part of req.parts()) {
    if (part.type === 'file') {
      const chunks: Buffer[] = [];
      for await (const chunk of part.file) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      if (!file) {
        file = {
          filename: part.filename || 'upload',
          mimetype: part.mimetype || '',
          buffer: Buffer.concat(chunks),
        };
      }
    } else {
      fields[part.fieldname] = typeof part.value === 'string' ? part.value : String(part.value ?? '');
    }
  }

  return { fields, file };
}

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/gif': 'gif',
};

const ALLOWED_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp', 'svg', 'gif']);

export function validateImageExtension(
  filename: string,
  mimetype?: string
): string | null {
  const rawExt = path.extname(filename).replace(/^\./, '').toLowerCase();
  if (ALLOWED_EXTS.has(rawExt)) {
    return rawExt === 'jpeg' ? 'jpg' : rawExt;
  }
  if (mimetype && MIME_TO_EXT[mimetype.toLowerCase()]) {
    return MIME_TO_EXT[mimetype.toLowerCase()];
  }
  return null;
}

export function unlinkUploadIfOwned(
  uploadsDir: string,
  mediaUrl: string | null | undefined
): void {
  if (!mediaUrl || !mediaUrl.startsWith('/media/uploads/')) return;
  const rel = mediaUrl.slice('/media/uploads/'.length);
  const resolvedRoot = path.resolve(uploadsDir);
  const fullPath = path.resolve(resolvedRoot, rel);
  if (
    (fullPath === resolvedRoot || fullPath.startsWith(`${resolvedRoot}${path.sep}`)) &&
    fs.existsSync(fullPath)
  ) {
    fs.unlinkSync(fullPath);
  }
}
