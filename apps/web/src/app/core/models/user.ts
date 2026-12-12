export interface User {
  id: string;
  name: string;
  created_at: string;
}

export interface MeResponse {
  user: User;
}
