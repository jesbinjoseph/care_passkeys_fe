// Mirrors care_fe 3.1's `LoginResponse` (src/types/auth/auth.ts).
export type JwtTokenObtainPair = { access: string; refresh: string };
export type MfaAuthenticationToken = { temp_token: string };
export type LoginResponse = JwtTokenObtainPair | MfaAuthenticationToken;

// The subset of care_fe 3.1's `UserRead` this plug reads.
export type UserRead = {
  id: string;
  username: string;
  mfa_enabled?: boolean;
};

export type PluginMeta = Record<string, unknown> | undefined;

export type UserProfileSectionsProps = {
  user: UserRead;
  isOwnProfile: boolean;
  className?: string;
  __meta?: PluginMeta;
};

export type Passkey = {
  id: string;
  name: string;
  created_date: string;
  last_used_at: string | null;
  backed_up: boolean;
  device_type: "single_device" | "multi_device";
  transports: string[];
};
