import {
  ApplicationConfig,
  importProvidersFrom,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  LucideAngularModule,
  Package,
  Store,
  ChevronRight,
  Eye,
  EyeOff,
  Info,
  CircleX,
  Plus,
  X,
  ChevronDown,
  CircleCheck,
} from 'lucide-angular';
import { appRoutes } from './app.routes';
import { authInterceptor } from './core/auth/auth-interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(appRoutes),
    provideHttpClient(withInterceptors([authInterceptor])),
    importProvidersFrom(
      LucideAngularModule.pick({
        Package,
        Store,
        ChevronRight,
        Eye,
        EyeOff,
        Info,
        CircleX,
        Plus,
        X,
        ChevronDown,
        CircleCheck,
      }),
    ),
  ],
};
