"use client";

import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink, splitLink, TRPCClientError } from "@trpc/client";
import superjson from "superjson";
import { trpc } from "@/lib/trpc";
import { isTrackedUpload, uploadLink } from "@/lib/uploadProgress";
import { UNAUTHED_ERR_MSG } from "@shared/const";
import App from "@/App";
import {
  PublicDataProvider,
  type PublicData,
} from "@/contexts/PublicDataContext";
import MetaPageView from "@/components/MetaPageView";

function makeQueryClient() {
  const client = new QueryClient({
    defaultOptions: {
      // Coming back to the tab must not reload data under a form: that threw away unsaved typing.
      queries: {
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        // Moving between pages shows what was just loaded instead of waiting on the server again.
        staleTime: 30_000,
      },
    },
  });
  const redirect = (error: unknown) => {
    if (
      error instanceof TRPCClientError &&
      error.message === UNAUTHED_ERR_MSG
    ) {
      window.location.href = window.location.pathname.startsWith("/student")
        ? "/student"
        : "/admin";
    }
  };
  client.getQueryCache().subscribe(event => {
    if (event.type === "updated" && event.action.type === "error")
      redirect(event.query.state.error);
  });
  client.getMutationCache().subscribe(event => {
    if (event.type === "updated" && event.action.type === "error")
      redirect(event.mutation.state.error);
  });
  return client;
}

export default function ClientApp(initialData: PublicData) {
  const [queryClient] = useState(makeQueryClient);
  const [trpcClient] = useState(() =>
    trpc.createClient({
      links: [
        splitLink({
          condition: op => isTrackedUpload(op.context),
          true: uploadLink,
          false: httpBatchLink({
            url: "/api/trpc",
            transformer: superjson,
            fetch: (input, init) =>
              fetch(input, { ...init, credentials: "include" }),
          }),
        }),
      ],
    })
  );

  return (
    <trpc.Provider client={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>
        <PublicDataProvider value={initialData}>
          <MetaPageView config={initialData.metaConfig} />
          <App />
        </PublicDataProvider>
      </QueryClientProvider>
    </trpc.Provider>
  );
}
