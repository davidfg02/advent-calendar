import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonContent, IonIcon, IonSpinner } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  alertCircleOutline,
  arrowBackOutline,
  chevronBackOutline,
  chevronForwardOutline,
  closeOutline,
  eyeOutline,
  giftOutline,
  lockClosedOutline,
  pencilOutline,
  sparklesOutline,
} from 'ionicons/icons';

import { AdminCalendarService } from '../../../core/admin-calendar.service';
import { getSupabaseErrorMessage } from '../../../core/errors';
import type { DayBlock } from '../../../core/models';
import { ChristmasSceneComponent } from '../../../shared/christmas-scene/christmas-scene.component';
import { DayContentViewerComponent } from '../../../shared/day-content-viewer/day-content-viewer.component';
import { WelcomePosterComponent } from '../../../shared/welcome-poster/welcome-poster.component';

@Component({
  selector: 'app-admin-preview',
  templateUrl: './preview.page.html',
  styleUrl: './preview.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IonContent,
    IonIcon,
    IonSpinner,
    RouterLink,
    ChristmasSceneComponent,
    WelcomePosterComponent,
    DayContentViewerComponent,
  ],
  host: {
    '(document:keydown.escape)': 'onEscape()',
  },
})
export class PreviewPage {
  readonly admin = inject(AdminCalendarService);

  readonly previewAll = signal(true);
  readonly today = signal<string | null>(null);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly selectedDay = signal<number | null>(null);
  readonly selectedTitle = signal<string | null>(null);
  readonly selectedBlocks = signal<DayBlock[]>([]);
  readonly dayLoading = signal(false);
  readonly dayError = signal<string | null>(null);

  readonly days = computed(() => this.admin.daySummaries());

  constructor() {
    addIcons({
      alertCircleOutline,
      arrowBackOutline,
      chevronBackOutline,
      chevronForwardOutline,
      closeOutline,
      eyeOutline,
      giftOutline,
      lockClosedOutline,
      pencilOutline,
      sparklesOutline,
    });

    void this.load();
  }

  isUnlocked(dayNumber: number): boolean {
    if (this.previewAll()) return true;

    const calendar = this.admin.calendar();
    const today = this.today();
    if (!calendar || !today) return false;

    const unlockDate = `${calendar.year}-12-${String(dayNumber).padStart(2, '0')}`;
    return today >= unlockDate;
  }

  dayTitle(dayNumber: number): string {
    return this.days().find((summary) => summary.day.day_number === dayNumber)?.day.title || 'Sorpresa por descubrir';
  }

  hasContent(dayNumber: number): boolean {
    return this.days().find((summary) => summary.day.day_number === dayNumber)?.hasContent ?? false;
  }

  async openDay(dayNumber: number): Promise<void> {
    if (!this.isUnlocked(dayNumber) || this.dayLoading()) return;

    this.selectedDay.set(dayNumber);
    this.selectedTitle.set(null);
    this.selectedBlocks.set([]);
    this.dayLoading.set(true);
    this.dayError.set(null);

    try {
      const content = await this.admin.loadDay(dayNumber);
      this.selectedTitle.set(content.day.title);
      this.selectedBlocks.set(content.blocks);
    } catch (error) {
      this.dayError.set(getSupabaseErrorMessage(error, 'No se ha podido cargar este día.'));
    } finally {
      this.dayLoading.set(false);
    }
  }

  closeDay(): void {
    this.selectedDay.set(null);
    this.selectedTitle.set(null);
    this.selectedBlocks.set([]);
    this.dayError.set(null);
  }

  onEscape(): void {
    if (this.selectedDay() !== null) this.closeDay();
  }

  async goToDay(direction: -1 | 1): Promise<void> {
    const current = this.selectedDay();
    if (!current) return;

    const next = current + direction;
    if (next < 1 || next > 24) return;
    await this.openDay(next);
  }

  togglePreviewAll(): void {
    this.previewAll.update((value) => !value);
  }

  formatServerDate(value: string | null): string {
    if (!value) return 'no disponible';
    const date = new Date(`${value}T12:00:00`);
    if (Number.isNaN(date.getTime())) return value;
    return new Intl.DateTimeFormat('es-ES', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
  }

  retry(): void {
    void this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);

    try {
      await this.admin.load();

      if (!this.admin.calendar()) {
        this.error.set(this.admin.error() ?? 'No se ha podido cargar tu calendario.');
        return;
      }

      const today = await this.admin.getMadridToday();
      this.today.set(today);
    } catch (error) {
      this.error.set(getSupabaseErrorMessage(error, 'No se ha podido cargar la vista previa.'));
    } finally {
      this.loading.set(false);
    }
  }
}
