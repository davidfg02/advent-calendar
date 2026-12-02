import { Injectable, computed, inject, signal } from '@angular/core';

import { AuthService } from './auth.service';
import { AppError, getSupabaseErrorMessage } from './errors';
import { MediaService, type MediaKind } from './media.service';
import type { Calendar, CalendarDay, CalendarMemberSummary, DayBlock, DayBlockInput, DayContent } from './models';
import { supabase } from './supabase';

interface BlockSummaryRow {
  day_number: number;
  type: string;
  media_path: string | null;
}

export interface DaySummary {
  day: CalendarDay;
  blockCount: number;
  mediaCount: number;
  textCount: number;
  firstMediaPath: string | null;
  hasContent: boolean;
}

@Injectable({ providedIn: 'root' })
export class AdminCalendarService {
  private readonly auth = inject(AuthService);
  private readonly media = inject(MediaService);

  private readonly calendarSignal = signal<Calendar | null>(null);
  private readonly daysSignal = signal<CalendarDay[]>([]);
  private readonly blockRowsSignal = signal<BlockSummaryRow[]>([]);
  private readonly membersSignal = signal<CalendarMemberSummary[]>([]);
  private readonly loadingSignal = signal(false);
  private readonly membersLoadingSignal = signal(false);
  private readonly errorSignal = signal<string | null>(null);

  private loadPromise: Promise<void> | null = null;

  readonly calendar = this.calendarSignal.asReadonly();
  readonly days = this.daysSignal.asReadonly();
  readonly members = this.membersSignal.asReadonly();
  readonly loading = this.loadingSignal.asReadonly();
  readonly membersLoading = this.membersLoadingSignal.asReadonly();
  readonly error = this.errorSignal.asReadonly();

  readonly daySummaries = computed<DaySummary[]>(() => {
    const counts = new Map<
      number,
      { blockCount: number; mediaCount: number; textCount: number; firstMediaPath: string | null }
    >();

    for (const row of this.blockRowsSignal()) {
      const entry = counts.get(row.day_number) ?? {
        blockCount: 0,
        mediaCount: 0,
        textCount: 0,
        firstMediaPath: null,
      };

      entry.blockCount += 1;
      if (row.type === 'text') entry.textCount += 1;
      if (row.type === 'image' || row.type === 'video') {
        entry.mediaCount += 1;
        if (!entry.firstMediaPath && row.media_path) entry.firstMediaPath = row.media_path;
      }

      counts.set(row.day_number, entry);
    }

    return this.daysSignal().map((day) => {
      const entry = counts.get(day.day_number);
      return {
        day,
        blockCount: entry?.blockCount ?? 0,
        mediaCount: entry?.mediaCount ?? 0,
        textCount: entry?.textCount ?? 0,
        firstMediaPath: entry?.firstMediaPath ?? null,
        hasContent: (entry?.blockCount ?? 0) > 0,
      };
    });
  });

  readonly readyDayCount = computed(() => this.daySummaries().filter((summary) => summary.hasContent).length);
  readonly totalBlockCount = computed(() => this.blockRowsSignal().length);
  readonly memberCount = computed(() => this.membersSignal().length);
  readonly progress = computed(() => Math.round((this.readyDayCount() / 24) * 100));

