import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { IonContent, IonIcon, IonSpinner } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  alertCircleOutline,
  checkmarkCircleOutline,
  chevronBackOutline,
  chevronForwardOutline,
  closeOutline,
  giftOutline,
  lockClosedOutline,
  logOutOutline,
  snowOutline,
  sparklesOutline,
} from 'ionicons/icons';

import { AuthService } from '../../../core/auth.service';
import { formatServerDateTime } from '../../../core/calendar-date';
import { getSupabaseErrorMessage } from '../../../core/errors';
import type { DayBlock } from '../../../core/models';
import { UserCalendarService } from '../../../core/user-calendar.service';
import { ChristmasSceneComponent } from '../../../shared/christmas-scene/christmas-scene.component';
import { DayContentViewerComponent } from '../../../shared/day-content-viewer/day-content-viewer.component';
import { WelcomePosterComponent } from '../../../shared/welcome-poster/welcome-poster.component';

@Component({
  selector: 'app-user-calendar',
  templateUrl: './calendar.page.html',
  styleUrl: './calendar.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IonContent,
    IonIcon,
    IonSpinner,
    ChristmasSceneComponent,
    DayContentViewerComponent,
    WelcomePosterComponent,
  ],
  host: {
    '(document:keydown.escape)': 'onEscape()',
  },
})
export class CalendarPage {
  readonly auth = inject(AuthService);
  readonly user = inject(UserCalendarService);

  private readonly router = inject(Router);

  readonly selectedDay = signal<number | null>(null);
  readonly selectedTitle = signal<string | null>(null);
  readonly selectedBlocks = signal<DayBlock[]>([]);
  readonly dayLoading = signal(false);
  readonly dayError = signal<string | null>(null);
  readonly welcomeSaving = signal(false);
  readonly welcomeError = signal<string | null>(null);

  readonly canGoPrev = computed(() => (this.selectedDay() ?? 1) > 1);
  readonly canGoNext = computed(() => {
    const current = this.selectedDay();
    if (!current || current >= 24) return false;
    return this.user.days().find((day) => day.dayNumber === current + 1)?.unlocked ?? false;
  });

  constructor() {
    addIcons({
      alertCircleOutline,
      checkmarkCircleOutline,
      chevronBackOutline,
      chevronForwardOutline,
      closeOutline,
      giftOutline,
      lockClosedOutline,
      logOutOutline,
      snowOutline,
      sparklesOutline,
    });

    void this.user.load();
  }

  serverTimeLabel(value: string | null): string {
    return formatServerDateTime(value);
  }

  async openDay(dayNumber: number): Promise<void> {
    const summary = this.user.days().find((day) => day.dayNumber === dayNumber);
    if (!summary?.unlocked || this.dayLoading()) return;

    this.selectedDay.set(dayNumber);
    this.selectedTitle.set(null);
    this.selectedBlocks.set([]);
    this.dayError.set(null);
    this.dayLoading.set(true);

    try {
      const content = await this.user.loadDay(dayNumber);
      this.selectedTitle.set(content.day.title);
      this.selectedBlocks.set(content.blocks);
    } catch (error) {
      this.dayError.set(getSupabaseErrorMessage(error, 'No se ha podido abrir este día.'));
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
    const summary = this.user.days().find((day) => day.dayNumber === next);
    if (!summary?.unlocked) return;

    await this.openDay(next);
  }

  async markWelcomeSeen(): Promise<void> {
    if (this.welcomeSaving()) return;

    this.welcomeError.set(null);
    this.welcomeSaving.set(true);

    try {
      await this.user.markWelcomeSeen();
    } catch (error) {
      this.welcomeError.set(getSupabaseErrorMessage(error, 'No se ha podido guardar que ya has visto el cartel.'));
    } finally {
      this.welcomeSaving.set(false);
    }
  }

  retry(): void {
    void this.user.load(true);
  }

  async logout(): Promise<void> {
    this.user.reset();
    await this.auth.logout();
    await this.router.navigateByUrl('/');
  }
}
