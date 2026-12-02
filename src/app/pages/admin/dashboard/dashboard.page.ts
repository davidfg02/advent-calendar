import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonContent, IonIcon, IonSpinner } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  alertCircleOutline,
  arrowForwardOutline,
  calendarOutline,
  checkmarkCircleOutline,
  copyOutline,
  eyeOutline,
  keyOutline,
  logOutOutline,
  peopleOutline,
  refreshOutline,
  settingsOutline,
  shareSocialOutline,
  sparklesOutline,
} from 'ionicons/icons';

import { AdminCalendarService } from '../../../core/admin-calendar.service';
import { AuthService } from '../../../core/auth.service';
import { getSupabaseErrorMessage } from '../../../core/errors';
import type { CalendarMemberSummary } from '../../../core/models';
import { ChristmasSceneComponent } from '../../../shared/christmas-scene/christmas-scene.component';
import { WelcomePosterComponent } from '../../../shared/welcome-poster/welcome-poster.component';

type AdminTab = 'days' | 'welcome' | 'connection' | 'settings';

@Component({
  selector: 'app-admin-dashboard',
  templateUrl: './dashboard.page.html',
  styleUrl: './dashboard.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonContent, IonIcon, IonSpinner, RouterLink, ChristmasSceneComponent, WelcomePosterComponent],
})
export class DashboardPage {
  readonly auth = inject(AuthService);
  readonly admin = inject(AdminCalendarService);

  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly tab = signal<AdminTab>('days');
  readonly welcomeTitle = signal('');
  readonly welcomeMessage = signal('');
  readonly welcomeSignature = signal('');
  readonly settingsTitle = signal('');
  readonly settingsYear = signal(new Date().getFullYear());
  readonly welcomeSaving = signal(false);
  readonly settingsSaving = signal(false);
  readonly codeWorking = signal(false);
  readonly codeCopied = signal(false);
  readonly shareMessage = signal<string | null>(null);
  readonly welcomeError = signal<string | null>(null);
  readonly setupError = signal<string | null>(null);
  readonly welcomeSuccess = signal<string | null>(null);
  readonly settingsSuccess = signal<string | null>(null);
  readonly confirmRegenerate = signal(false);

  readonly tabs: readonly { id: AdminTab; label: string; icon: string }[] = [
    { id: 'days', label: 'Días', icon: 'calendar-outline' },
    { id: 'welcome', label: 'Cartel', icon: 'sparkles-outline' },
    { id: 'connection', label: 'Conexión', icon: 'key-outline' },
    { id: 'settings', label: 'Ajustes', icon: 'settings-outline' },
  ];

  private formsInitialized = false;
  private copyTimer: ReturnType<typeof setTimeout> | null = null;
  private messageTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    addIcons({
      alertCircleOutline,
      arrowForwardOutline,
      calendarOutline,
      checkmarkCircleOutline,
      copyOutline,
      eyeOutline,
      keyOutline,
      logOutOutline,
      peopleOutline,
      refreshOutline,
      settingsOutline,
      shareSocialOutline,
      sparklesOutline,
    });

    void this.admin.load();

    effect(() => {
      const calendar = this.admin.calendar();
      if (!calendar || this.formsInitialized) return;

      this.welcomeTitle.set(calendar.welcome_title);
      this.welcomeMessage.set(calendar.welcome_message);
      this.welcomeSignature.set(calendar.welcome_signature ?? '');
      this.settingsTitle.set(calendar.title);
      this.settingsYear.set(calendar.year);
      this.formsInitialized = true;
    });

