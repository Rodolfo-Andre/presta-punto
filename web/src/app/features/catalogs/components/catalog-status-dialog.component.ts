import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { canCloseDialog } from '../../../shared/forms/dialog-state';
import { Catalog, CatalogUsage } from '../models/catalog.model';
import { CatalogsError, CatalogsService } from '../services/catalogs.service';

@Component({
  selector: 'app-catalog-status-dialog',
  imports: [ButtonModule, DialogModule, MessageModule, SkeletonModule],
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
      styleClass="app-dialog-sm"
      [header]="title()"
    >
      @if (actionError()) {
        <p-message severity="error" styleClass="w-full" aria-live="assertive">
          {{ actionError() }}
        </p-message>
      }

      @if (loading()) {
        <div class="app-stack" aria-busy="true" aria-live="polite">
          <span class="sr-only">Comprobando el uso del catálogo…</span>
          <p-skeleton width="90%" height="1rem" />
          <p-skeleton width="70%" height="1rem" />
        </div>
      } @else if (loadError()) {
        <div class="app-stack" role="alert" aria-live="assertive">
          <p-message severity="error" styleClass="w-full">
            No se pudo comprobar el uso del catálogo.
          </p-message>
          <p-button
            label="Reintentar"
            icon="pi pi-refresh"
            severity="secondary"
            [outlined]="true"
            (onClick)="loadUsage()"
          />
        </div>
      } @else if (blocked()) {
        <div class="app-stack">
          <p-message severity="error" styleClass="w-full">
            No se puede desactivar: está en uso por
            {{ countText(usage()?.loans_count ?? 0, 'préstamo', 'préstamos') }} y
            {{ countText(usage()?.people_count ?? 0, 'persona', 'personas') }}.
          </p-message>
          <p class="app-text-muted text-sm">
            Desactiva o reasigna esos registros antes de volver a intentarlo.
          </p>
        </div>
      } @else if (isDeactivating()) {
        <p class="app-text text-sm">
          El catálogo «{{ catalog().name }}» dejará de aparecer en los formularios nuevos. No se
          borra y puedes reactivarlo cuando quieras.
        </p>
      } @else {
        <p class="app-text text-sm">
          El catálogo «{{ catalog().name }}» volverá a estar disponible en los formularios.
        </p>
      }

      <div class="app-actions">
        @if (blocked() || loadError()) {
          <p-button
            type="button"
            label="Cerrar"
            severity="secondary"
            [outlined]="true"
            (onClick)="onVisibleChange(false)"
          />
        } @else {
          <p-button
            type="button"
            label="Cancelar"
            severity="secondary"
            [outlined]="true"
            [disabled]="isSaving()"
            (onClick)="onVisibleChange(false)"
          />
          @if (isDeactivating()) {
            <p-button
              type="button"
              label="Desactivar"
              icon="pi pi-ban"
              severity="danger"
              [loading]="isSaving()"
              [disabled]="isSaving() || loading()"
              (onClick)="confirm()"
            />
          } @else {
            <p-button
              type="button"
              label="Activar"
              icon="pi pi-check"
              [loading]="isSaving()"
              [disabled]="isSaving() || loading()"
              (onClick)="confirm()"
            />
          }
        }
      </div>
    </p-dialog>
  `,
})
export class CatalogStatusDialogComponent implements OnInit {
  private readonly catalogsService = inject(CatalogsService);

  readonly catalog = input.required<Catalog>();
  readonly changed = output<void>();
  readonly closed = output<void>();

  readonly visible = signal<boolean>(true);
  readonly loading = signal<boolean>(true);
  readonly loadError = signal<boolean>(false);
  readonly isSaving = signal<boolean>(false);
  readonly actionError = signal<string | null>(null);
  readonly usage = signal<CatalogUsage | null>(null);

  readonly isDeactivating = computed(() => this.catalog().is_active);
  readonly title = computed(() =>
    this.isDeactivating() ? 'Desactivar catálogo' : 'Activar catálogo',
  );
  readonly blocked = computed(() => this.isDeactivating() && (this.usage()?.total_count ?? 0) > 0);

  ngOnInit(): void {
    if (this.isDeactivating()) {
      void this.loadUsage();
      return;
    }

    this.loading.set(false);
  }

  async loadUsage(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(false);
    this.actionError.set(null);

    try {
      this.usage.set(await this.catalogsService.usage(this.catalog().id));
    } catch {
      this.loadError.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  countText(count: number, singular: string, plural: string): string {
    return `${count} ${count === 1 ? singular : plural}`;
  }

  onVisibleChange(value: boolean): void {
    if (canCloseDialog(value, this.isSaving())) {
      this.visible.set(value);
    }
  }

  async confirm(): Promise<void> {
    this.isSaving.set(true);
    this.actionError.set(null);

    try {
      await this.catalogsService.setActive(this.catalog().id, !this.catalog().is_active);
      this.changed.emit();
    } catch (error) {
      this.actionError.set(
        error instanceof CatalogsError
          ? error.message
          : 'No se pudo cambiar el estado del catálogo. Inténtalo de nuevo.',
      );
    } finally {
      this.isSaving.set(false);
    }
  }
}
