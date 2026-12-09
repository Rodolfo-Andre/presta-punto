import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { PasswordModule, PasswordPassThrough } from 'primeng/password';
import { MessageModule } from 'primeng/message';
import { AuthService } from '../../../core/auth/auth.service';

interface LoginForm {
  email: FormControl<string>;
  password: FormControl<string>;
}

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, ButtonModule, InputTextModule, PasswordModule, MessageModule],
  template: `
    <div class="app-login-page">
      <aside class="app-login-aside" aria-hidden="true">
        <div class="app-login-aside-inner">
          <div class="app-login-aside-brand">
            <span class="app-brand-mark">P</span>
            <span class="app-login-wordmark">PrestaPunto</span>
          </div>

          <h2 class="app-login-aside-title">Tus préstamos, en orden.</h2>
          <p class="app-login-aside-text">
            Gestiona personas, préstamos y pagos con saldos siempre al día.
          </p>

          <ul class="app-login-points">
            <li>
              <i class="pi pi-wallet" aria-hidden="true"></i>
              <span>Préstamos y pagos bajo control</span>
            </li>
            <li>
              <i class="pi pi-chart-line" aria-hidden="true"></i>
              <span>Reportes claros para decidir</span>
            </li>
            <li>
              <i class="pi pi-shield" aria-hidden="true"></i>
              <span>Información protegida</span>
            </li>
          </ul>
        </div>
      </aside>

      <section class="app-login-form-panel">
        <div class="app-login-card">
          <div class="app-login-header">
            <div class="app-login-mobile-brand">
              <span class="app-brand-mark" aria-hidden="true">P</span>
              <span class="app-login-wordmark">PrestaPunto</span>
            </div>
            <h1 class="app-page-title">Inicia sesión</h1>
            <p class="app-page-subtitle mt-2">Ingresa tus credenciales para continuar</p>
          </div>

          <form [formGroup]="form" (ngSubmit)="onSubmit()" class="app-form-stack" novalidate>
            <div class="app-field">
              <label for="email" class="app-label">Correo electrónico</label>
              <input
                id="email"
                type="email"
                pInputText
                formControlName="email"
                placeholder="prestamista@ejemplo.com"
                class="w-full"
                [class.ng-invalid]="isFieldInvalid('email')"
                [attr.aria-invalid]="isFieldInvalid('email')"
                autocomplete="email"
                [attr.aria-describedby]="isFieldInvalid('email') ? 'email-error' : null"
              />
              @if (isFieldInvalid('email')) {
                <small id="email-error" class="app-error" aria-live="polite">
                  @if (form.controls.email.errors?.['required']) {
                    El correo es obligatorio.
                  } @else if (form.controls.email.errors?.['email']) {
                    Ingresa un correo válido.
                  }
                </small>
              }
            </div>

            <div class="app-field">
              <label id="password-label" for="password" class="app-label">Contraseña</label>
              <p-password
                formControlName="password"
                inputId="password"
                [feedback]="false"
                [toggleMask]="true"
                ariaLabel="Contraseña"
                ariaLabelledBy="password-label"
                styleClass="w-full"
                inputStyleClass="w-full"
                placeholder="••••••••"
                autocomplete="current-password"
                [pt]="passwordPt"
                [invalid]="isFieldInvalid('password')"
              />
              @if (isFieldInvalid('password')) {
                <small id="password-error" class="app-error" aria-live="polite">
                  La contraseña es obligatoria.
                </small>
              }
            </div>

            <div class="pt-2">
              <p-button
                type="submit"
                label="Iniciar sesión"
                icon="pi pi-sign-in"
                styleClass="w-full app-touch"
                [loading]="isLoading()"
                [disabled]="isLoading()"
              />
            </div>
          </form>

          @if (errorMessage()) {
            <div class="mt-5" role="alert" aria-live="assertive">
              <p-message severity="error" styleClass="w-full">{{ errorMessage() }}</p-message>
            </div>
          }

          <p class="app-login-footnote">
            <i class="pi pi-lock" aria-hidden="true"></i>
            <span>Acceso protegido</span>
          </p>
        </div>
      </section>
    </div>
  `,
})
export class LoginComponent {
  private readonly authService = inject(AuthService);

  readonly isLoading = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);

  get passwordPt(): PasswordPassThrough {
    return this.isFieldInvalid('password')
      ? {
          pcInputText: {
            root: { 'aria-describedby': 'password-error', 'aria-invalid': 'true' },
          },
        }
      : {};
  }

  readonly form = new FormGroup<LoginForm>({
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
    password: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });

  isFieldInvalid(fieldName: 'email' | 'password'): boolean {
    const field = this.form.get(fieldName);
    return !!(field && field.invalid && (field.dirty || field.touched));
  }

  async onSubmit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.errorMessage.set(null);
    this.isLoading.set(true);

    try {
      const { email, password } = this.form.getRawValue();
      const result = await this.authService.signIn(email, password);
      if (!result.success) {
        this.errorMessage.set(result.error ?? 'No se pudo iniciar sesión. Inténtalo de nuevo.');
      }
    } catch {
      this.errorMessage.set('No se pudo iniciar sesión. Revisa tu conexión e inténtalo de nuevo.');
    } finally {
      this.isLoading.set(false);
    }
  }
}
