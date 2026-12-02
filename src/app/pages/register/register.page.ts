import type { OnInit } from '@angular/core';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonContent, IonIcon, IonSpinner } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { arrowBackOutline, eyeOffOutline, eyeOutline, sparklesOutline } from 'ionicons/icons';

import { AuthService } from '../../core/auth.service';
import { getSupabaseErrorMessage } from '../../core/errors';
import type { UserRole } from '../../core/models';
import { ChristmasSceneComponent } from '../../shared/christmas-scene/christmas-scene.component';

@Component({
  selector: 'app-register',
  templateUrl: './register.page.html',
  styleUrl: './register.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonContent, IonIcon, IonSpinner, RouterLink, ChristmasSceneComponent],
})
export class RegisterPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly rol = input<string>();

  readonly displayName = signal('');
  readonly email = signal('');
  readonly password = signal('');
  readonly selectedRole = signal<UserRole>('user');
  readonly showPassword = signal(false);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly confirmationSent = signal(false);

  readonly roleFromQuery = computed<UserRole>(() => (this.rol() === 'admin' ? 'admin' : 'user'));
  readonly isAdmin = computed(() => this.selectedRole() === 'admin');

  constructor() {
    addIcons({ arrowBackOutline, eyeOffOutline, eyeOutline, sparklesOutline });
  }

  ngOnInit(): void {
    this.selectedRole.set(this.roleFromQuery());
  }

  setRole(role: UserRole): void {
    this.selectedRole.set(role);
  }

  onNameInput(event: Event): void {
    this.displayName.set((event.target as HTMLInputElement).value);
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

    const name = this.displayName().trim();
    const email = this.email().trim();
    const password = this.password();

    if (!name) {
      this.error.set('Escribe tu nombre para continuar.');
      return;
    }
    if (!email) {
      this.error.set('Escribe tu correo electrónico.');
      return;
    }
    if (password.length < 6) {
      this.error.set('La contraseña debe tener al menos 6 caracteres.');
      return;
    }

    this.loading.set(true);
    try {
      const result = await this.auth.register(email, password, name, this.selectedRole());
      if (result.needsEmailConfirmation) {
        this.confirmationSent.set(true);
        return;
      }
      const destination = await this.auth.getDefaultRoute();
      await this.router.navigateByUrl(destination);
    } catch (err) {
      this.error.set(getSupabaseErrorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }
}
