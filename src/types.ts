import type { ThemeId } from "./lib/validation";

export interface UserRow {
  id: string;
  username: string;
  email: string;
  password_hash: string;
  google_id: string | null;
  email_verified: number;
  display_name: string;
  bio: string;
  avatar_url: string;
  theme: ThemeId;
  is_active: number;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface LinkRow {
  id: string;
  user_id: string;
  title: string;
  url: string;
  position: number;
  is_enabled: number;
  created_at: string;
  updated_at: string;
}

export interface AppVariables {
  user: UserRow | null;
}

export type AppEnv = {
  Bindings: Env;
  Variables: AppVariables;
};
