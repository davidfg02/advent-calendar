import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { IonContent, IonIcon, IonSpinner } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircleOutline, arrowForwardOutline, keyOutline, logOutOutline, sparklesOutline } from 'ionicons/icons';

import { AuthService } from '../../../core/auth.service';
import { AppError, getSupabaseErrorMessage } from '../../../core/errors';
import { supabase } from '../../../core/supabase';
import { ChristmasSceneComponent } from '../../../shared/christmas-scene/christmas-scene.component';

@Component({
  selector: 'app-join',
  templateUrl: './join.page.html',
  styleUrl: './join.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonContent, IonIcon, IonSpinner, ChristmasSceneComponent],
})
export class JoinPage {
  readonly auth = inject(AuthService);

  private readonly router = inject(Router);

  readonly code = signal('');
  readonly submitting = signal(false);
  readonly error = signal<string | null>(null);

  constructor() {
    addIcons({
      alertCircleOutline,
      arrowForwardOutline,
      keyOutline,
      logOutOutline,
      sparklesOutline,
    });
  }

  onCodeInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const clean = input.value
      .toUpperCase()
      .replace(/[^ABCDEFGHJKLMNPQRSTUVWXYZ23456789]/g, '')
      .slice(0, 8);

    this.code.set(clean);
    if (input.value !== clean) input.value = clean;
    this.error.set(null);
  }

  async submit(event: Event): Promise<void> {
    event.preventDefault();
    if (this.submitting()) return;

    const code = this.code().trim();
    if (code.length !== 8) {
      this.error.set('El código tiene 8 caracteres. Revísalo y vuelve a intentarlo.');
      return;
    }

    this.submitting.set(true);
    this.error.set(null);

    try {
      const { data, error } = await supabase.rpc('join_calendar', { p_code: code });
      if (error) throw error;
      if (!data) throw new AppError('No se ha podido encontrar ese calendario.');

      await this.auth.refreshProfile();
      await this.router.navigateByUrl('/calendario');
    } catch (error) {
      this.error.set(getSupabaseErrorMessage(error, 'No se ha podido comprobar el código. Inténtalo de nuevo.'));
    } finally {
      this.submitting.set(false);
    }
  }

  async logout(): Promise<void> {
    await this.auth.logout();
    await this.router.navigateByUrl('/');
  }
}
