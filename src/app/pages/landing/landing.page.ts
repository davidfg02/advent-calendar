import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonContent, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { giftOutline, keyOutline, sparklesOutline } from 'ionicons/icons';

import { ChristmasSceneComponent } from '../../shared/christmas-scene/christmas-scene.component';

@Component({
  selector: 'app-landing',
  templateUrl: './landing.page.html',
  styleUrl: './landing.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonContent, IonIcon, RouterLink, ChristmasSceneComponent],
})
export class LandingPage {
  constructor() {
    addIcons({ giftOutline, keyOutline, sparklesOutline });
  }
}
