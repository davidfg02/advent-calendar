import { ChangeDetectionStrategy, Component, effect, inject, input, signal, untracked } from '@angular/core';
import { DomSanitizer, type SafeResourceUrl } from '@angular/platform-browser';

import { MediaService } from '../../core/media.service';
import type { DayBlock } from '../../core/models';
import { youtubeEmbedUrl } from '../../core/youtube';

@Component({
  selector: 'app-day-content-viewer',
  templateUrl: './day-content-viewer.component.html',
  styleUrl: './day-content-viewer.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DayContentViewerComponent {
  readonly blocks = input<DayBlock[]>([]);

  private readonly media = inject(MediaService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly mediaUrlsSignal = signal<Record<string, string>>({});
  private readonly mediaErrorsSignal = signal<Record<string, boolean>>({});
  private readonly pending = new Set<string>();

  readonly mediaUrls = this.mediaUrlsSignal.asReadonly();
  readonly mediaErrors = this.mediaErrorsSignal.asReadonly();

  constructor() {
    effect(() => {
      const blocks = this.blocks();
      void this.resolveUrls(blocks);
    });
  }

  mediaUrl(block: DayBlock): string | null {
    return block.media_path ? (this.mediaUrls()[block.media_path] ?? null) : null;
  }

  hasMediaError(block: DayBlock): boolean {
    return block.media_path ? (this.mediaErrors()[block.media_path] ?? false) : false;
  }

  youtubeEmbed(url: string | null): SafeResourceUrl | null {
    const embed = youtubeEmbedUrl(url);
    return embed ? this.sanitizer.bypassSecurityTrustResourceUrl(embed) : null;
  }

  private async resolveUrls(blocks: DayBlock[]): Promise<void> {
    const paths = [
      ...new Set(
        blocks
          .filter((block) => block.type === 'image' || block.type === 'video')
          .map((block) => block.media_path)
          .filter((path): path is string => Boolean(path)),
      ),
    ];

    for (const path of paths) {
      const known = untracked(() => this.mediaUrlsSignal()[path]);
      if (known || this.pending.has(path)) continue;

      this.pending.add(path);
      const url = await this.media.createSignedUrl(path);
      this.pending.delete(path);

      if (url) {
        this.mediaUrlsSignal.update((urls) => ({ ...urls, [path]: url }));
      } else {
        this.mediaErrorsSignal.update((errors) => ({ ...errors, [path]: true }));
      }
    }
  }
}
