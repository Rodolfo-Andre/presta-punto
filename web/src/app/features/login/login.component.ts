import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { PasswordModule, PasswordPassThrough } from 'primeng/password';
import { MessageModule } from 'primeng/message';
import { AuthService } from '../../core/auth/auth.service';

interface LoginForm {
  email: FormControl<string>;
  password: FormControl<string>;
}

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, ButtonModule, InputTextModule, PasswordModule, MessageModule],
  template: `
    <div class="min-h-screen flex items-center justify-center app-page px-4 py-12">
      <div class="w-full max-w-[400px] app-surface rounded-md shadow-sm border app-border p-8">
        <div class="text-center mb-8">
          <h1 class="text-2xl font-bold tracking-tight app-text">PrestaPunto</h1>
          <p class="text-sm app-text-muted mt-2">Ingresa tus credenciales para acceder</p>
        </div>

        <form [formGroup]="form" (ngSubmit)="onSubmit()" class="space-y-5" novalidate>
          <div class="flex flex-col gap-1.5">
            <label for="email" class="text-sm font-medium app-text">Correo electrónico</label>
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
              <small id="email-error" class="app-danger text-xs mt-0.5" aria-live="polite">
                @if (form.controls.email.errors?.['required']) {
                  El correo es obligatorio.
                } @else if (form.controls.email.errors?.['email']) {
                  Ingresa un correo válido.
                }
              </small>
            }
          </div>

          <div class="flex flex-col gap-1.5">
            <label id="password-label" for="password" class="text-sm font-medium app-text">
              Contraseña
            </label>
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
              <small id="password-error" class="app-danger text-xs mt-0.5" aria-live="polite">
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
      </div>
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
