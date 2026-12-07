import { Component, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AppSidebarComponent } from './app-sidebar.component';
import { AppTopbarComponent } from './app-topbar.component';

@Component({
  selector: 'app-layout',
  imports: [RouterOutlet, AppSidebarComponent, AppTopbarComponent],
  template: `
    <div class="min-h-screen flex flex-col app-shell">
      <app-topbar (menuToggle)="toggleMobileSidebar()" />

      <div class="flex flex-1 overflow-hidden pt-16">
        <app-sidebar [mobileOpen]="isMobileOpen()" (closeMobile)="closeMobileSidebar()" />

        <main class="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8">
          <div class="max-w-7xl mx-auto">
            <router-outlet></router-outlet>
          </div>
        </main>
      </div>
    </div>
  `,
})
export class AppLayoutComponent {
  readonly isMobileOpen = signal<boolean>(false);

  toggleMobileSidebar(): void {
    this.isMobileOpen.update((open) => !open);
  }

  closeMobileSidebar(): void {
    this.isMobileOpen.set(false);

    // Devuelve el foco al botón que abrió el menú para no perder la posición.
    document.querySelector<HTMLButtonElement>('[data-menu-toggle]')?.focus();
  }
}
