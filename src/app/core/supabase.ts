import { createClient } from '@supabase/supabase-js';

import { environment } from '../../environments/environment';

const missingConfig = !environment.supabaseUrl || !environment.supabaseAnonKey;
const url = environment.supabaseUrl || 'https://placeholder.supabase.co';
const anonKey = environment.supabaseAnonKey || 'placeholder-anon-key';

if (missingConfig) {
  console.error('[Supabase] Faltan SUPABASE_URL / SUPABASE_ANON_KEY. Revisa tu .env y reinicia el servidor.');
}

export const supabase = createClient(url, anonKey);
