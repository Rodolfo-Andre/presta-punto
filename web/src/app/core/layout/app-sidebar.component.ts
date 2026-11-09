import {
  Component,
  ElementRef,
  HostListener,
  effect,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { BreakpointObserver } from '@angular/cdk/layout';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { map } from 'rxjs';

@Component({
  selector: 'app-sidebar',
  imports: [RouterLink, RouterLinkActive],
  template: `
    @if (mobileOpen()) {
      <div
        class="fixed inset-0 app-backdrop z-40 md:hidden transition-opacity"
        aria-hidden="true"
        (click)="closeMobile.emit()"
      ></div>
    }

    <aside
      class="fixed md:static inset-y-0 left-0 z-50 w-64 app-shell border-r app-border flex flex-col transition-transform duration-200 ease-in-out md:translate-x-0"
      [class.-translate-x-full]="!mobileOpen()"
      [class.translate-x-0]="mobileOpen()"
      [attr.inert]="isMobile() && !mobileOpen() ? '' : null"
      [attr.aria-hidden]="isMobile() && !mobileOpen() ? 'true' : null"
    >
      <div class="p-4 border-b app-border flex items-center justify-between md:hidden">
        <span class="font-bold app-text">PrestaPunto</span>
        <button
          #closeButton
          type="button"
          class="app-touch app-focus p-2 inline-flex items-center justify-center rounded-md app-text-muted app-hover"
          aria-label="Cerrar menú"
          (click)="closeMobile.emit()"
        >
          <i class="pi pi-times"></i>
        </button>
      </div>

      <nav class="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Navegación principal">
        <a
          routerLink="/dashboard"
          routerLinkActive="app-menu-active font-semibold"
          [routerLinkActiveOptions]="{ exact: true }"
          ariaCurrentWhenActive="page"
          (click)="closeMobile.emit()"
          class="app-focus flex items-center gap-3 px-3 min-h-11 rounded-md app-text-muted app-hover transition-colors text-sm"
        >
          <i class="pi pi-chart-pie text-base"></i>
          <span>Dashboard</span>
        </a>

        <a
          routerLink="/loans"
          routerLinkActive="app-menu-active font-semibold"
          ariaCurrentWhenActive="page"
          (click)="closeMobile.emit()"
          class="app-focus flex items-center gap-3 px-3 min-h-11 rounded-md app-text-muted app-hover transition-colors text-sm"
        >
          <i class="pi pi-wallet text-base"></i>
          <span>Préstamos</span>
        </a>

        <a
          routerLink="/people"
          routerLinkActive="app-menu-active font-semibold"
          ariaCurrentWhenActive="page"
          (click)="closeMobile.emit()"
          class="app-focus flex items-center gap-3 px-3 min-h-11 rounded-md app-text-muted app-hover transition-colors text-sm"
        >
          <i class="pi pi-users text-base"></i>
          <span>Personas</span>
        </a>

        <a
          routerLink="/reports"
          routerLinkActive="app-menu-active font-semibold"
          ariaCurrentWhenActive="page"
          (click)="closeMobile.emit()"
          class="app-focus flex items-center gap-3 px-3 min-h-11 rounded-md app-text-muted app-hover transition-colors text-sm"
        >
          <i class="pi pi-file-excel text-base"></i>
          <span>Reportes</span>
        </a>

        <a
          routerLink="/catalogs"
          routerLinkActive="app-menu-active font-semibold"
          ariaCurrentWhenActive="page"
          (click)="closeMobile.emit()"
          class="app-focus flex items-center gap-3 px-3 min-h-11 rounded-md app-text-muted app-hover transition-colors text-sm"
        >
          <i class="pi pi-cog text-base"></i>
          <span>Catálogos</span>
        </a>
      </nav>
    </aside>
  `,
})
export class AppSidebarComponent {
  private readonly breakpointObserver = inject(BreakpointObserver);

  readonly mobileOpen = input<boolean>(false);
  readonly closeMobile = output<void>();

  readonly isMobile = toSignal(
    this.breakpointObserver.observe('(max-width: 767px)').pipe(map((state) => state.matches)),
    { initialValue: false },
  );

  private readonly closeButton = viewChild<ElementRef<HTMLButtonElement>>('closeButton');

  constructor() {
    effect(() => {
      if (this.isMobile() && this.mobileOpen()) {
        queueMicrotask(() => this.closeButton()?.nativeElement.focus());
      }
    });
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.isMobile() && this.mobileOpen()) {
      this.closeMobile.emit();
    }
  }
}
