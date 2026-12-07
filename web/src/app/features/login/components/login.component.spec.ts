import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { AuthService } from '../../../core/auth/auth.service';
import { LoginComponent } from './login.component';

describe('LoginComponent', () => {
  let fixture: ComponentFixture<LoginComponent>;
  let component: LoginComponent;
  let signIn: jasmine.Spy;

  beforeEach(async () => {
    signIn = jasmine.createSpy('signIn').and.resolveTo({ success: true });

    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [provideNoopAnimations(), { provide: AuthService, useValue: { signIn } }],
    }).compileComponents();

    fixture = TestBed.createComponent(LoginComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  function setCredentials(email: string, password: string): void {
    component.form.setValue({ email, password });
  }

  it('no llama a Supabase si el formulario está vacío', async () => {
    await component.onSubmit();

    expect(signIn).not.toHaveBeenCalled();
    expect(component.form.controls.email.touched).toBeTrue();
    expect(component.form.controls.password.touched).toBeTrue();
  });

  it('marca los campos inválidos y asocia los errores al input correcto', () => {
    component.form.markAllAsTouched();
    fixture.detectChanges();

    const email = fixture.nativeElement.querySelector('#email') as HTMLInputElement;
    const password = fixture.nativeElement.querySelector('#password') as HTMLInputElement;

    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(email.getAttribute('aria-describedby')).toBe('email-error');
    expect(document.getElementById('email-error')?.textContent).toContain('obligatorio');

    expect(password.getAttribute('aria-invalid')).toBe('true');
    expect(password.getAttribute('aria-describedby')).toBe('password-error');
    expect(document.getElementById('password-error')?.textContent).toContain('obligatoria');
  });

  it('envía las credenciales y no muestra error si el login es correcto', async () => {
    setCredentials('admin@admin.com', 'admin123');
    await component.onSubmit();
    fixture.detectChanges();

    expect(signIn).toHaveBeenCalledOnceWith('admin@admin.com', 'admin123');
    expect(component.errorMessage()).toBeNull();
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
  });

  it('muestra el error debajo del formulario cuando el login falla', async () => {
    signIn.and.resolveTo({ success: false, error: 'Correo o contraseña incorrectos.' });
    setCredentials('admin@admin.com', 'incorrecta');
    await component.onSubmit();
    fixture.detectChanges();

    const form = fixture.nativeElement.querySelector('form') as HTMLFormElement;
    const alert = fixture.nativeElement.querySelector('[role="alert"]') as HTMLElement;

    expect(alert?.textContent).toContain('Correo o contraseña incorrectos.');
    expect(form.compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('muestra un mensaje genérico si el servicio lanza una excepción', async () => {
    signIn.and.rejectWith(new Error('network'));
    setCredentials('admin@admin.com', 'admin123');
    await component.onSubmit();
    fixture.detectChanges();

    expect(component.errorMessage()).toContain('Revisa tu conexión');
    expect(component.isLoading()).toBeFalse();
  });
});
