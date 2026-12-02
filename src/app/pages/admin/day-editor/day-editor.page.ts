import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { DomSanitizer, type SafeResourceUrl } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { IonContent, IonIcon, IonSpinner } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  alertCircleOutline,
  arrowBackOutline,
  arrowDownOutline,
  arrowUpOutline,
  chevronBackOutline,
  chevronForwardOutline,
  cloudUploadOutline,
  documentTextOutline,
  eyeOutline,
  imageOutline,
  logoYoutube,
  saveOutline,
  trashOutline,
  videocamOutline,
} from 'ionicons/icons';

import { AdminCalendarService } from '../../../core/admin-calendar.service';
import { getSupabaseErrorMessage } from '../../../core/errors';
import type { MediaKind } from '../../../core/media.service';
import { MediaService } from '../../../core/media.service';
import type { DayBlock, DayBlockInput, DayBlockType } from '../../../core/models';
import { extractYoutubeId, youtubeEmbedUrl } from '../../../core/youtube';
import { ChristmasSceneComponent } from '../../../shared/christmas-scene/christmas-scene.component';

interface EditableBlock {
  id: string;
  type: DayBlockType;
  text_content: string;
  media_path: string | null;
  youtube_url: string;
  caption: string;
  uploading: boolean;
  uploadError: string | null;
  signedUrl: string | null;
}

@Component({
  selector: 'app-day-editor',
  templateUrl: './day-editor.page.html',
  styleUrl: './day-editor.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonContent, IonIcon, IonSpinner, RouterLink, ChristmasSceneComponent],
})
export class DayEditorPage {
  readonly n = input<string>();

  readonly admin = inject(AdminCalendarService);

  private readonly media = inject(MediaService);
  private readonly router = inject(Router);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly destroyRef = inject(DestroyRef);

  readonly dayNumber = computed(() => {
    const value = Number(this.n());
    return Number.isInteger(value) && value >= 1 && value <= 24 ? value : null;
  });

