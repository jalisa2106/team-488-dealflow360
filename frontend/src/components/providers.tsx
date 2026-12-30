"use client";

import React, { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { installMockFetch } from "@/lib/demo/mock-fetch";
import { DemoBanner } from "@/components/DemoBanner";

if (typeof window !== "undefined") {
  installMockFetch();
}

export function Providers({ children }: { children: React.ReactNode }) {
  if (typeof window !== "undefined") {
    installMockFetch();
  }

  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: (failureCount, error: any) => {
              if (error?.status === 401 || error?.status === 403) return false;
              return failureCount < 1;
            },
            refetchOnWindowFocus: false,
            staleTime: 1000 * 30,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      <DemoBanner />
      {children}
    </QueryClientProvider>
  );
}
