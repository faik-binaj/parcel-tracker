import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { MeResponse } from '../models/user';

@Injectable({ providedIn: 'root' })
export class AuthApi {
  private readonly http = inject(HttpClient);

  // Explicit Bearer header so we can probe a key not yet committed to AuthService.
  me(key: string): Observable<MeResponse> {
    return this.http.get<MeResponse>('/api/me', {
      headers: new HttpHeaders({ Authorization: `Bearer ${key}` }),
    });
  }
}
