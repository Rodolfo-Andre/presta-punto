import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { BreakpointObserver } from '@angular/cdk/layout';
import { of } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { ThemeService } from '../theme/theme.service';
import { AppLayoutComponent } from './app-layout.component';

function setup(isMobile: boolean) {
  TestBed.configureTestingModule({
    imports: [AppLayoutComponent],
    providers: [
      provideRouter([]),
      provideNoopAnimations(),
      {
        provide: BreakpointObserver,
        useValue: {
          observe: jasmine
            .createSpy('observe')
            .and.returnValue(of({ matches: isMobile, breakpoints: {} })),
        },
      },
      {
        provide: AuthService,
        useValue: {
          currentUserEmail: signal('ana@example.test'),
          signOut: jasmine.createSpy('signOut'),
        },
      },
      {
        provide: ThemeService,
        useValue: {
          theme: signal('light'),
          isDark: signal(false),
          toggle: jasmine.createSpy('toggle'),
        },
      },
    ],
  });

  const fixture = TestBed.createComponent(AppLayoutComponent);
  fixture.detectChanges();
  return fixture;
}

function classes(element: Element | null): string[] {
  return Array.from(element?.classList ?? []);
}

describe('AppLayoutComponent', () => {
  let fixture: ComponentFixture<AppLayoutComponent>;
  let component: AppLayoutComponent;

  beforeEach(() => {
    fixture = setup(false);
    component = fixture.componentInstance;
  });

  it('fija la cabecera en el flujo y deja un solo contenedor central con scroll', () => {
    const root = fixture.nativeElement.querySelector('.app-shell') as HTMLElement;
    const row = root.children[1] as HTMLElement;
    const main = fixture.nativeElement.querySelector('main') as HTMLElement;
    const header = fixture.nativeElement.querySelector('app-topbar header') as HTMLElement;
    const aside = fixture.nativeElement.querySelector('aside') as HTMLElement;
    const nav = fixture.nativeElement.querySelector('nav') as HTMLElement;

    expect(classes(root)).toEqual(
      jasmine.arrayContaining(['h-dvh', 'flex', 'flex-col', 'overflow-hidden']),
    );
    expect(classes(row)).toEqual(
      jasmine.arrayContaining(['flex', 'flex-1', 'min-h-0', 'overflow-hidden']),
    );
    expect(classes(header)).toEqual(jasmine.arrayContaining(['sticky', 'top-0', 'shrink-0']));
    expect(header.classList.contains('fixed')).toBeFalse();
    expect(classes(main)).toEqual(
      jasmine.arrayContaining(['flex-1', 'min-w-0', 'min-h-0', 'overflow-y-auto']),
    );
    expect(classes(aside)).toEqual(jasmine.arrayContaining(['flex', 'flex-col', 'min-h-0']));
    expect(aside.classList.contains('md:h-full')).toBeTrue();
    expect(classes(nav)).toEqual(jasmine.arrayContaining(['flex-1', 'min-h-0', 'overflow-y-auto']));
  });

  it('abre y cierra la barra lateral móvil con el botón de la cabecera', () => {
    const toggle = fixture.nativeElement.querySelector('[data-menu-toggle]') as HTMLButtonElement;
    const aside = fixture.nativeElement.querySelector('aside') as HTMLElement;

    expect(component.isMobileOpen()).toBeFalse();
    expect(aside.classList.contains('-translate-x-full')).toBeTrue();

    toggle.click();
    fixture.detectChanges();

    expect(component.isMobileOpen()).toBeTrue();
    expect(aside.classList.contains('translate-x-0')).toBeTrue();
    expect(aside.getAttribute('aria-hidden')).toBeNull();

    component.closeMobileSidebar();
    fixture.detectChanges();

    expect(component.isMobileOpen()).toBeFalse();
    expect(aside.classList.contains('-translate-x-full')).toBeTrue();
  });
});

describe('AppLayoutComponent en móvil', () => {
  it('marca la barra lateral como inerte cuando está cerrada y la mantiene accesible al abrirla', async () => {
    const fixture = setup(true);
    await fixture.whenStable();
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const aside = fixture.nativeElement.querySelector('aside') as HTMLElement;
    const toggle = fixture.nativeElement.querySelector('[data-menu-toggle]') as HTMLButtonElement;

    expect(aside.hasAttribute('inert')).toBeTrue();
    expect(aside.getAttribute('aria-hidden')).toBe('true');

    toggle.click();
    fixture.detectChanges();

    expect(component.isMobileOpen()).toBeTrue();
    expect(aside.hasAttribute('inert')).toBeFalse();
    expect(aside.getAttribute('aria-hidden')).toBeNull();
  });
});
