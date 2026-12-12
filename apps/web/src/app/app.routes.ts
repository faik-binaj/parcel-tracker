import { Route } from '@angular/router';
import { authGuard } from './core/auth/auth-guard';
import { Login } from './features/login/login';
import { NotFound } from './features/not-found/not-found';
import { ShipmentDetail } from './features/shipments/shipment-detail/shipment-detail';
import { ShipmentList } from './features/shipments/shipment-list/shipment-list';
import { Shell } from './layout/shell/shell';

export const appRoutes: Route[] = [
  { path: 'login', component: Login },
  {
    // Every signed-in page shares the shell (top bar, new-shipment form), guarded once here.
    path: '',
    component: Shell,
    canActivate: [authGuard],
    children: [
      { path: 'shipments', component: ShipmentList },
      { path: 'shipments/:id', component: ShipmentDetail },
      { path: '', redirectTo: 'shipments', pathMatch: 'full' },
      // Inside the shell, so a mistyped URL keeps the top bar and a signed-out user is still sent to log in first.
      { path: '**', component: NotFound },
    ],
  },
];