  load(force = false): Promise<void> {
    if (!force && this.calendarSignal() && this.daysSignal().length === 24) {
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
    this.blockRowsSignal.set([]);
    this.membersSignal.set([]);
    this.errorSignal.set(null);
    this.loadingSignal.set(false);
    this.membersLoadingSignal.set(false);
    this.loadPromise = null;
  }

  async loadMembers(): Promise<void> {
    this.membersLoadingSignal.set(true);
    try {
      const { data, error } = await supabase.rpc('get_calendar_members');
      if (error) throw error;
      this.membersSignal.set((data ?? []) as CalendarMemberSummary[]);
    } catch (error) {
      console.error('No se han podido cargar los usuarios conectados', error);
    } finally {
      this.membersLoadingSignal.set(false);
    }
  }

  async saveWelcome(input: { title: string; message: string; signature: string }): Promise<void> {
    const calendar = await this.requireCalendar();
    const title = input.title.trim();
    const message = input.message.trim();

    if (!title) throw new AppError('El título del cartel no puede estar vacío.');
    if (!message) throw new AppError('El mensaje de bienvenida no puede estar vacío.');

    const { data, error } = await supabase
      .from('calendars')
      .update({
        welcome_title: title,
        welcome_message: message,
        welcome_signature: input.signature.trim() || null,
      })
      .eq('id', calendar.id)
      .select('*')
      .single();

    if (error) {
      throw new AppError(getSupabaseErrorMessage(error, 'No se ha podido guardar el cartel. Inténtalo de nuevo.'));
    }

    this.calendarSignal.set(data as Calendar);
  }

  async saveSettings(input: { title: string; year: number }): Promise<void> {
    const calendar = await this.requireCalendar();
    const title = input.title.trim();
    const year = Math.trunc(input.year);

    if (!title) throw new AppError('El nombre del calendario no puede estar vacío.');
    if (!Number.isFinite(year) || year < 2024 || year > 2100) {
      throw new AppError('El año debe estar entre 2024 y 2100.');
    }

    const { data, error } = await supabase
      .from('calendars')
      .update({ title, year })
      .eq('id', calendar.id)
      .select('*')
      .single();

    if (error) {
      throw new AppError(getSupabaseErrorMessage(error, 'No se han podido guardar los ajustes. Inténtalo de nuevo.'));
    }

    this.calendarSignal.set(data as Calendar);
  }

  async regenerateCode(): Promise<string> {
    await this.requireCalendar();

    const { data, error } = await supabase.rpc('regenerate_connection_code');
    if (error) {
      throw new AppError(getSupabaseErrorMessage(error, 'No se ha podido generar un código nuevo.'));
    }

    const code = typeof data === 'string' ? data : null;
    if (!code) throw new AppError('No se ha podido generar un código nuevo.');

    this.calendarSignal.update((calendar) => (calendar ? { ...calendar, connection_code: code } : calendar));
    return code;
  }

  async loadDay(dayNumber: number): Promise<DayContent> {
    const calendar = await this.requireCalendar();
    if (dayNumber < 1 || dayNumber > 24) throw new AppError('El día debe estar entre 1 y 24.');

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
      throw new AppError(getSupabaseErrorMessage(dayResult.error, 'No se ha podido cargar el día.'));
    }
    if (blocksResult.error) {
      throw new AppError(getSupabaseErrorMessage(blocksResult.error, 'No se ha podido cargar el contenido del día.'));
    }

    const day =
      (dayResult.data as CalendarDay | null) ??
      ({ calendar_id: calendar.id, day_number: dayNumber, title: null } satisfies CalendarDay);

    return { day, blocks: (blocksResult.data ?? []) as DayBlock[] };
  }

  async saveDay(dayNumber: number, title: string, blocks: DayBlockInput[], cleanupPaths: string[] = []): Promise<void> {
    const calendar = await this.requireCalendar();
    if (dayNumber < 1 || dayNumber > 24) throw new AppError('El día debe estar entre 1 y 24.');

    const { error: titleError } = await supabase
      .from('calendar_days')
      .update({ title: title.trim() || null })
      .eq('calendar_id', calendar.id)
      .eq('day_number', dayNumber);

    if (titleError) {
      throw new AppError(getSupabaseErrorMessage(titleError, 'No se ha podido guardar el título del día.'));
    }

    const { data: existingData, error: existingError } = await supabase
      .from('day_blocks')
      .select('id, media_path')
      .eq('calendar_id', calendar.id)
      .eq('day_number', dayNumber);

    if (existingError) {
      throw new AppError(getSupabaseErrorMessage(existingError, 'No se ha podido preparar el guardado del día.'));
    }

    const existing = (existingData ?? []) as { id: string; media_path: string | null }[];
    const localById = new Map(blocks.map((block) => [block.id, block]));
    const removed = existing.filter((row) => !localById.has(row.id));
    const pathsToDelete = new Set<string>();

    for (const row of existing) {
      const local = localById.get(row.id);
      if (row.media_path && (!local || local.media_path !== row.media_path)) {
        pathsToDelete.add(row.media_path);
      }
    }

    if (blocks.length > 0) {
      const rows = blocks.map((block, index) => ({
        id: block.id,
        calendar_id: calendar.id,
        day_number: dayNumber,
        position: index,
        type: block.type,
        text_content: block.type === 'text' ? (block.text_content ?? '').trim() : null,
        media_path: block.type === 'image' || block.type === 'video' ? block.media_path : null,
        youtube_url: block.type === 'youtube' ? (block.youtube_url ?? '').trim() : null,
        caption: (block.caption ?? '').trim() || null,
      }));

      const { error: blocksError } = await supabase.from('day_blocks').upsert(rows, { onConflict: 'id' });

      if (blocksError) {
        throw new AppError(getSupabaseErrorMessage(blocksError, 'No se han podido guardar los bloques del día.'));
      }
    }

    if (removed.length > 0) {
      const { error: deleteError } = await supabase
        .from('day_blocks')
        .delete()
        .in(
          'id',
          removed.map((row) => row.id),
        );

      if (deleteError) {
        throw new AppError(getSupabaseErrorMessage(deleteError, 'No se han podido eliminar los bloques retirados.'));
      }
    }

    const cleanup = [...pathsToDelete, ...cleanupPaths];
    if (cleanup.length > 0) await this.media.remove(cleanup);

    await this.refreshSummary();
  }

