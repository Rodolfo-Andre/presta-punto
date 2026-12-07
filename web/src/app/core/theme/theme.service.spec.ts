import { TestBed } from '@angular/core/testing';
import { THEME_STORAGE_KEY, ThemeService } from './theme.service';

describe('ThemeService', () => {
  const root = document.documentElement;

  beforeEach(() => {
    localStorage.clear();
    root.classList.remove('app-dark');
    root.style.colorScheme = '';
  });

  afterEach(() => {
    localStorage.clear();
    root.classList.remove('app-dark');
    root.style.colorScheme = '';
  });

  function createService(): ThemeService {
    TestBed.configureTestingModule({});
    return TestBed.inject(ThemeService);
  }

  it('aplica la preferencia guardada al iniciar', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');

    const service = createService();

    expect(service.theme()).toBe('dark');
    expect(service.isDark()).toBeTrue();
    expect(root.classList.contains('app-dark')).toBeTrue();
    expect(root.style.colorScheme).toBe('dark');
  });

  it('alterna el modo y persiste la elección', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'light');

    const service = createService();
    service.toggle();

    expect(service.theme()).toBe('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(root.classList.contains('app-dark')).toBeTrue();

    service.toggle();

    expect(service.theme()).toBe('light');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    expect(root.classList.contains('app-dark')).toBeFalse();
  });
});
