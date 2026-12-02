import { Injectable, computed, signal } from '@angular/core';
import type { Session, User } from '@supabase/supabase-js';

import { environment } from '../../environments/environment';

import { AppError, getSupabaseErrorMessage } from './errors';
import type { Profile, UserRole } from './models';
import { supabase } from './supabase';

export interface RegisterResult {
  needsEmailConfirmation: boolean;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly sessionSignal = signal<Session | null>(null);
  private readonly profileSignal = signal<Profile | null>(null);
  private readonly readySignal = signal(false);
  private readonly membershipCalendarIdSignal = signal<string | null>(null);

  readonly session = this.sessionSignal.asReadonly();
  readonly profile = this.profileSignal.asReadonly();
  readonly ready = this.readySignal.asReadonly();
  readonly membershipCalendarId = this.membershipCalendarIdSignal.asReadonly();

  readonly user = computed<User | null>(() => this.sessionSignal()?.user ?? null);
  readonly isLoggedIn = computed(() => this.sessionSignal() !== null);
  readonly role = computed<UserRole | null>(() => this.profileSignal()?.role ?? null);
  readonly isAdmin = computed(() => this.profileSignal()?.role === 'admin');
  readonly isUser = computed(() => this.profileSignal()?.role === 'user');

  private initPromise: Promise<void> | null = null;

  constructor() {
    void this.init();
    supabase.auth.onAuthStateChange((_event, session) => {
      this.sessionSignal.set(session);
      if (session?.user) {
        void this.loadProfileAndMembership(session.user.id);
      } else {
        this.profileSignal.set(null);
        this.membershipCalendarIdSignal.set(null);
        this.readySignal.set(true);
      }
    });
  }

  init(): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = this.doInit();
    return this.initPromise;
  }

  private async doInit(): Promise<void> {
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;
      this.sessionSignal.set(data.session);
      if (data.session?.user) {
        await this.loadProfileAndMembership(data.session.user.id);
      }
    } catch {
      this.sessionSignal.set(null);
      this.profileSignal.set(null);
      this.membershipCalendarIdSignal.set(null);
    } finally {
      this.readySignal.set(true);
    }
  }

  async register(email: string, password: string, displayName: string, role: UserRole): Promise<RegisterResult> {
    this.assertConfigured();
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: {
          role,
          display_name: displayName.trim(),
        },
      },
    });
    if (error) throw new AppError(getSupabaseErrorMessage(error));

    if (data.session?.user) {
      this.sessionSignal.set(data.session);
      await this.loadProfileAndMembership(data.session.user.id);
      return { needsEmailConfirmation: false };
    }

    return { needsEmailConfirmation: true };
  }

  async login(email: string, password: string): Promise<void> {
    this.assertConfigured();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw new AppError(getSupabaseErrorMessage(error));

    this.sessionSignal.set(data.session);
    if (data.user) {
      await this.loadProfileAndMembership(data.user.id);
    }
  }

  async logout(): Promise<void> {
    const { error } = await supabase.auth.signOut();
    if (error) throw new AppError(getSupabaseErrorMessage(error));
    this.sessionSignal.set(null);
    this.profileSignal.set(null);
    this.membershipCalendarIdSignal.set(null);
  }

  async refreshProfile(): Promise<void> {
    const userId = this.sessionSignal()?.user.id;
    if (!userId) return;
    await this.loadProfileAndMembership(userId);
  }

  private async loadProfileAndMembership(userId: string): Promise<void> {
    const [profileResult, memberResult] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
      supabase.from('calendar_members').select('calendar_id').eq('user_id', userId).maybeSingle(),
    ]);

    if (profileResult.error) {
      console.error('Error cargando perfil', profileResult.error);
      this.profileSignal.set(null);
    } else {
      this.profileSignal.set((profileResult.data as Profile | null) ?? null);
    }

    if (memberResult.error) {
      console.error('Error cargando membresía', memberResult.error);
      this.membershipCalendarIdSignal.set(null);
    } else {
      const row = memberResult.data as { calendar_id: string } | null;
      this.membershipCalendarIdSignal.set(row?.calendar_id ?? null);
    }

    this.readySignal.set(true);
  }

  async getDefaultRoute(): Promise<string> {
    await this.init();
    const profile = this.profileSignal();
    if (!profile) return '/';

    if (profile.role === 'admin') return '/admin';
    if (profile.role === 'user') {
      const memberCalendarId = this.membershipCalendarIdSignal();
      return memberCalendarId ? '/calendario' : '/unirse';
    }
    return '/';
  }

  private assertConfigured(): void {
    if (!environment.supabaseUrl || !environment.supabaseAnonKey) {
      throw new AppError('Falta configurar Supabase. Añade SUPABASE_URL y SUPABASE_ANON_KEY en tu archivo .env.');
    }
  }
}
