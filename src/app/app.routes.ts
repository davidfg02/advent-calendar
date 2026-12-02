import type { Routes } from '@angular/router';

import { authGuard, guestGuard, membershipGuard, noMembershipGuard, roleGuard } from './core/guards';

export const routes: Routes = [
  {
    path: '',
    canActivate: [guestGuard],
    loadComponent: () => import('./pages/landing/landing.page').then((m) => m.LandingPage),
  },
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () => import('./pages/login/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'register',
    canActivate: [guestGuard],
    loadComponent: () => import('./pages/register/register.page').then((m) => m.RegisterPage),
  },
  {
    path: 'unirse',
    canActivate: [authGuard, roleGuard('user'), noMembershipGuard],
    loadComponent: () => import('./pages/user/join/join.page').then((m) => m.JoinPage),
  },
  {
    path: 'calendario',
    canActivate: [authGuard, roleGuard('user'), membershipGuard],
    loadComponent: () => import('./pages/user/calendar/calendar.page').then((m) => m.CalendarPage),
  },
  {
    path: 'admin',
    canActivate: [authGuard, roleGuard('admin')],
    loadComponent: () => import('./pages/admin/dashboard/dashboard.page').then((m) => m.DashboardPage),
  },
  {
    path: 'admin/dia/:n',
    canActivate: [authGuard, roleGuard('admin')],
    loadComponent: () => import('./pages/admin/day-editor/day-editor.page').then((m) => m.DayEditorPage),
  },
  {
    path: 'admin/preview',
    canActivate: [authGuard, roleGuard('admin')],
    loadComponent: () => import('./pages/admin/preview/preview.page').then((m) => m.PreviewPage),
  },
  {
    path: '**',
    redirectTo: '',
  },
];
