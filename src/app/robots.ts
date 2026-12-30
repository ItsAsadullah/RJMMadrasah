import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/", "/dashboard/", "/student/", "/teacher/", "/login","/student-dashboard","/dashboard"],
      },
    ],
    sitemap: "https://rjmm.edu.bd/sitemap.xml",
    host: "https://rjmm.edu.bd",
  };
}
