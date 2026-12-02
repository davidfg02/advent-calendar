import { inject } from '@angular/core';
import type { CanActivateFn } from '@angular/router';
import { Router } from '@angular/router';

import { AuthService } from './auth.service';
import type { UserRole } from './models';

export const authGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.init();

  if (auth.isLoggedIn()) return true;
  return router.createUrlTree(['/']);
};

export function roleGuard(role: UserRole): CanActivateFn {
  return async () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    await auth.init();

    if (!auth.isLoggedIn()) {
      return router.createUrlTree(['/']);
    }

    const currentRole = auth.role();
    if (currentRole === role) return true;

    if (currentRole === 'admin') return router.createUrlTree(['/admin']);
    if (currentRole === 'user') {
      const dest = await auth.getDefaultRoute();
      return router.createUrlTree([dest]);
    }

    return router.createUrlTree(['/']);
  };
}

export const membershipGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.init();

  if (!auth.isLoggedIn()) return router.createUrlTree(['/']);
  if (auth.role() !== 'user') {
    return router.createUrlTree([await auth.getDefaultRoute()]);
  }

  if (auth.membershipCalendarId()) return true;
  return router.createUrlTree(['/unirse']);
};

export const noMembershipGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.init();

  if (!auth.isLoggedIn()) return router.createUrlTree(['/']);
  if (auth.role() !== 'user') {
    return router.createUrlTree([await auth.getDefaultRoute()]);
  }

  if (!auth.membershipCalendarId()) return true;
  return router.createUrlTree(['/calendario']);
};

export const guestGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.init();

  if (!auth.isLoggedIn()) return true;
  return router.createUrlTree([await auth.getDefaultRoute()]);
};
