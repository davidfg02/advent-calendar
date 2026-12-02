import { Injectable, computed, inject, signal } from '@angular/core';

import { AuthService } from './auth.service';
import { isDayUnlocked } from './calendar-date';
import { AppError, getSupabaseErrorMessage } from './errors';
import type { Calendar, CalendarDay, CalendarMember, DayBlock, DayContent } from './models';
import { supabase } from './supabase';

interface BlockSummaryRow {
  day_number: number;
}

interface DayOpenRow {
  day_number: number;
}

export interface UserDaySummary {
  dayNumber: number;
  title: string | null;
  hasContent: boolean;
  unlocked: boolean;
  opened: boolean;
}

@Injectable({ providedIn: 'root' })
export class UserCalendarService {
  private readonly auth = inject(AuthService);

  private readonly calendarSignal = signal<Calendar | null>(null);
  private readonly daysSignal = signal<UserDaySummary[]>([]);
  private readonly membersSignal = signal<CalendarMember | null>(null);
  private readonly todaySignal = signal<string | null>(null);
  private readonly serverTimeSignal = signal<string | null>(null);
  private readonly welcomeSeenSignal = signal(false);
  private readonly loadingSignal = signal(false);
  private readonly errorSignal = signal<string | null>(null);

  private loadPromise: Promise<void> | null = null;

  readonly calendar = this.calendarSignal.asReadonly();
  readonly days = this.daysSignal.asReadonly();
  readonly today = this.todaySignal.asReadonly();
  readonly serverTime = this.serverTimeSignal.asReadonly();
  readonly welcomeSeen = this.welcomeSeenSignal.asReadonly();
  readonly loading = this.loadingSignal.asReadonly();
  readonly error = this.errorSignal.asReadonly();

  readonly member = computed(() => this.membersSignal());
  readonly unlockedCount = computed(() => this.daysSignal().filter((day) => day.unlocked).length);
  readonly openedCount = computed(() => this.daysSignal().filter((day) => day.opened).length);
  readonly progress = computed(() => Math.round((this.openedCount() / 24) * 100));
  readonly nextUnlockDay = computed(() => this.daysSignal().find((day) => !day.unlocked) ?? null);
  readonly welcomePending = computed(() => this.calendarSignal() !== null && !this.welcomeSeenSignal());

  load(force = false): Promise<void> {
    if (!force && this.calendarSignal() && this.todaySignal()) {
      return Promise.resolve();
    }
    if (this.loadPromise) return this.loadPromise;

    this.loadPromise = this.doLoad().finally(() => {
      this.loadPromise = null;
    });
    return this.loadPromise;
  }

  reset(): void {
    this.calendarSignal.set(null);
    this.daysSignal.set([]);
    this.membersSignal.set(null);
    this.todaySignal.set(null);
    this.serverTimeSignal.set(null);
    this.welcomeSeenSignal.set(false);
    this.loadingSignal.set(false);
    this.errorSignal.set(null);
    this.loadPromise = null;
  }

  async loadDay(dayNumber: number): Promise<DayContent> {
    const calendar = await this.requireCalendar();
    const summary = this.daysSignal().find((day) => day.dayNumber === dayNumber);

    if (!summary?.unlocked) {
      throw new AppError('Ese día todavía no se ha desbloqueado. Vuelve cuando llegue su momento.');
    }

    const [dayResult, blocksResult] = await Promise.all([
      supabase
        .from('calendar_days')
        .select('*')
        .eq('calendar_id', calendar.id)
        .eq('day_number', dayNumber)
        .maybeSingle(),
      supabase
        .from('day_blocks')
        .select('*')
        .eq('calendar_id', calendar.id)
        .eq('day_number', dayNumber)
        .order('position'),
    ]);

    if (dayResult.error) {
      throw new AppError(getSupabaseErrorMessage(dayResult.error, 'No se ha podido cargar este día.'));
    }
    if (blocksResult.error) {
      throw new AppError(
        getSupabaseErrorMessage(blocksResult.error, 'No se ha podido cargar el contenido de este día.'),
      );
    }

    const day =
      (dayResult.data as CalendarDay | null) ??
      ({ calendar_id: calendar.id, day_number: dayNumber, title: null } satisfies CalendarDay);

    try {
      await this.recordOpen(calendar, dayNumber);
    } catch (error) {
      console.error('No se ha podido registrar la apertura del día', error);
    }

    return { day, blocks: (blocksResult.data ?? []) as DayBlock[] };
  }

  async markWelcomeSeen(): Promise<void> {
    if (!this.calendarSignal() || this.welcomeSeenSignal()) return;

    const { error } = await supabase.rpc('mark_welcome_seen');
    if (error) {
      throw new AppError(getSupabaseErrorMessage(error, 'No se ha podido guardar que ya has visto el cartel.'));
    }

    this.welcomeSeenSignal.set(true);
  }

