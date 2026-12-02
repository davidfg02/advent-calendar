import { Injectable } from '@angular/core';

import { AppError } from './errors';
import { supabase } from './supabase';

export type MediaKind = 'image' | 'video';

const BUCKET = 'calendar-media';
const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const MAX_IMAGE_DIMENSION = 2200;
const IMAGE_QUALITY = 0.86;

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const VIDEO_TYPES = new Set(['video/mp4', 'video/webm', 'video/quicktime']);

@Injectable({ providedIn: 'root' })
export class MediaService {
  async upload(calendarId: string, dayNumber: number, file: File, kind: MediaKind): Promise<string> {
    this.validate(file, kind);

    const prepared = kind === 'image' ? await this.prepareImage(file) : file;
    const path = `${calendarId}/${dayNumber}/${crypto.randomUUID()}-${this.safeName(prepared.name)}`;

    const { error } = await supabase.storage.from(BUCKET).upload(path, prepared, {
      cacheControl: '3600',
      contentType: prepared.type,
      upsert: false,
    });

    if (error) throw new AppError(this.mapUploadError(error.message));
    return path;
  }

  async createSignedUrl(path: string): Promise<string | null> {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 3600);
    if (error) {
      console.error('No se ha podido firmar la URL del archivo', error);
      return null;
    }
    return data.signedUrl;
  }

  async remove(paths: string[]): Promise<void> {
    const unique = [...new Set(paths.filter(Boolean))];
    if (unique.length === 0) return;

    const { error } = await supabase.storage.from(BUCKET).remove(unique);
    if (error) console.error('No se han podido borrar algunos archivos', error);
  }

  private validate(file: File, kind: MediaKind): void {
    const allowed = kind === 'image' ? IMAGE_TYPES : VIDEO_TYPES;
    if (!allowed.has(file.type)) {
      throw new AppError(
        kind === 'image'
          ? 'Ese formato de imagen no está permitido. Usa JPG, PNG, WebP o GIF.'
          : 'Ese formato de vídeo no está permitido. Usa MP4, WebM o MOV.',
      );
    }

    const limit = kind === 'image' ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
    if (file.size > limit) {
      throw new AppError(
        kind === 'image' ? 'La imagen supera el límite de 25 MB.' : 'El vídeo supera el límite de 50 MB.',
      );
    }
  }

  private async prepareImage(file: File): Promise<File> {
    if (file.type === 'image/gif') return file;

    const bitmap = await createImageBitmap(file).catch(() => null);
    if (!bitmap) return file;

    const largestSide = Math.max(bitmap.width, bitmap.height);
    const scale = Math.min(1, MAX_IMAGE_DIMENSION / largestSide);
    const shouldResize = scale < 0.999 || file.size > 1_500_000;

    if (!shouldResize) {
      bitmap.close();
      return file;
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));

    const context = canvas.getContext('2d');
    if (!context) {
      bitmap.close();
      return file;
    }

    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/webp', IMAGE_QUALITY);
    });
    if (!blob) return file;

    const name = file.name.replace(/\.[^.]+$/, '') + '.webp';
    return new File([blob], name, { type: 'image/webp', lastModified: Date.now() });
  }

  private safeName(name: string): string {
    const normalized = name
      .normalize('NFKD')
      .replace(/[^\w.-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .toLowerCase();

    const extensionIndex = normalized.lastIndexOf('.');
    const extension = extensionIndex > 0 ? normalized.slice(extensionIndex) : '';
    const stem = normalized.slice(0, extensionIndex > 0 ? extensionIndex : normalized.length);
    return `${stem.slice(0, 60) || 'archivo'}${extension}`;
  }

  private mapUploadError(message: string): string {
    const lower = message.toLowerCase();
    if (
      lower.includes('maximum') ||
      lower.includes('too large') ||
      lower.includes('payload') ||
      lower.includes('size')
    ) {
      return 'El archivo supera el tamaño máximo permitido.';
    }
    if (lower.includes('mime') || lower.includes('content type')) {
      return 'Ese formato de archivo no está permitido.';
    }
    if (lower.includes('network') || lower.includes('fetch')) {
      return 'No se ha podido subir el archivo. Comprueba tu conexión.';
    }
    return 'No se ha podido subir el archivo. Inténtalo de nuevo.';
  }
}
