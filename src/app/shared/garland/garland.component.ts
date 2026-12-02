import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'app-garland',
  template: `
    <svg class="garland" viewBox="0 0 1440 120" preserveAspectRatio="none" aria-hidden="true">
      <path
        d="M0,20 C120,80 240,80 360,45 C480,10 600,10 720,45 C840,80 960,80 1080,45 C1200,10 1320,10 1440,40"
        fill="none"
        stroke="rgba(62,33,24,0.65)"
        stroke-width="4"
      />
    </svg>
  `,
  styles: `
    :host {
      display: block;
      width: 100%;
    }
    .garland {
      width: 100%;
      height: auto;
      display: block;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GarlandComponent {}