  async uploadDayMedia(dayNumber: number, file: File, kind: MediaKind): Promise<string> {
    const calendar = await this.requireCalendar();
    if (dayNumber < 1 || dayNumber > 24) throw new AppError('El día debe estar entre 1 y 24.');
    return this.media.upload(calendar.id, dayNumber, file, kind);
  }

  async signedMediaUrl(path: string): Promise<string | null> {
    return this.media.createSignedUrl(path);
  }

  async getMadridToday(): Promise<string | null> {
    const { data, error } = await supabase.rpc('madrid_today');
    if (error) {
      console.error('No se ha podido consultar la fecha del servidor', error);
      return null;
    }
    return typeof data === 'string' ? data : null;
  }

  private async doLoad(): Promise<void> {
    this.loadingSignal.set(true);
    this.errorSignal.set(null);

    try {
      await this.auth.init();
      const userId = this.auth.user()?.id;
      if (!userId) throw new AppError('Tu sesión ha caducado. Vuelve a iniciar sesión.');

      const { data, error } = await supabase.from('calendars').select('*').eq('admin_id', userId).maybeSingle();

      if (error) {
        throw new AppError(getSupabaseErrorMessage(error, 'No se ha podido cargar tu calendario.'));
      }
      if (!data) {
        throw new AppError('No se ha encontrado tu calendario. Vuelve a iniciar sesión o contacta con soporte.');
      }

      const calendar = data as Calendar;
      this.calendarSignal.set(calendar);

      const [daysResult, blocksResult] = await Promise.all([
        supabase.from('calendar_days').select('*').eq('calendar_id', calendar.id).order('day_number'),
        supabase.from('day_blocks').select('day_number, type, media_path').eq('calendar_id', calendar.id),
      ]);

      if (daysResult.error) {
        throw new AppError(
          getSupabaseErrorMessage(daysResult.error, 'No se han podido cargar los días del calendario.'),
        );
      }
      if (blocksResult.error) {
        throw new AppError(
          getSupabaseErrorMessage(blocksResult.error, 'No se ha podido cargar el contenido del calendario.'),
        );
      }

      this.daysSignal.set(this.normalizeDays(calendar.id, (daysResult.data ?? []) as CalendarDay[]));
      this.blockRowsSignal.set((blocksResult.data ?? []) as BlockSummaryRow[]);
      // La lista de usuarios no debe bloquear la navegación al editor ni a la vista previa.
      void this.loadMembers();
    } catch (error) {
      console.error('Error cargando el panel de administración', error);
      this.errorSignal.set(getSupabaseErrorMessage(error, 'No se ha podido cargar tu calendario. Inténtalo de nuevo.'));
    } finally {
      this.loadingSignal.set(false);
    }
  }

  private async refreshSummary(): Promise<void> {
    const calendar = this.calendarSignal();
    if (!calendar) return;

    const [daysResult, blocksResult] = await Promise.all([
      supabase.from('calendar_days').select('*').eq('calendar_id', calendar.id).order('day_number'),
      supabase.from('day_blocks').select('day_number, type, media_path').eq('calendar_id', calendar.id),
    ]);

    if (daysResult.error) {
      console.error('No se han podido refrescar los días', daysResult.error);
    } else {
      this.daysSignal.set(this.normalizeDays(calendar.id, (daysResult.data ?? []) as CalendarDay[]));
    }

    if (blocksResult.error) {
      console.error('No se ha podido refrescar el contenido', blocksResult.error);
    } else {
      this.blockRowsSignal.set((blocksResult.data ?? []) as BlockSummaryRow[]);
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

  private normalizeDays(calendarId: string, rows: CalendarDay[]): CalendarDay[] {
    const byNumber = new Map(rows.map((row) => [row.day_number, row]));
    return Array.from({ length: 24 }, (_, index) => {
      const dayNumber = index + 1;
      return (
        byNumber.get(dayNumber) ?? {
          calendar_id: calendarId,
          day_number: dayNumber,
          title: null,
        }
      );
    });
  }
}
