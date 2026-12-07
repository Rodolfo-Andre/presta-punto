import { FormControl, FormGroup } from '@angular/forms';
import {
  EMAIL_MAX_LENGTH,
  EMAIL_PATTERN,
  PHONE_PATTERN,
  documentNumberValidator,
  documentPairValidator,
  optionalMaxLength,
  optionalPattern,
  phoneValidator,
  requiredTrimmed,
  toPersonInput,
} from './person-form.validators';

describe('requiredTrimmed', () => {
  it('rechaza un valor vacío o solo con espacios', () => {
    expect(requiredTrimmed(new FormControl('   '))).toEqual({ required: true });
  });

  it('acepta un valor con contenido', () => {
    expect(requiredTrimmed(new FormControl(' Ana '))).toBeNull();
  });
});

describe('documentNumberValidator', () => {
  const dni = documentNumberValidator(() => ({ metadata: { length: 8, numeric: true } }));

  it('acepta un campo vacío porque es opcional', () => {
    expect(dni(new FormControl(''))).toBeNull();
  });

  it('acepta un DNI de 8 dígitos', () => {
    expect(dni(new FormControl('12345678'))).toBeNull();
  });

  it('rechaza un DNI con longitud incorrecta', () => {
    expect(dni(new FormControl('1234567'))).toEqual({ documentLength: { length: 8 } });
  });

  it('rechaza un DNI con letras', () => {
    expect(dni(new FormControl('1234567A'))).toEqual({ documentNumeric: true });
  });

  it('usa los metadatos de un tipo propio', () => {
    const passport = documentNumberValidator(() => ({
      metadata: { length: 9, numeric: false },
    }));

    expect(passport(new FormControl('AB1234567'))).toBeNull();
    expect(passport(new FormControl('AB123456'))).toEqual({
      documentLength: { length: 9 },
    });
  });
});

describe('optionalPattern', () => {
  it('valida el teléfono con el formato permitido', () => {
    const phone = optionalPattern(PHONE_PATTERN, 'phone');
    expect(phone(new FormControl('+51 999 888 777'))).toBeNull();
    expect(phone(new FormControl('999-888-777'))).toBeNull();
    expect(phone(new FormControl('abc'))).toEqual({ phone: true });
  });

  it('valida el formato del correo', () => {
    const email = optionalPattern(EMAIL_PATTERN, 'email');
    expect(email(new FormControl('ana@example.test'))).toBeNull();
    expect(email(new FormControl('ana@example'))).toEqual({ email: true });
  });
});

describe('phoneValidator', () => {
  it('acepta un campo vacío porque es opcional', () => {
    expect(phoneValidator(new FormControl(''))).toBeNull();
  });

  it('acepta teléfonos con al menos 6 dígitos', () => {
    expect(phoneValidator(new FormControl('123456'))).toBeNull();
    expect(phoneValidator(new FormControl('+51 999 888 777'))).toBeNull();
    expect(phoneValidator(new FormControl('01 234-567'))).toBeNull();
  });

  it('rechaza un teléfono con menos de 6 dígitos', () => {
    expect(phoneValidator(new FormControl('+1 2345'))).toEqual({ phone: true });
    expect(phoneValidator(new FormControl('12345'))).toEqual({ phone: true });
  });

  it('rechaza un teléfono con caracteres no permitidos', () => {
    expect(phoneValidator(new FormControl('abc123456'))).toEqual({ phone: true });
  });
});

describe('optionalMaxLength', () => {
  const maxLength = optionalMaxLength(EMAIL_MAX_LENGTH, 'emailMaxLength');

  it('no limita un campo vacío', () => {
    expect(maxLength(new FormControl(''))).toBeNull();
  });

  it('rechaza un correo de más de 254 caracteres', () => {
    expect(maxLength(new FormControl(`${'a'.repeat(250)}@example.com`))).toEqual({
      emailMaxLength: true,
    });
  });
});

describe('documentPairValidator', () => {
  it('no exige tipo si no hay número de documento', () => {
    const group = new FormGroup({
      document_type_id: new FormControl<string | null>(null),
      document_number: new FormControl('', { nonNullable: true }),
    });

    expect(documentPairValidator(group)).toBeNull();
  });

  it('exige tipo cuando hay número de documento', () => {
    const group = new FormGroup({
      document_type_id: new FormControl<string | null>(null),
      document_number: new FormControl('12345678', { nonNullable: true }),
    });

    expect(documentPairValidator(group)).toEqual({ documentTypeRequired: true });
  });

  it('acepta número con tipo', () => {
    const group = new FormGroup({
      document_type_id: new FormControl<string | null>('dni'),
      document_number: new FormControl('12345678', { nonNullable: true }),
    });

    expect(documentPairValidator(group)).toBeNull();
  });
});

describe('toPersonInput', () => {
  it('recorta y convierte en null los campos opcionales vacíos', () => {
    const input = toPersonInput({
      first_name: ' Ana ',
      last_name: ' Pérez ',
      document_type_id: 'dni',
      document_number: '',
      phone: '   ',
      email: ' ana@example.test ',
      address: '',
      notes: 'Nota',
    });

    expect(input).toEqual({
      first_name: 'Ana',
      last_name: 'Pérez',
      document_type_id: 'dni',
      document_number: null,
      phone: null,
      email: 'ana@example.test',
      address: null,
      notes: 'Nota',
    });
  });
});
