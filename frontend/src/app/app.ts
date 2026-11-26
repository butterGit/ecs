import { Component, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { FormsModule } from '@angular/forms';

type Item = { id: string; name: string };

@Component({
  selector: 'app-root',
  imports: [FormsModule],
  template: `
    <div class="app">
      <header class="app-header">
        <h1>Items</h1>
        <p class="subtitle">A sample app running on Docker + ECS</p>
      </header>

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
  styles: [],
})
export class App {
  private readonly http = inject(HttpClient);

  readonly items = signal<Item[]>([]);
  readonly loading = signal(false);
  name = '';

  constructor() {
    this.loadItems();
  }

  private loadItems() {
    this.loading.set(true);
    this.http.get<Item[]>('/items').subscribe({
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

    this.http.post<Item>('/items', { name: value }).subscribe({
      next: () => {
        this.name = '';
        this.loadItems();
      },
      error: (err) => console.error('Failed to add item', err),
    });
  }
}
