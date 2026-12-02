import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'app-welcome-poster',
  templateUrl: './welcome-poster.component.html',
  styleUrl: './welcome-poster.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WelcomePosterComponent {
  readonly title = input.required<string>();
  readonly message = input.required<string>();
  readonly signature = input<string | null>(null);
  readonly eyebrow = input('Tu calendario de adviento');
  readonly titleId = input<string | null>(null);
}
