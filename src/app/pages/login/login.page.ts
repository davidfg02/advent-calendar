import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonContent, IonIcon, IonSpinner } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { arrowBackOutline, eyeOffOutline, eyeOutline, logInOutline } from 'ionicons/icons';

import { AuthService } from '../../core/auth.service';
import { getSupabaseErrorMessage } from '../../core/errors';
import { ChristmasSceneComponent } from '../../shared/christmas-scene/christmas-scene.component';

@Component({
  selector: 'app-login',
  templateUrl: './login.page.html',
  styleUrl: './login.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonContent, IonIcon, IonSpinner, RouterLink, ChristmasSceneComponent],
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly email = signal('');
  readonly password = signal('');
  readonly showPassword = signal(false);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  constructor() {
    addIcons({ arrowBackOutline, eyeOffOutline, eyeOutline, logInOutline });
  }

  onEmailInput(event: Event): void {
    this.email.set((event.target as HTMLInputElement).value);
  }

  onPasswordInput(event: Event): void {
    this.password.set((event.target as HTMLInputElement).value);
  }

  togglePassword(): void {
    this.showPassword.update((v) => !v);
  }

  async submit(event: Event): Promise<void> {
    event.preventDefault();
    this.error.set(null);

    const email = this.email().trim();
    const password = this.password();

    if (!email) {
      this.error.set('Escribe tu correo electrónico.');
      return;
    }
    if (!password) {
      this.error.set('Escribe tu contraseña.');
      return;
    }

    this.loading.set(true);
    try {
      await this.auth.login(email, password);
      const destination = await this.auth.getDefaultRoute();
      await this.router.navigateByUrl(destination);
    } catch (err) {
      this.error.set(getSupabaseErrorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }
}
