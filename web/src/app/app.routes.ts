import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/auth/auth.guard';
import { AppLayoutComponent } from './core/layout/app-layout.component';
import { LoginComponent } from './features/login/components/login.component';

export const routes: Routes = [
  {
    path: 'login',
    component: LoginComponent,
    canActivate: [guestGuard],
  },
  {
    path: '',
    component: AppLayoutComponent,
    canActivate: [authGuard],
    children: [
      {
        path: '',
        redirectTo: 'dashboard',
        pathMatch: 'full',
      },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./features/reports/components/dashboard.component').then(
            (m) => m.DashboardComponent,
          ),
      },
      {
        path: 'loans',
        loadComponent: () =>
          import('./features/loans/components/loans.component').then((m) => m.LoansComponent),
      },
      {
        path: 'people',
        loadComponent: () =>
          import('./features/people/components/people.component').then((m) => m.PeopleComponent),
      },
      {
        path: 'reports',
        loadComponent: () =>
          import('./features/reports/components/reports.component').then((m) => m.ReportsComponent),
      },
      {
        path: 'catalogs',
        loadComponent: () =>
          import('./features/catalogs/components/catalogs.component').then(
            (m) => m.CatalogsComponent,
          ),
      },
    ],
  },
  {
    path: '**',
    redirectTo: 'login',
  },
];
