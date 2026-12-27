import {
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormArray, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { DialogModule } from 'primeng/dialog';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { TextareaModule } from 'primeng/textarea';
import { canCloseDialog, isControlInvalid } from '../../../shared/forms/dialog-state';
import { formatCurrency, parseDateOnly, personLabel, startOfToday } from '../utils/loan-format';
import { CatalogOption, Loan, LoanBeneficiary, LoanPerson } from '../models/loan.model';
import {
  INTEREST_TYPE_FIXED_AMOUNT,
  INTEREST_TYPE_PERCENTAGE,
  LoanFormRawValue,
  amountValidator,
  beneficiariesValidator,
  fixedInterestValidator,
  interestRateValidator,
  loanDatesValidator,
  requiredDate,
  requiredNumber,
  toLoanInput,
} from '../validators/loan-form.validators';
import { LoansError, LoansService } from '../services/loans.service';

interface BeneficiaryControls {
  person_id: FormControl<string | null>;
  amount: FormControl<number | null>;
}

type BeneficiaryForm = FormGroup<BeneficiaryControls>;

interface LoanFormControls {
  person_id: FormControl<string | null>;
  amount: FormControl<number | null>;
  currency_id: FormControl<string | null>;
  interest_type_id: FormControl<string | null>;
  interest_rate: FormControl<number | null>;
  fixed_interest_amount: FormControl<number | null>;
  disbursement_date: FormControl<Date | null>;
  due_date: FormControl<Date | null>;
  payment_modality_id: FormControl<string | null>;
  description: FormControl<string>;
  beneficiaries: FormArray<BeneficiaryForm>;
}

@Component({
  selector: 'app-loan-form-dialog',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    ButtonModule,
    DatePickerModule,
    DialogModule,
    InputNumberModule,
    InputTextModule,
    MessageModule,
    SelectModule,
    TextareaModule,
  ],
  template: `
    <p-dialog
      [visible]="visible()"
      (visibleChange)="onVisibleChange($event)"
      (onHide)="closed.emit()"
      [modal]="true"
      [draggable]="false"
      [resizable]="false"
      [closable]="!isSaving()"
      [closeOnEscape]="!isSaving()"
      styleClass="app-dialog-lg"
      [header]="title()"
    >
      <form [formGroup]="form" (ngSubmit)="onSubmit()" class="app-form-stack" novalidate>
        @if (formError()) {
          <p-message severity="error" styleClass="w-full" aria-live="assertive">
            {{ formError() }}
          </p-message>
        }

        @if (optionsError()) {
          <div class="flex flex-col gap-2" role="alert" aria-live="assertive">
            <p-message severity="error" styleClass="w-full">
              No se pudieron cargar las personas o los catálogos del préstamo.
            </p-message>
            <p-button
              type="button"
              label="Reintentar"
              icon="pi pi-refresh"
              severity="secondary"
              [outlined]="true"
              [loading]="loadingOptions()"
              (onClick)="loadOptions()"
            />
          </div>
        }

        @if (noPeople()) {
          <p-message severity="warn" styleClass="w-full">
            No hay personas activas.
            <a routerLink="/people" class="underline font-medium">Registra una persona</a>
            antes de crear un préstamo.
          </p-message>
        }

        @if (isLockedByPayments()) {
          <p-message severity="info" styleClass="w-full">
            Este préstamo tiene pagos vigentes: monto, interés, moneda y fecha de desembolso no se
            pueden modificar.
          </p-message>
        }

        <div class="app-form-grid">
          <div class="app-field app-span-2">
            <label for="person_id" class="app-label">Persona</label>
            @if (mode() === 'edit') {
              <input
                id="person_id"
                type="text"
                pInputText
                class="w-full"
                [value]="loan()?.person_full_name ?? ''"
                readonly
                aria-readonly="true"
              />
              <small class="app-help">
                La persona no se puede cambiar en un préstamo existente.
              </small>
            } @else {
              <p-select
                inputId="person_id"
                formControlName="person_id"
                [options]="personOptions()"
                optionLabel="label"
                optionValue="value"
                [filter]="true"
                filterBy="label"
                placeholder="Selecciona una persona"
                [loading]="loadingOptions()"
                [fluid]="true"
                [invalid]="isInvalid('person_id')"
                [attr.aria-invalid]="isInvalid('person_id')"
                [attr.aria-describedby]="isInvalid('person_id') ? 'person_id-error' : null"
              />
              @if (isInvalid('person_id')) {
                <small id="person_id-error" class="app-error" aria-live="polite">
                  Selecciona una persona.
                </small>
              }
            }
          </div>

          <div class="app-field">
            <label for="amount" class="app-label">Monto</label>
            <p-inputnumber
              inputId="amount"
              formControlName="amount"
              mode="decimal"
              [minFractionDigits]="0"
              [maxFractionDigits]="2"
              [useGrouping]="false"
              [fluid]="true"
              [invalid]="isInvalid('amount')"
              [attr.aria-invalid]="isInvalid('amount')"
              [attr.aria-describedby]="isInvalid('amount') ? 'amount-error' : null"
            />
            @if (isInvalid('amount')) {
              <small id="amount-error" class="app-error" aria-live="polite">
                @if (form.controls.amount.hasError('required')) {
                  El monto es obligatorio.
                } @else if (form.controls.amount.hasError('amountPositive')) {
                  El monto debe ser mayor que 0.
                } @else if (form.controls.amount.hasError('amountMax')) {
                  El monto no puede superar 999,999,999,999.99.
                } @else if (form.controls.amount.hasError('amountDecimals')) {
                  El monto admite hasta 2 decimales.
                } @else {
                  Ingresa un monto válido.
                }
              </small>
            }
          </div>

          <div class="app-field">
            <label for="currency_id" class="app-label">Moneda</label>
            <p-select
              inputId="currency_id"
              formControlName="currency_id"
              [options]="currencyOptions()"
              optionLabel="label"
              optionValue="value"
              placeholder="Selecciona la moneda"
              [loading]="loadingOptions()"
              [fluid]="true"
              [invalid]="isInvalid('currency_id')"
              [attr.aria-invalid]="isInvalid('currency_id')"
              [attr.aria-describedby]="isInvalid('currency_id') ? 'currency_id-error' : null"
            />
            @if (isInvalid('currency_id')) {
              <small id="currency_id-error" class="app-error" aria-live="polite">
                Selecciona la moneda.
              </small>
            }
            <small class="app-help">
              La moneda define el formato de los importes del préstamo.
            </small>
          </div>

          <div class="app-field">
            <label for="interest_type_id" class="app-label"> Tipo de interés </label>
            <p-select
              inputId="interest_type_id"
              formControlName="interest_type_id"
              [options]="interestTypeOptions()"
              optionLabel="label"
              optionValue="value"
              placeholder="Selecciona el tipo"
              [loading]="loadingOptions()"
              [fluid]="true"
              [invalid]="isInvalid('interest_type_id')"
              [attr.aria-invalid]="isInvalid('interest_type_id')"
              [attr.aria-describedby]="
                isInvalid('interest_type_id') ? 'interest_type_id-error' : null
              "
            />
            @if (isInvalid('interest_type_id')) {
              <small id="interest_type_id-error" class="app-error" aria-live="polite">
                Selecciona el tipo de interés.
              </small>
            }
            <small class="app-help">
              El porcentaje se calcula sobre el monto; el monto fijo es un interés en la moneda del
              préstamo.
            </small>
          </div>

          @if (isFixedInterest()) {
            <div class="app-field">
              <label for="fixed_interest_amount" class="app-label"> Interés fijo </label>
              <p-inputnumber
                inputId="fixed_interest_amount"
                formControlName="fixed_interest_amount"
                mode="decimal"
                [minFractionDigits]="0"
                [maxFractionDigits]="2"
                [useGrouping]="false"
                [fluid]="true"
                [invalid]="isInvalid('fixed_interest_amount')"
                [attr.aria-invalid]="isInvalid('fixed_interest_amount')"
                [attr.aria-describedby]="
                  isInvalid('fixed_interest_amount') ? 'fixed_interest_amount-error' : null
                "
              />
              @if (isInvalid('fixed_interest_amount')) {
                <small id="fixed_interest_amount-error" class="app-error" aria-live="polite">
                  @if (form.controls.fixed_interest_amount.hasError('required')) {
                    El interés fijo es obligatorio.
                  } @else if (
                    form.controls.fixed_interest_amount.hasError('fixedInterestPositive')
                  ) {
                    El interés fijo debe ser mayor que 0.
                  } @else if (form.controls.fixed_interest_amount.hasError('fixedInterestMax')) {
                    El interés fijo no puede superar 999,999,999,999.99.
                  } @else if (
                    form.controls.fixed_interest_amount.hasError('fixedInterestDecimals')
                  ) {
                    El interés fijo admite hasta 2 decimales.
                  } @else {
                    Ingresa un interés fijo válido.
                  }
                </small>
              }
            </div>
          } @else {
            <div class="app-field">
              <label for="interest_rate" class="app-label"> Tasa de interés </label>
              <p-inputnumber
                inputId="interest_rate"
                formControlName="interest_rate"
                mode="decimal"
                suffix=" %"
                [min]="0"
                [max]="100"
                [minFractionDigits]="0"
                [maxFractionDigits]="2"
                [useGrouping]="false"
                [fluid]="true"
                [invalid]="isInvalid('interest_rate')"
                [attr.aria-invalid]="isInvalid('interest_rate')"
                [attr.aria-describedby]="isInvalid('interest_rate') ? 'interest_rate-error' : null"
              />
              @if (isInvalid('interest_rate')) {
                <small id="interest_rate-error" class="app-error" aria-live="polite">
                  @if (form.controls.interest_rate.hasError('required')) {
                    La tasa es obligatoria.
                  } @else if (form.controls.interest_rate.hasError('interestRateRange')) {
                    La tasa debe estar entre 0 y 100.
                  } @else if (form.controls.interest_rate.hasError('interestRateDecimals')) {
                    La tasa admite hasta 2 decimales.
                  } @else {
                    Ingresa una tasa válida.
                  }
                </small>
              }
            </div>
          }

          <div class="app-field">
            <label for="payment_modality_id" class="app-label"> Modalidad de pago </label>
            <p-select
              inputId="payment_modality_id"
              formControlName="payment_modality_id"
              [options]="modalities()"
              optionLabel="name"
              optionValue="id"
              placeholder="Selecciona la modalidad"
              [loading]="loadingOptions()"
              [fluid]="true"
              [invalid]="isInvalid('payment_modality_id')"
              [attr.aria-invalid]="isInvalid('payment_modality_id')"
              [attr.aria-describedby]="
                isInvalid('payment_modality_id') ? 'payment_modality_id-error' : null
              "
            />
            @if (isInvalid('payment_modality_id')) {
              <small id="payment_modality_id-error" class="app-error" aria-live="polite">
                Selecciona la modalidad de pago.
              </small>
            }
            <small class="app-help"> Es informativa: no altera el vencimiento ni los pagos. </small>
          </div>

          <div class="app-field">
            <label for="disbursement_date" class="app-label"> Fecha de desembolso </label>
            <p-datepicker
              inputId="disbursement_date"
              formControlName="disbursement_date"
              dateFormat="dd/mm/yy"
              [maxDate]="today"
              [readonlyInput]="true"
              [showIcon]="true"
              appendTo="body"
              [fluid]="true"
              [invalid]="isInvalid('disbursement_date') || showDisbursementInFuture()"
              [attr.aria-invalid]="isInvalid('disbursement_date') || showDisbursementInFuture()"
              [attr.aria-describedby]="
                isInvalid('disbursement_date') || showDisbursementInFuture()
                  ? 'disbursement_date-error'
                  : null
              "
            />
            @if (isInvalid('disbursement_date')) {
              <small id="disbursement_date-error" class="app-error" aria-live="polite">
                La fecha de desembolso es obligatoria.
              </small>
            } @else if (showDisbursementInFuture()) {
              <small id="disbursement_date-error" class="app-error" aria-live="polite">
                La fecha de desembolso no puede ser futura.
              </small>
            }
          </div>

          <div class="app-field">
            <label for="due_date" class="app-label"> Fecha límite (opcional) </label>
            <p-datepicker
              inputId="due_date"
              formControlName="due_date"
              dateFormat="dd/mm/yy"
              [minDate]="dueDateMin()"
              [readonlyInput]="true"
              [showIcon]="true"
              appendTo="body"
              [fluid]="true"
              [invalid]="showDueBeforeDisbursement() || showDueBeforePayment()"
              [attr.aria-invalid]="showDueBeforeDisbursement() || showDueBeforePayment()"
              [attr.aria-describedby]="
                showDueBeforeDisbursement() || showDueBeforePayment() ? 'due_date-error' : null
              "
            />
            @if (showDueBeforeDisbursement()) {
              <small id="due_date-error" class="app-error" aria-live="polite">
                La fecha límite no puede ser anterior a la fecha de desembolso.
              </small>
            } @else if (showDueBeforePayment()) {
              <small id="due_date-error" class="app-error" aria-live="polite">
                La fecha límite no puede ser anterior a la fecha de un pago vigente.
              </small>
            } @else {
              <small class="app-help">
                Sin fecha límite el préstamo no vence por calendario.
              </small>
            }
          </div>

          <div class="app-field app-span-2">
            <label for="description" class="app-label">Descripción</label>
            <textarea
              id="description"
              pTextarea
              formControlName="description"
              rows="3"
              class="w-full"
              placeholder="Opcional"
            ></textarea>
          </div>
        </div>

        <div class="app-divider space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h4 class="app-heading">Beneficiarios (opcional)</h4>
            @if (!isLockedByPayments()) {
              <p-button
                type="button"
                label="Agregar beneficiario"
                icon="pi pi-plus"
                severity="secondary"
                [text]="true"
                (onClick)="addBeneficiary()"
              />
            }
          </div>

          <p class="app-help">
            Los beneficiarios son las personas que aportan el capital del préstamo. Si no agregas
            ninguno, el capital lo aporta el prestamista. Si agregas, la suma debe ser igual al
            monto del préstamo.
          </p>

          @if (isLockedByPayments()) {
            <p-message severity="info" styleClass="w-full">
              Los beneficiarios y sus montos no se pueden modificar con pagos vigentes.
            </p-message>
          }

          <div formArrayName="beneficiaries" class="space-y-3">
            @for (row of beneficiaries.controls; track row; let i = $index) {
              <div [formGroupName]="i" class="app-form-grid">
                <div class="app-field">
                  <label [for]="'beneficiary_person_' + i" class="app-label">Persona</label>
                  <p-select
                    [inputId]="'beneficiary_person_' + i"
                    formControlName="person_id"
                    [options]="beneficiaryOptions()"
                    optionLabel="label"
                    optionValue="value"
                    [filter]="true"
                    filterBy="label"
                    placeholder="Selecciona una persona"
                    [loading]="loadingOptions()"
                    [fluid]="true"
                    [invalid]="isBeneficiaryInvalid(i)"
                    [disabled]="isLockedByPayments()"
                  />
                </div>

                <div class="app-field">
                  <label [for]="'beneficiary_amount_' + i" class="app-label">Monto</label>
                  <p-inputnumber
                    [inputId]="'beneficiary_amount_' + i"
                    formControlName="amount"
                    mode="decimal"
                    [min]="0"
                    [minFractionDigits]="0"
                    [maxFractionDigits]="2"
                    [useGrouping]="false"
                    [fluid]="true"
                    [invalid]="isBeneficiaryInvalid(i)"
                    [disabled]="isLockedByPayments()"
                  />
                  @if (!isLockedByPayments()) {
                    <p-button
                      type="button"
                      label="Quitar"
                      icon="pi pi-trash"
                      severity="danger"
                      [text]="true"
                      (onClick)="removeBeneficiary(i)"
                    />
                  }
                </div>
              </div>
            }
          </div>

          @if (beneficiaries.length === 0) {
            <p class="app-help">Sin beneficiarios: el capital lo aporta el prestamista.</p>
          } @else {
            <p class="app-help" aria-live="polite">
              Total asignado:
              <span class="font-medium app-text tabular-nums">
                {{ formatAmount(assignedTotal()) }}
              </span>
              de
              <span class="font-medium app-text tabular-nums">
                {{ formatAmount(form.controls.amount.value ?? 0) }} </span
              >.
              @if (beneficiaryDifference() > 0.004) {
                Faltan {{ formatAmount(beneficiaryDifference()) }}.
              } @else if (beneficiaryDifference() < -0.004) {
                Sobran {{ formatAmount(-beneficiaryDifference()) }}.
              } @else {
                Reparto completo.
              }
            </p>
          }

          @if (showBeneficiaryError()) {
            <small id="beneficiaries-error" class="app-error" aria-live="polite">
              @if (form.hasError('beneficiariesIncomplete')) {
                Indica la persona y un monto mayor a 0 en cada beneficiario.
              } @else if (form.hasError('beneficiariesDebtor')) {
                El deudor no puede ser beneficiario de su propio préstamo.
              } @else if (form.hasError('beneficiariesDuplicate')) {
                No se puede repetir una persona como beneficiario.
              } @else if (form.hasError('beneficiariesMismatch')) {
                La suma de los beneficiarios debe ser igual al monto del préstamo.
              }
            </small>
          }
        </div>

        <div class="app-actions">
          <p-button
            type="button"
            label="Cancelar"
            severity="secondary"
            [outlined]="true"
            [disabled]="isSaving()"
            (onClick)="onVisibleChange(false)"
          />
          <p-button
            type="submit"
            [label]="mode() === 'edit' ? 'Guardar cambios' : 'Guardar'"
            icon="pi pi-check"
            [loading]="isSaving()"
            [disabled]="isSaving() || optionsError() || noPeople()"
          />
        </div>
      </form>
    </p-dialog>
  `,
})
export class LoanFormDialogComponent implements OnInit {
  private readonly loansService = inject(LoansService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly loan = input<Loan | null>(null);
  readonly saved = output<'create' | 'edit'>();
  readonly closed = output<void>();

  readonly visible = signal<boolean>(true);
  readonly isSaving = signal<boolean>(false);
  readonly formError = signal<string | null>(null);
  readonly optionsError = signal<boolean>(false);
  readonly loadingOptions = signal<boolean>(true);
  readonly people = signal<LoanPerson[]>([]);
  readonly currencies = signal<CatalogOption[]>([]);
  readonly modalities = signal<CatalogOption[]>([]);
  readonly interestTypes = signal<CatalogOption[]>([]);
  readonly isFixedInterest = signal<boolean>(false);
  readonly beneficiariesLoading = signal<boolean>(false);

  readonly today = startOfToday();
  readonly mode = computed<'create' | 'edit'>(() => (this.loan() ? 'edit' : 'create'));
  readonly title = computed(() => (this.loan() ? 'Editar préstamo' : 'Registrar préstamo'));
  readonly isLockedByPayments = computed<boolean>(
    () => (this.loan()?.active_payments_count ?? 0) > 0,
  );
  readonly noPeople = computed<boolean>(
    () =>
      !this.loan() && !this.loadingOptions() && !this.optionsError() && this.people().length === 0,
  );
  readonly personOptions = computed(() =>
    this.people().map((person) => ({ label: personLabel(person), value: person.id })),
  );
  beneficiaryOptions(): { label: string; value: string }[] {
    const debtorId =
      (this.form?.controls.person_id.getRawValue() as string | null) ??
      this.loan()?.person_id ??
      null;
    return this.personOptions().filter((option) => option.value !== debtorId);
  }
  readonly currencyOptions = computed(() =>
    this.currencies().map((currency) => ({
      label: `${currency.code} — ${currency.name}`,
      value: currency.id,
    })),
  );
  readonly interestTypeOptions = computed(() =>
    this.interestTypes().map((type) => ({ label: type.name, value: type.id })),
  );

  form!: FormGroup<LoanFormControls>;
  private latestPaymentDate: Date | null = null;
  private initialDueDate: Date | null = null;

  get beneficiaries(): FormArray<BeneficiaryForm> {
    return this.form.controls.beneficiaries;
  }

  ngOnInit(): void {
    const loan = this.loan();
    this.latestPaymentDate = parseDateOnly(loan?.latest_active_payment_date ?? null);
    this.initialDueDate = parseDateOnly(loan?.due_date ?? null);

    this.form = new FormGroup<LoanFormControls>(
      {
        person_id: new FormControl<string | null>(null, {
          validators: [Validators.required],
        }),
        amount: new FormControl<number | null>(null, {
          validators: [requiredNumber, amountValidator],
        }),
        currency_id: new FormControl<string | null>(null, {
          validators: [Validators.required],
        }),
        interest_type_id: new FormControl<string | null>(null, {
          validators: [Validators.required],
        }),
        interest_rate: new FormControl<number | null>(null),
        fixed_interest_amount: new FormControl<number | null>(null),
        disbursement_date: new FormControl<Date | null>(null, {
          validators: [requiredDate],
        }),
        due_date: new FormControl<Date | null>(null),
        payment_modality_id: new FormControl<string | null>(null, {
          validators: [Validators.required],
        }),
        description: new FormControl('', { nonNullable: true }),
        beneficiaries: new FormArray<BeneficiaryForm>([]),
      },
      {
        validators: [
          loanDatesValidator({
            today: this.today,
            latestPaymentDate: this.latestPaymentDate,
            initialDueDate: this.initialDueDate,
          }),
          beneficiariesValidator,
        ],
      },
    );

    if (loan) {
      this.form.patchValue({
        person_id: loan.person_id,
        amount: loan.amount,
        currency_id: loan.currency_id,
        interest_type_id: loan.interest_type_id,
        interest_rate: loan.interest_rate,
        fixed_interest_amount: loan.fixed_interest_amount,
        disbursement_date: parseDateOnly(loan.disbursement_date),
        due_date: parseDateOnly(loan.due_date),
        payment_modality_id: loan.payment_modality_id,
        description: loan.description ?? '',
      });
      this.form.controls.person_id.disable();

      if (loan.active_payments_count > 0) {
        this.form.controls.amount.disable();
        this.form.controls.interest_type_id.disable();
        this.form.controls.interest_rate.disable();
        this.form.controls.fixed_interest_amount.disable();
        this.form.controls.currency_id.disable();
        this.form.controls.disbursement_date.disable();
      }

      void this.loadBeneficiaries(loan.id);
    }

    this.form.controls.interest_type_id.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((typeId) => {
        this.applyInterestType(typeId);
      });

    this.form.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.formError()) {
        this.formError.set(null);
      }
    });

    void this.loadOptions();
  }

  async loadOptions(): Promise<void> {
    this.loadingOptions.set(true);
    this.optionsError.set(false);

    const [peopleResult, currenciesResult, modalitiesResult, interestTypesResult] =
      await Promise.allSettled([
        this.loansService.listPeople(),
        this.loansService.listCurrencies(),
        this.loansService.listPaymentModalities(),
        this.loansService.listInterestTypes(),
      ]);

    if (peopleResult.status === 'fulfilled') {
      this.people.set(peopleResult.value);
    } else if (!this.loan()) {
      this.optionsError.set(true);
    }

    if (currenciesResult.status === 'fulfilled') {
      this.currencies.set(currenciesResult.value);

      if (!this.loan()) {
        const preferred =
          currenciesResult.value.find((currency) => currency.code === 'PEN') ??
          currenciesResult.value[0];

        if (preferred) {
          this.form.controls.currency_id.setValue(preferred.id);
        } else {
          this.optionsError.set(true);
        }
      }
    } else if (!this.loan()) {
      this.optionsError.set(true);
    }

    if (modalitiesResult.status === 'fulfilled') {
      this.modalities.set(modalitiesResult.value);
    } else {
      this.optionsError.set(true);
    }

    if (interestTypesResult.status === 'fulfilled') {
      this.interestTypes.set(interestTypesResult.value);

      if (!this.loan()) {
        const preferred =
          interestTypesResult.value.find((type) => type.code === INTEREST_TYPE_PERCENTAGE) ??
          interestTypesResult.value[0];

        if (preferred) {
          this.form.controls.interest_type_id.setValue(preferred.id);
        } else {
          this.optionsError.set(true);
        }
      }

      this.applyInterestType(this.form.controls.interest_type_id.value);
    } else {
      this.optionsError.set(true);
    }

    this.loadingOptions.set(false);
  }

  private applyInterestType(typeId: string | null): void {
    const type = this.interestTypes().find((item) => item.id === typeId);
    if (!type) {
      return;
    }

    const isFixed = type.code === INTEREST_TYPE_FIXED_AMOUNT;
    this.isFixedInterest.set(isFixed);

    const rate = this.form.controls.interest_rate;
    const fixed = this.form.controls.fixed_interest_amount;
    const canReset = !this.isLockedByPayments();

    if (isFixed) {
      if (canReset) {
        rate.setValue(null, { emitEvent: false });
      }
      rate.clearValidators();
      fixed.setValidators([requiredNumber, fixedInterestValidator]);
    } else {
      if (canReset) {
        fixed.setValue(null, { emitEvent: false });
      }
      fixed.clearValidators();
      rate.setValidators([requiredNumber, interestRateValidator]);
    }

    rate.updateValueAndValidity({ emitEvent: false });
    fixed.updateValueAndValidity({ emitEvent: false });
  }

  addBeneficiary(personId: string | null = null, amount: number | null = null): void {
    this.beneficiaries.push(
      new FormGroup<BeneficiaryControls>({
        person_id: new FormControl<string | null>(personId, {
          validators: [Validators.required],
        }),
        amount: new FormControl<number | null>(amount, {
          validators: [requiredNumber, amountValidator],
        }),
      }),
    );
  }

  removeBeneficiary(index: number): void {
    this.beneficiaries.removeAt(index);
  }

  async loadBeneficiaries(loanId: string): Promise<void> {
    this.beneficiariesLoading.set(true);

    try {
      const rows: LoanBeneficiary[] = await this.loansService.listBeneficiaries(loanId);
      this.beneficiaries.clear();

      // La fila implícita del prestamista no se edita como beneficiario explícito.
      for (const row of rows.filter((item) => !item.is_implicit)) {
        this.addBeneficiary(row.person_id, row.amount);
      }

      if (this.isLockedByPayments()) {
        this.beneficiaries.disable({ emitEvent: false });
      }

      this.beneficiaries.markAsPristine();
    } catch {
      this.optionsError.set(true);
    } finally {
      this.beneficiariesLoading.set(false);
    }
  }

  assignedTotal(): number {
    return this.beneficiaries.getRawValue().reduce((total, row) => total + (row.amount ?? 0), 0);
  }

  beneficiaryDifference(): number {
    return (this.form.controls.amount.value ?? 0) - this.assignedTotal();
  }

  isBeneficiaryInvalid(index: number): boolean {
    const row = this.beneficiaries.at(index);
    return row.invalid && (row.touched || row.dirty);
  }

  showBeneficiaryError(): boolean {
    if (!this.beneficiaries.touched && !this.beneficiaries.dirty) {
      return false;
    }

    return (
      this.form.hasError('beneficiariesIncomplete') ||
      this.form.hasError('beneficiariesDebtor') ||
      this.form.hasError('beneficiariesDuplicate') ||
      this.form.hasError('beneficiariesMismatch')
    );
  }

  currentCurrencyCode(): string | null {
    const currencyId = this.form.controls.currency_id.value;
    return this.currencies().find((currency) => currency.id === currencyId)?.code ?? null;
  }

  formatAmount(value: number): string {
    return formatCurrency(value, this.currentCurrencyCode());
  }

  isInvalid(field: keyof LoanFormControls): boolean {
    return isControlInvalid(this.form.controls[field]);
  }

  showDisbursementInFuture(): boolean {
    return this.form.hasError('disbursementInFuture') && this.datesTouched();
  }

  showDueBeforeDisbursement(): boolean {
    return this.form.hasError('dueBeforeDisbursement') && this.datesTouched();
  }

  showDueBeforePayment(): boolean {
    return this.form.hasError('dueBeforePayment') && this.datesTouched();
  }

  dueDateMin(): Date | null {
    if (!this.form) {
      return this.latestPaymentDate;
    }

    const disbursement = this.form.controls.disbursement_date.value;
    if (!disbursement) {
      return this.latestPaymentDate;
    }
    if (!this.latestPaymentDate) {
      return disbursement;
    }

    return disbursement.getTime() >= this.latestPaymentDate.getTime()
      ? disbursement
      : this.latestPaymentDate;
  }

  onVisibleChange(value: boolean): void {
    if (canCloseDialog(value, this.isSaving())) {
      this.visible.set(value);
    }
  }

  async onSubmit(): Promise<void> {
    if (this.form.invalid || this.optionsError() || this.noPeople()) {
      this.form.markAllAsTouched();
      this.focusFirstInvalid();
      return;
    }

    this.isSaving.set(true);
    this.formError.set(null);

    try {
      const input = toLoanInput(
        this.form.getRawValue() as LoanFormRawValue,
        this.isFixedInterest(),
      );
      const loan = this.loan();

      if (loan) {
        await this.loansService.update(loan.id, input);
      } else {
        await this.loansService.create(input);
      }

      this.saved.emit(this.mode());
    } catch (error) {
      this.formError.set(
        error instanceof LoansError
          ? error.message
          : 'No se pudo guardar el préstamo. Inténtalo de nuevo.',
      );
    } finally {
      this.isSaving.set(false);
    }
  }

  private datesTouched(): boolean {
    const disbursement = this.form.controls.disbursement_date;
    const due = this.form.controls.due_date;
    return disbursement.dirty || disbursement.touched || due.dirty || due.touched;
  }

  private focusFirstInvalid(): void {
    const fieldOrder: (keyof LoanFormControls)[] = [
      'person_id',
      'amount',
      'interest_type_id',
      'interest_rate',
      'fixed_interest_amount',
      'disbursement_date',
      'due_date',
      'payment_modality_id',
      'description',
    ];

    // Se espera un ciclo para que los mensajes de error ya estén en el DOM.
    setTimeout(() => {
      let field = fieldOrder.find((name) => this.form.controls[name].invalid);

      if (!field) {
        if (this.form.hasError('disbursementInFuture')) {
          field = 'disbursement_date';
        } else if (
          this.form.hasError('dueBeforeDisbursement') ||
          this.form.hasError('dueBeforePayment')
        ) {
          field = 'due_date';
        }
      }

      if (!field) {
        return;
      }

      const element = this.host.nativeElement.querySelector<HTMLElement>(`#${field}`);
      if (!element) {
        return;
      }

      element.focus();
      element.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  }
}
