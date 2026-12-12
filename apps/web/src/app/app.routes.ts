import { Route } from '@angular/router';
import { authGuard } from './core/auth/auth-guard';
import { Login } from './features/login/login';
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
    ],
  },
  { path: '**', redirectTo: 'shipments' },
];
