"use client";

import { Suspense } from "react";
import { StudyHub } from "@/components/study-hub";
import { ProtectedPage } from "@/components/auth-provider";

export default function DashboardPage() {
  return <ProtectedPage>
    <main className="mx-auto w-full max-w-5xl">
      <h1 className="sr-only">French learning dashboard</h1>
      <Suspense fallback={<p role="status">Loading…</p>}><StudyHub /></Suspense>
    </main>
  </ProtectedPage>;
}
