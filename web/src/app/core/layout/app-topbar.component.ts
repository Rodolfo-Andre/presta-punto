import { Component, inject, output } from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { AuthService } from '../auth/auth.service';
import { ThemeService } from '../theme/theme.service';

@Component({
  selector: 'app-topbar',
  imports: [ButtonModule],
  template: `
    <header
      class="fixed inset-x-0 top-0 z-30 h-16 app-surface border-b app-border px-4 md:px-6 flex items-center justify-between"
    >
      <div class="flex items-center gap-3">
        <button
          type="button"
          data-menu-toggle
          class="md:hidden app-touch app-focus p-2 inline-flex items-center justify-center rounded-control app-text-muted app-hover"
          aria-label="Abrir menú de navegación"
          (click)="menuToggle.emit()"
        >
          <i class="pi pi-bars text-xl"></i>
        </button>
        <span class="app-brand-mark" aria-hidden="true">P</span>
        <span class="text-xl font-bold tracking-tight app-text">PrestaPunto</span>
      </div>

      <div class="flex items-center gap-4">
        <button
          type="button"
          data-theme-toggle
          class="app-touch app-focus p-2 inline-flex items-center justify-center rounded-control app-text-muted app-hover"
          [attr.aria-label]="themeService.isDark() ? 'Activar modo claro' : 'Activar modo oscuro'"
          (click)="themeService.toggle()"
        >
          <i
            class="pi text-lg"
            [class.pi-sun]="themeService.isDark()"
            [class.pi-moon]="!themeService.isDark()"
          ></i>
        </button>
        <span
          class="hidden sm:inline-block text-sm app-text-muted font-medium max-w-40 truncate"
          [title]="authService.currentUserEmail()"
          [attr.aria-label]="'Usuario actual: ' + authService.currentUserEmail()"
        >
          {{ authService.currentUserEmail() }}
        </span>
        <p-button
          label="Cerrar sesión"
          icon="pi pi-sign-out"
          severity="secondary"
          [outlined]="true"
          styleClass="app-touch"
          (onClick)="authService.signOut()"
        />
      </div>
    </header>
  `,
})
export class AppTopbarComponent {
  readonly authService = inject(AuthService);
  readonly themeService = inject(ThemeService);
  readonly menuToggle = output<void>();
}
