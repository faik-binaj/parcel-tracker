import { Route } from '@angular/router';
import { Login } from './features/login/login';
import { ShipmentList } from './features/shipments/shipment-list/shipment-list';
import { authGuard } from './core/auth/auth-guard';

export const appRoutes: Route[] = [
  { path: 'login', component: Login },
  {
    path: 'shipments',
    component: ShipmentList,
    canActivate: [authGuard],
  },
  { path: '', redirectTo: 'shipments', pathMatch: 'full' },
  { path: '**', redirectTo: 'shipments' },
];
