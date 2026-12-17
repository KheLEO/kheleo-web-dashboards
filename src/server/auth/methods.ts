import "server-only";

export interface AuthMethods {
  github: boolean;
  credentials: boolean;
}

export function authMethods(): AuthMethods {
  return {
    github: process.env.GITHUB_LOGIN_ENABLED === "true",
    credentials:
      process.env.NODE_ENV !== "production" &&
      !["production", "staging"].includes(process.env.APP_ENV ?? "development"),
  };
}
