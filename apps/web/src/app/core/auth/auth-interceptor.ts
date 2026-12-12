import { HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthService } from './auth';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const key = auth.apiKey();

  // Never override an explicit Authorization header, so the login probe's candidate key wins.
  const authReq =
    key && !req.headers.has('Authorization')
      ? req.clone({ setHeaders: { Authorization: `Bearer ${key}` } })
      : req;

  return next(authReq).pipe(
    catchError((err: HttpErrorResponse) => {
      // Only logout on 401 when authenticated; a probe 401 is handled inline by the login page.
      if (err.status === 401 && auth.isAuthenticated()) {
        auth.logout();
        router.navigate(['/login'], { queryParams: { expired: 1 } });
      }
      return throwError(() => err);
    }),
  );
};
