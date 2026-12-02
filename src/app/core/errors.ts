export class AppError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AppError';
  }
}

function hasMessage(error: unknown): error is { message: string; code?: string } {
  return (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof (error as { message: unknown }).message === 'string'
  );
}

const AUTH_MESSAGES: Record<string, string> = {
  'Invalid login credentials': 'El correo o la contraseña no son correctos.',
  'Email not confirmed': 'Aún no has confirmado tu correo. Revisa tu bandeja de entrada.',
  'User already registered': 'Ya existe una cuenta con ese correo.',
  'Password should be at least 6 characters': 'La contraseña debe tener al menos 6 caracteres.',
  'Signup requires a valid password': 'La contraseña debe tener al menos 6 caracteres.',
  'Unable to validate email address: invalid format': 'El correo electrónico no tiene un formato válido.',
  'Anonymous sign-ins are disabled': 'No se pudo iniciar sesión.',
};

const RPC_MESSAGES: Record<string, string> = {
  not_authenticated: 'Tu sesión ha caducado. Vuelve a iniciar sesión.',
  only_users_can_join: 'Solo los usuarios pueden unirse a un calendario con código.',
  invalid_code: 'Ese código no existe. Revísalo con quien te lo dio.',
  not_admin: 'No tienes permisos de administrador para hacer esto.',
};

export function getSupabaseErrorMessage(
  error: unknown,
  fallback = 'Ha ocurrido un error. Inténtalo de nuevo.',
): string {
  if (!error) return fallback;
  if (error instanceof AppError) return error.message;
  if (typeof error === 'string') return RPC_MESSAGES[error] ?? fallback;

  if (hasMessage(error)) {
    const msg = error.message.trim();
    if (AUTH_MESSAGES[msg]) return AUTH_MESSAGES[msg];

    const lower = msg.toLowerCase();
    if (lower.includes('invalid login credentials')) {
      return 'El correo o la contraseña no son correctos.';
    }
    if (lower.includes('user already registered') || lower.includes('already been registered')) {
      return 'Ya existe una cuenta con ese correo.';
    }
    if (lower.includes('password') && lower.includes('at least 6 characters')) {
      return 'La contraseña debe tener al menos 6 caracteres.';
    }
    if (lower.includes('email not confirmed')) {
      return 'Aún no has confirmado tu correo. Revisa tu bandeja de entrada.';
    }
    if (lower.includes('invalid email')) {
      return 'El correo electrónico no tiene un formato válido.';
    }
    if (lower.includes('network') || lower.includes('fetch')) {
      return 'No se ha podido conectar. Comprueba tu conexión a internet.';
    }

    if (RPC_MESSAGES[msg]) return RPC_MESSAGES[msg];
    const code = (error as { code?: string }).code;
    if (code && RPC_MESSAGES[code]) return RPC_MESSAGES[code];
  }

  return fallback;
}