    this.destroyRef.onDestroy(() => {
      if (this.copyTimer) clearTimeout(this.copyTimer);
      if (this.messageTimer) clearTimeout(this.messageTimer);
    });
  }

  setTab(tab: AdminTab): void {
    this.tab.set(tab);
    this.shareMessage.set(null);
    this.welcomeError.set(null);
    this.setupError.set(null);
    this.welcomeSuccess.set(null);
    this.settingsSuccess.set(null);
  }

  readValue(event: Event): string {
    return (event.target as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).value;
  }

  onWelcomeTitleInput(event: Event): void {
    this.welcomeTitle.set(this.readValue(event));
    this.welcomeError.set(null);
    this.welcomeSuccess.set(null);
  }

  onWelcomeMessageInput(event: Event): void {
    this.welcomeMessage.set(this.readValue(event));
    this.welcomeError.set(null);
    this.welcomeSuccess.set(null);
  }

  onWelcomeSignatureInput(event: Event): void {
    this.welcomeSignature.set(this.readValue(event));
    this.welcomeError.set(null);
    this.welcomeSuccess.set(null);
  }

  onSettingsTitleInput(event: Event): void {
    this.settingsTitle.set(this.readValue(event));
    this.setupError.set(null);
    this.settingsSuccess.set(null);
  }

  onYearInput(event: Event): void {
    const value = Number(this.readValue(event));
    if (Number.isFinite(value)) this.settingsYear.set(value);
    this.setupError.set(null);
    this.settingsSuccess.set(null);
  }

  async saveWelcome(event: Event): Promise<void> {
    event.preventDefault();
    if (this.welcomeSaving()) return;

    this.welcomeError.set(null);
    this.welcomeSuccess.set(null);
    this.welcomeSaving.set(true);

    try {
      await this.admin.saveWelcome({
        title: this.welcomeTitle(),
        message: this.welcomeMessage(),
        signature: this.welcomeSignature(),
      });
      this.welcomeSuccess.set('Cartel guardado. Tus usuarios ya podrán verlo.');
    } catch (error) {
      this.welcomeError.set(getSupabaseErrorMessage(error));
    } finally {
      this.welcomeSaving.set(false);
    }
  }

  async saveSettings(event: Event): Promise<void> {
    event.preventDefault();
    if (this.settingsSaving()) return;

    this.setupError.set(null);
    this.settingsSuccess.set(null);
    this.settingsSaving.set(true);

    try {
      await this.admin.saveSettings({ title: this.settingsTitle(), year: this.settingsYear() });
      this.settingsSuccess.set('Ajustes guardados correctamente.');
    } catch (error) {
      this.setupError.set(getSupabaseErrorMessage(error));
    } finally {
      this.settingsSaving.set(false);
    }
  }

  async copyCode(): Promise<void> {
    const code = this.admin.calendar()?.connection_code;
    if (!code) return;

    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard no disponible');
      await navigator.clipboard.writeText(code);
      this.codeCopied.set(true);
      if (this.copyTimer) clearTimeout(this.copyTimer);
      this.copyTimer = setTimeout(() => this.codeCopied.set(false), 2200);
    } catch {
      this.setShareMessage('No se ha podido copiar. Selecciona el código manualmente.');
    }
  }

  async shareCode(): Promise<void> {
    const calendar = this.admin.calendar();
    if (!calendar) return;

    const shareText = `Únete a mi calendario de adviento con el código ${calendar.connection_code}. Entra en ${window.location.origin}/unirse`;

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: calendar.title, text: shareText });
        return;
      } catch (error) {
        if ((error as DOMException | null)?.name === 'AbortError') return;
      }
    }

    await this.copyCode();
    this.setShareMessage('Código copiado. Ya puedes compartirlo donde quieras.');
  }

  async regenerateCode(): Promise<void> {
    if (!this.confirmRegenerate()) {
      this.confirmRegenerate.set(true);
      return;
    }

    this.confirmRegenerate.set(false);
    this.codeWorking.set(true);
    this.shareMessage.set(null);

    try {
      const code = await this.admin.regenerateCode();
      this.setShareMessage(`Nuevo código generado: ${code}`);
    } catch (error) {
      this.setShareMessage(getSupabaseErrorMessage(error));
    } finally {
      this.codeWorking.set(false);
    }
  }

  cancelRegenerate(): void {
    this.confirmRegenerate.set(false);
  }

  async refreshMembers(): Promise<void> {
    await this.admin.loadMembers();
  }

  blockLabel(count: number): string {
    return count === 1 ? '1 bloque' : `${count} bloques`;
  }

  memberName(member: CalendarMemberSummary): string {
    return member.display_name?.trim() || 'Sin nombre';
  }

  memberInitial(member: CalendarMemberSummary): string {
    return this.memberName(member).charAt(0).toUpperCase();
  }

  openedPercent(member: CalendarMemberSummary): number {
    return Math.round((member.opened_days / 24) * 100);
  }

  formatDate(value: string | null | undefined): string {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('es-ES', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
  }

  retry(): void {
    void this.admin.load(true);
  }

  async logout(): Promise<void> {
    this.admin.reset();
    await this.auth.logout();
    await this.router.navigateByUrl('/');
  }

  private setShareMessage(message: string): void {
    this.shareMessage.set(message);
    if (this.messageTimer) clearTimeout(this.messageTimer);
    this.messageTimer = setTimeout(() => this.shareMessage.set(null), 4200);
  }
}