  readonly dayTitle = signal('');
  readonly blocks = signal<EditableBlock[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly success = signal<string | null>(null);
  readonly canGoPrev = computed(() => (this.dayNumber() ?? 1) > 1);
  readonly canGoNext = computed(() => (this.dayNumber() ?? 24) < 24);
  readonly isUploading = computed(() => this.blocks().some((block) => block.uploading));
  readonly calendarYear = computed(() => this.admin.calendar()?.year ?? new Date().getFullYear());
  readonly unlockLabel = computed(
    () => `${this.dayNumber() ?? 1} de diciembre de ${this.calendarYear()}, a las 00:00 (hora de Madrid)`,
  );

  private readonly existingMediaPaths = new Set<string>();
  private readonly pendingDeletes = new Set<string>();
  private loadToken = 0;

  constructor() {
    addIcons({
      alertCircleOutline,
      arrowBackOutline,
      arrowDownOutline,
      arrowUpOutline,
      chevronBackOutline,
      chevronForwardOutline,
      cloudUploadOutline,
      documentTextOutline,
      eyeOutline,
      imageOutline,
      logoYoutube,
      saveOutline,
      trashOutline,
      videocamOutline,
    });

    effect(() => {
      const raw = this.n();
      if (raw === undefined) return;

      const day = this.dayNumber();
      if (!day) {
        void this.router.navigateByUrl('/admin');
        return;
      }

      // loadDay escribe señales; sin untracked el efecto se reprogramaría en bucle.
      untracked(() => void this.loadDay(day));
    });

    this.destroyRef.onDestroy(() => this.cleanupUnsavedMedia());
  }

  readValue(event: Event): string {
    return (event.target as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).value;
  }

  onTitleInput(event: Event): void {
    this.dayTitle.set(this.readValue(event));
    this.success.set(null);
  }

  onTextInput(id: string, event: Event): void {
    this.patchBlock(id, { text_content: this.readValue(event) });
    this.success.set(null);
  }

  onCaptionInput(id: string, event: Event): void {
    this.patchBlock(id, { caption: this.readValue(event) });
    this.success.set(null);
  }

  onYoutubeInput(id: string, event: Event): void {
    this.patchBlock(id, { youtube_url: this.readValue(event) });
    this.success.set(null);
  }

  addBlock(type: DayBlockType): void {
    const block: EditableBlock = {
      id: crypto.randomUUID(),
      type,
      text_content: '',
      media_path: null,
      youtube_url: '',
      caption: '',
      uploading: false,
      uploadError: null,
      signedUrl: null,
    };

    this.blocks.update((blocks) => [...blocks, block]);
    this.error.set(null);
    this.success.set(null);
  }

  removeBlock(id: string): void {
    const block = this.blocks().find((item) => item.id === id);
    if (block?.media_path && !this.existingMediaPaths.has(block.media_path)) {
      this.pendingDeletes.add(block.media_path);
    }

    this.blocks.update((blocks) => blocks.filter((item) => item.id !== id));
    this.success.set(null);
  }

  moveBlock(id: string, direction: -1 | 1): void {
    this.blocks.update((blocks) => {
      const index = blocks.findIndex((block) => block.id === id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= blocks.length) return blocks;

      const copy = [...blocks];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
    this.success.set(null);
  }

  async onFileSelected(id: string, event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    const block = this.blocks().find((item) => item.id === id);
    const day = this.dayNumber();
    if (!block || !day) return;

    const kind: MediaKind = block.type === 'video' ? 'video' : 'image';
    this.patchBlock(id, { uploading: true, uploadError: null });
    this.error.set(null);
    this.success.set(null);

    try {
      const path = await this.admin.uploadDayMedia(day, file, kind);
      const signedUrl = await this.media.createSignedUrl(path);
      const previous = block.media_path;

      if (previous && !this.existingMediaPaths.has(previous)) {
        this.pendingDeletes.add(previous);
      }

      this.patchBlock(id, {
        media_path: path,
        signedUrl,
        uploading: false,
        uploadError: null,
      });
    } catch (error) {
      this.patchBlock(id, {
        uploading: false,
        uploadError: getSupabaseErrorMessage(error, 'No se ha podido subir el archivo.'),
      });
    }
  }

  removeMedia(id: string): void {
    const block = this.blocks().find((item) => item.id === id);
    if (block?.media_path && !this.existingMediaPaths.has(block.media_path)) {
      this.pendingDeletes.add(block.media_path);
    }

    this.patchBlock(id, { media_path: null, signedUrl: null, uploadError: null });
    this.success.set(null);
  }

  youtubePreview(url: string): SafeResourceUrl | null {
    const embed = youtubeEmbedUrl(url);
    return embed ? this.sanitizer.bypassSecurityTrustResourceUrl(embed) : null;
  }

  blockIcon(type: DayBlockType): string {
    switch (type) {
      case 'text':
        return 'document-text-outline';
      case 'image':
        return 'image-outline';
      case 'video':
        return 'videocam-outline';
      case 'youtube':
        return 'logo-youtube';
    }
  }

  blockLabel(type: DayBlockType): string {
    switch (type) {
      case 'text':
        return 'Texto';
      case 'image':
        return 'Imagen';
      case 'video':
        return 'Vídeo';
      case 'youtube':
        return 'YouTube';
    }
  }

  async save(): Promise<void> {
    const day = this.dayNumber();
    if (!day || this.saving() || this.isUploading()) return;

    this.error.set(null);
    this.success.set(null);

    const invalid = this.blocks().find((block) => {
      if (block.type === 'text') return !block.text_content.trim();
      if (block.type === 'image' || block.type === 'video') return !block.media_path;
      if (block.type === 'youtube') return !extractYoutubeId(block.youtube_url);
      return false;
    });

    if (invalid) {
      this.error.set(this.validationMessage(invalid));
      return;
    }

    this.saving.set(true);

    try {
      const payload: DayBlockInput[] = this.blocks().map((block) => ({
        id: block.id,
        type: block.type,
        text_content: block.type === 'text' ? block.text_content.trim() : null,
        media_path: block.type === 'image' || block.type === 'video' ? block.media_path : null,
        youtube_url: block.type === 'youtube' ? block.youtube_url.trim() : null,
        caption: block.caption.trim() || null,
      }));

      await this.admin.saveDay(day, this.dayTitle(), payload, [...this.pendingDeletes]);
      this.pendingDeletes.clear();
      this.existingMediaPaths.clear();

      for (const block of this.blocks()) {
        if (block.media_path) this.existingMediaPaths.add(block.media_path);
      }

      this.success.set('Día guardado. Los cambios ya están en tu calendario.');
    } catch (error) {
      this.error.set(getSupabaseErrorMessage(error, 'No se ha podido guardar el día.'));
    } finally {
      this.saving.set(false);
    }
  }

  async goToDay(direction: -1 | 1): Promise<void> {
    const current = this.dayNumber();
    if (!current) return;

    const next = current + direction;
    if (next < 1 || next > 24) return;

    await this.router.navigate(['/admin/dia', next]);
  }

  private async loadDay(day: number): Promise<void> {
    const token = ++this.loadToken;
    this.cleanupUnsavedMedia();
    this.dayTitle.set('');
    this.blocks.set([]);
    this.existingMediaPaths.clear();
    this.loading.set(true);
    this.error.set(null);
    this.success.set(null);

    try {
      await this.admin.load();
      const content = await this.admin.loadDay(day);
      if (token !== this.loadToken) return;

      this.dayTitle.set(content.day.title ?? '');
      this.blocks.set(content.blocks.map((block) => this.toDraft(block)));

      this.existingMediaPaths.clear();
      this.pendingDeletes.clear();
      for (const block of content.blocks) {
        if (block.media_path) this.existingMediaPaths.add(block.media_path);
      }

      await this.signDrafts();
    } catch (error) {
      if (token !== this.loadToken) return;
      this.error.set(getSupabaseErrorMessage(error, 'No se ha podido cargar este día.'));
    } finally {
      if (token === this.loadToken) this.loading.set(false);
    }
  }

  private async signDrafts(): Promise<void> {
    const paths = this.blocks()
      .map((block) => block.media_path)
      .filter((path): path is string => Boolean(path));

    const entries = await Promise.all(
      paths.map(async (path) => [path, await this.media.createSignedUrl(path)] as const),
    );

    const urls = new Map(entries.filter((entry): entry is readonly [string, string] => !!entry[1]));
    if (urls.size === 0) return;

    this.blocks.update((blocks) =>
      blocks.map((block) => {
        if (!block.media_path) return block;
        const url = urls.get(block.media_path);
        return url ? { ...block, signedUrl: url } : block;
      }),
    );
  }

  private toDraft(block: DayBlock): EditableBlock {
    return {
      id: block.id,
      type: block.type,
      text_content: block.text_content ?? '',
      media_path: block.media_path,
      youtube_url: block.youtube_url ?? '',
      caption: block.caption ?? '',
      uploading: false,
      uploadError: null,
      signedUrl: null,
    };
  }

  private patchBlock(id: string, patch: Partial<EditableBlock>): void {
    this.blocks.update((blocks) => blocks.map((block) => (block.id === id ? { ...block, ...patch } : block)));
  }

  private cleanupUnsavedMedia(): void {
    const paths = new Set(this.pendingDeletes);

    for (const block of this.blocks()) {
      if (block.media_path && !this.existingMediaPaths.has(block.media_path)) {
        paths.add(block.media_path);
      }
    }

    this.pendingDeletes.clear();
    if (paths.size > 0) void this.media.remove([...paths]);
  }

  private validationMessage(block: EditableBlock): string {
    switch (block.type) {
      case 'text':
        return 'Escribe el texto de todos los bloques de texto.';
      case 'image':
        return 'Sube una imagen en todos los bloques de imagen.';
      case 'video':
        return 'Sube un vídeo en todos los bloques de vídeo.';
      case 'youtube':
        return 'Escribe un enlace válido de YouTube.';
    }
  }
}
