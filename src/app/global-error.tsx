"use client";

import "./globals.css";
import ErrorScreen from "@/components/ErrorScreen";

// Substitui o layout principal quando o próprio layout falha.
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  return (
    <html lang="pt-PT">
      <body className="min-h-screen antialiased">
        <ErrorScreen digest={error.digest} />
      </body>
    </html>
  );
}
