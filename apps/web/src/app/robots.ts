import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: ["/", "/privacy", "/terms", "/signup", "/login"], disallow: ["/api/", "/dashboard", "/plan", "/diary", "/workouts", "/progress", "/foods", "/settings", "/onboarding"] }],
  };
}
