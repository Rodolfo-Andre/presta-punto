import { inject, Injectable, signal, computed } from '@angular/core';
import { Router } from '@angular/router';
import { AuthError, Session, User } from '@supabase/supabase-js';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly supabase = inject(SupabaseService);
  private readonly router = inject(Router);

  readonly session = signal<Session | null>(null);
  readonly user = computed<User | null>(() => this.session()?.user ?? null);
  readonly isAuthenticated = computed<boolean>(() => this.session() !== null);
  readonly currentUserEmail = computed<string>(() => this.session()?.user?.email ?? '');

  constructor() {
    this.supabase.client.auth.onAuthStateChange((_event, session) => {
      this.session.set(session);
    });
  }

  async initializeSession(): Promise<void> {
    try {
      const { data } = await this.supabase.client.auth.getSession();
      this.session.set(data.session);
    } catch {
      // Si la sesión local no se puede leer, se arranca como no autenticado.
      this.session.set(null);
    }
  }

  async signIn(email: string, password: string): Promise<{ success: boolean; error?: string }> {
    try {
      const { data, error } = await this.supabase.client.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        return { success: false, error: this.formatAuthError(error) };
      }

      this.session.set(data.session);
      await this.router.navigate(['/dashboard']);
      return { success: true };
    } catch {
      return {
        success: false,
        error: 'No se pudo iniciar sesión. Revisa tu conexión e inténtalo de nuevo.',
      };
    }
  }

  async signOut(): Promise<void> {
    try {
      await this.supabase.client.auth.signOut();
    } catch {
      // Si falla la revocación remota, al menos se limpia la sesión local.
      try {
        await this.supabase.client.auth.signOut({ scope: 'local' });
      } catch {
        // La navegación a /login se hace igualmente.
      }
    } finally {
      this.session.set(null);
      await this.router.navigate(['/login']);
    }
  }

  private formatAuthError(error: AuthError): string {
    if (error.message.includes('Invalid login credentials')) {
      return 'Correo o contraseña incorrectos.';
    }
    return 'No se pudo iniciar sesión. Verifique sus credenciales.';
  }
}