  private async doLoad(): Promise<void> {
    this.loadingSignal.set(true);
    this.errorSignal.set(null);

    try {
      await this.auth.init();

      const userId = this.auth.user()?.id;
      const calendarId = this.auth.membershipCalendarId();
      if (!userId) throw new AppError('Tu sesión ha caducado. Vuelve a iniciar sesión.');
      if (!calendarId) {
        throw new AppError('Todavía no estás conectado a ningún calendario. Introduce tu código de invitación.');
      }

      const [calendarResult, daysResult, blocksResult, opensResult, memberResult, todayResult, serverTimeResult] =
        await Promise.all([
          supabase.from('calendars').select('*').eq('id', calendarId).maybeSingle(),
          supabase.from('calendar_days').select('*').eq('calendar_id', calendarId).order('day_number'),
          supabase.from('day_blocks').select('day_number').eq('calendar_id', calendarId),
          supabase.from('day_opens').select('day_number').eq('calendar_id', calendarId).eq('user_id', userId),
          supabase
            .from('calendar_members')
            .select('*')
            .eq('calendar_id', calendarId)
            .eq('user_id', userId)
            .maybeSingle(),
          supabase.rpc('madrid_today'),
          supabase.rpc('get_server_time'),
        ]);

      if (calendarResult.error) {
        throw new AppError(getSupabaseErrorMessage(calendarResult.error, 'No se ha podido cargar tu calendario.'));
      }
      if (!calendarResult.data) {
        throw new AppError('No se ha encontrado tu calendario. Vuelve a introducir el código de invitación.');
      }
      if (daysResult.error) {
        throw new AppError(getSupabaseErrorMessage(daysResult.error, 'No se han podido cargar las casillas.'));
      }
      if (blocksResult.error) {
        throw new AppError(getSupabaseErrorMessage(blocksResult.error, 'No se ha podido cargar el contenido.'));
      }
      if (opensResult.error) {
        throw new AppError(getSupabaseErrorMessage(opensResult.error, 'No se ha podido cargar tu progreso.'));
      }
      if (memberResult.error) {
        throw new AppError(getSupabaseErrorMessage(memberResult.error, 'No se ha podido cargar tu conexión.'));
      }
      if (todayResult.error) {
        throw new AppError(
          getSupabaseErrorMessage(todayResult.error, 'No se ha podido consultar la fecha del servidor.'),
        );
      }

      const calendar = calendarResult.data as Calendar;
      const today = typeof todayResult.data === 'string' ? todayResult.data : null;
      if (!today) throw new AppError('No se ha podido consultar la fecha del servidor.');

      const dayRows = (daysResult.data ?? []) as CalendarDay[];
      const dayRowsByNumber = new Map(dayRows.map((row) => [row.day_number, row]));
      const contentDays = new Set((blocksResult.data ?? []).map((row) => (row as BlockSummaryRow).day_number));
      const openDays = new Set((opensResult.data ?? []).map((row) => (row as DayOpenRow).day_number));
      const member = (memberResult.data as CalendarMember | null) ?? null;
      const seenAt = member?.welcome_seen_at ? new Date(member.welcome_seen_at).getTime() : Number.NaN;
      const updatedAt = new Date(calendar.welcome_updated_at).getTime();
      const welcomeSeen = Number.isFinite(seenAt) && Number.isFinite(updatedAt) && seenAt >= updatedAt;

      this.calendarSignal.set(calendar);
      this.todaySignal.set(today);
      this.serverTimeSignal.set(typeof serverTimeResult.data === 'string' ? serverTimeResult.data : null);
      this.membersSignal.set(member);
      this.welcomeSeenSignal.set(welcomeSeen);
      this.daysSignal.set(
        Array.from({ length: 24 }, (_, index) => {
          const dayNumber = index + 1;
          const row = dayRowsByNumber.get(dayNumber);
          return {
            dayNumber,
            title: row?.title ?? null,
            hasContent: contentDays.has(dayNumber),
            unlocked: isDayUnlocked(today, calendar.year, dayNumber),
            opened: openDays.has(dayNumber),
          };
        }),
      );
    } catch (error) {
      console.error('Error cargando el calendario del usuario', error);
      this.errorSignal.set(getSupabaseErrorMessage(error, 'No se ha podido cargar tu calendario. Inténtalo de nuevo.'));
    } finally {
      this.loadingSignal.set(false);
    }
  }

  private async requireCalendar(): Promise<Calendar> {
    if (!this.calendarSignal()) await this.load();

    const calendar = this.calendarSignal();
    if (!calendar) {
      throw new AppError(this.errorSignal() ?? 'No se ha encontrado tu calendario.');
    }
    return calendar;
  }

  private async recordOpen(calendar: Calendar, dayNumber: number): Promise<void> {
    if (this.daysSignal().find((day) => day.dayNumber === dayNumber)?.opened) return;

    const userId = this.auth.user()?.id;
    if (!userId) throw new AppError('Tu sesión ha caducado. Vuelve a iniciar sesión.');

    const { error } = await supabase.from('day_opens').insert({
      calendar_id: calendar.id,
      user_id: userId,
      day_number: dayNumber,
    });

    if (error && error.code !== '23505') {
      throw new AppError(getSupabaseErrorMessage(error, 'No se ha podido guardar que has abierto este día.'));
    }

    this.daysSignal.update((days) => days.map((day) => (day.dayNumber === dayNumber ? { ...day, opened: true } : day)));
  }
}
