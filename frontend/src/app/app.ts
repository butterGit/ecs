import { Component, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { FormsModule } from '@angular/forms';

type Item = { id: string; name: string };
type Source = 'dynamo' | 'sql';

@Component({
  selector: 'app-root',
  imports: [FormsModule],
  template: `
    <div class="app">
      <header class="app-header">
        <h1>Items</h1>
        <p class="subtitle">A sample app running on Docker + ECS</p>
      </header>

      <div class="source-switch" role="tablist" aria-label="Data source">
        <button
          type="button"
          role="tab"
          class="source-switch__btn"
          [class.source-switch__btn--active]="source() === 'dynamo'"
          (click)="switchSource('dynamo')"
        >
          DynamoDB
        </button>
        <button
          type="button"
          role="tab"
          class="source-switch__btn"
          [class.source-switch__btn--active]="source() === 'sql'"
          (click)="switchSource('sql')"
        >
          SQLite
        </button>
      </div>

      <form class="add-form" (submit)="addItem($event)">
        <input
          class="add-form__input"
          [(ngModel)]="name"
          name="name"
          placeholder="Item name"
          required
        />
        <button class="add-form__button" type="submit" [disabled]="!name.trim()">Add</button>
      </form>

      @if (loading()) {
        <p class="state">Loading...</p>
      }

      <ul class="items">
        @for (item of items(); track item.id) {
          <li class="items__item">{{ item.name }}</li>
        } @empty {
          <li class="items__empty">No items yet. Add one above.</li>
        }
      </ul>
    </div>
  `,
  styles: [`
    .source-switch {
      display: flex;
      gap: 0.25rem;
      margin: 0 0 1rem;
    }
    .source-switch__btn {
      border: 1px solid #d0d7de;
      background: #fff;
      color: #57606a;
      padding: 0.35rem 0.75rem;
      border-radius: 6px;
      cursor: pointer;
      font-size: 0.85rem;
    }
    .source-switch__btn--active {
      background: #0969da;
      border-color: #0969da;
      color: #fff;
    }
  `],
})
export class App {
  private readonly http = inject(HttpClient);

  readonly items = signal<Item[]>([]);
  readonly loading = signal(false);
  readonly source = signal<Source>('dynamo');
  name = '';

  constructor() {
    this.loadItems();
  }

  switchSource(src: Source) {
    if (this.source() === src) {
      return;
    }
    this.source.set(src);
    this.loadItems();
  }

  private loadItems() {
    this.loading.set(true);
    this.http.get<Item[]>(`/items?source=${this.source()}`).subscribe({
      next: (items) => {
        this.items.set(items);
        this.loading.set(false);
      },
      error: (err) => {
        console.error('Failed to load items', err);
        this.loading.set(false);
      },
    });
  }

  addItem(event: Event) {
    event.preventDefault();
    const value = this.name.trim();
    if (!value) {
      return;
    }

    this.http.post<Item>(`/items?source=${this.source()}`, { name: value }).subscribe({
      next: () => {
        this.name = '';
        this.loadItems();
      },
      error: (err) => console.error('Failed to add item', err),
    });
  }
}
