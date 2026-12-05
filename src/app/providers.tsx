"use client";

import type { Session } from "next-auth";
import { SessionProvider } from "next-auth/react";
import type { ReactNode } from "react";
import { FeedbackProvider } from "@/components/ui/feedback";

export function Providers({
  children,
  session,
}: {
  children: ReactNode;
  session?: Session | null;
}) {
  return (
    <SessionProvider key={session?.user?.id ?? "guest"} session={session}>
      <FeedbackProvider>{children}</FeedbackProvider>
    </SessionProvider>
  );
}
