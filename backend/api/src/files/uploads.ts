import { mkdirSync } from 'node:fs';
import { open, rm } from 'node:fs/promises';
import {
  applyDecorators,
  Injectable,
  type NestInterceptor,
  type Type,
  UseInterceptors,
} from '@nestjs/common';
import {
  FileInterceptor,
  type MulterModuleOptions,
  type MulterOptionsFactory,
} from '@nestjs/platform-express';
import { ApiConsumes } from '@nestjs/swagger';
import { ApiError } from '../core/errors.js';
import { FileStorage } from './file-storage.js';

const megabyte = 1024 * 1024;
export const maxChallengeFile = 100 * megabyte;
export const maxSite = 20 * megabyte;
export const maxLogo = 2 * megabyte;
export const maxList = 5 * megabyte;

/** Lo subido va primero a una carpeta temporal del disco, sin ocupar memoria. */
@Injectable()
export class UploadOptions implements MulterOptionsFactory {
  constructor(private readonly storage: FileStorage) {}

  createMulterOptions(): MulterModuleOptions {
    mkdirSync(this.storage.uploadsDir, { recursive: true });
    return { dest: this.storage.uploadsDir };
  }
}

/** Acepta un solo archivo, en el campo `file`. */
export const SingleFile = (maxSize: number) =>
  applyDecorators(
    ApiConsumes('multipart/form-data'),
    UseInterceptors(
      FileInterceptor('file', {
        limits: { fileSize: maxSize, files: 1, fields: 5, fieldSize: 10_000 },
      }) as Type<NestInterceptor>,
    ),
  );

/** Lo que se usa de cada archivo que recibe Multer. */
export interface UploadedFileInfo {
  path: string;
  originalname: string;
}

export function requireFile(file: UploadedFileInfo | undefined): UploadedFileInfo {
  if (!file) throw new ApiError(400, 'invalid', 'Elige un archivo.', { file: 'Elige un archivo.' });
  return file;
}

/** Los navegadores envían el nombre en UTF-8, pero llega leído como latin1. */
export function originalName(file: UploadedFileInfo): string {
  const name = Buffer.from(file.originalname, 'latin1').toString('utf8');
  const clean = name
    .replace(/^.*[/\\]/, '')
    .replace(/[\p{Cc}<>:"|?*]/gu, '')
    .trim();
  return clean.slice(-120) || 'archivo';
}

/** Tipo real de una imagen según sus primeros bytes: la extensión y el tipo declarado se pueden falsear. */
export async function detectImage(path: string): Promise<'image/png' | 'image/jpeg' | 'image/webp' | null> {
  const file = await open(path);
  try {
    const { buffer } = await file.read(Buffer.alloc(12), 0, 12, 0);
    if (buffer.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'image/png';
    if (buffer.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return 'image/jpeg';
    if (buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP')
      return 'image/webp';
    return null;
  } finally {
    await file.close();
  }
}

export const discard = (file: UploadedFileInfo) => rm(file.path, { force: true });
