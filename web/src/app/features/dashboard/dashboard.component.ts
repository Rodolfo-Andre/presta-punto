import { Component } from '@angular/core';

@Component({
  selector: 'app-dashboard',
  template: `
    <div class="space-y-4">
      <h1 class="text-2xl font-bold tracking-tight app-text">Dashboard</h1>
      <p class="app-text-muted text-sm">Resumen general y métricas de préstamos.</p>
    </div>
  `,
})
export class DashboardComponent {}
