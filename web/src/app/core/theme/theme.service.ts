import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';

export type AppTheme = 'light' | 'dark';

/** Debe coincidir con la clave que usa el script de `index.html`. */
export const THEME_STORAGE_KEY = 'prestapunto-theme';

const DARK_CLASS = 'app-dark';
const DARK_QUERY = '(prefers-color-scheme: dark)';

/**
 * Modo claro/oscuro de la aplicación. La preferencia manual se guarda en
 * `localStorage`; sin preferencia guardada se sigue la del sistema.
 *
 * El script de `index.html` aplica la clase antes del primer render para
 * evitar el parpadeo; este servicio la mantiene sincronizada con la señal.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly document = inject(DOCUMENT);

  private readonly themeState = signal<AppTheme>(this.readStoredTheme() ?? this.systemTheme());

  readonly theme = this.themeState.asReadonly();
  readonly isDark = computed<boolean>(() => this.themeState() === 'dark');

  constructor() {
    this.applyTheme(this.themeState());
    this.watchSystemTheme();
  }

  /** Cambia entre claro y oscuro y conserva la elección. */
  toggle(): void {
    this.setTheme(this.themeState() === 'dark' ? 'light' : 'dark');
  }

  /** Fija un modo explícito y lo persiste. */
  setTheme(theme: AppTheme): void {
    this.update(theme, true);
  }

  private update(theme: AppTheme, persist: boolean): void {
    // Se aplica la clase antes de actualizar la señal para que los estilos
    // derivados (por ejemplo, la paleta de Chart.js) lean el modo correcto.
    this.applyTheme(theme);
    this.themeState.set(theme);

    if (persist) {
      this.persistTheme(theme);
    }
  }

  private applyTheme(theme: AppTheme): void {
    const root = this.document.documentElement;
    root.classList.toggle(DARK_CLASS, theme === 'dark');
    root.style.colorScheme = theme;
  }

  private watchSystemTheme(): void {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }

    window.matchMedia(DARK_QUERY).addEventListener('change', (event) => {
      // La elección manual manda sobre el sistema.
      if (this.readStoredTheme()) {
        return;
      }

      this.update(event.matches ? 'dark' : 'light', false);
    });
  }

  private systemTheme(): AppTheme {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return 'light';
    }

    return window.matchMedia(DARK_QUERY).matches ? 'dark' : 'light';
  }

  private readStoredTheme(): AppTheme | null {
    try {
      const stored = localStorage.getItem(THEME_STORAGE_KEY);
      return stored === 'light' || stored === 'dark' ? stored : null;
    } catch {
      return null;
    }
  }

  private persistTheme(theme: AppTheme): void {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Si el navegador bloquea el almacenamiento, el modo sigue activo en la sesión.
    }
  }
}
