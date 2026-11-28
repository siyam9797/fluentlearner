import { useState } from "react";
import { httpLink, type TRPCLink } from "@trpc/client";
import superjson from "superjson";
import type { AppRouter } from "../../../server/routers";

type OnProgress = (percent: number) => void;

/**
 * Upload progress for a tRPC mutation:
 *   const { progress, trpc: options } = useUploadProgress();
 *   trpc.media.upload.useMutation({ trpc: options });
 */
export function useUploadProgress() {
  const [progress, setProgress] = useState(0);
  return {
    progress,
    trpc: { context: { onUploadProgress: setProgress as OnProgress } },
  };
}

/** fetch() can't report how much has been sent, so tracked uploads go through XMLHttpRequest. */
function xhrFetch(url: string, init: RequestInit, onProgress: OnProgress) {
  return new Promise<Response>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(init.method ?? "POST", url);
    xhr.withCredentials = true;
    new Headers(init.headers).forEach((value, name) =>
      xhr.setRequestHeader(name, value)
    );
    xhr.upload.onprogress = event => {
      if (event.lengthComputable)
        onProgress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onload = () => {
      // A proxy in front of the app answers with an HTML error page, not JSON.
      if (xhr.responseText.trimStart().startsWith("<"))
        return reject(
          new Error(
            xhr.status === 413
              ? "This file is larger than the server accepts."
              : `Upload failed (server error ${xhr.status}). Try again.`
          )
        );
      resolve(new Response(xhr.responseText, { status: xhr.status }));
    };
    xhr.onerror = () => reject(new TypeError("Upload failed. Try again."));
    xhr.onabort = () =>
      reject(new DOMException("Upload cancelled", "AbortError"));
    init.signal?.addEventListener("abort", () => xhr.abort());
    onProgress(0);
    xhr.send(init.body as XMLHttpRequestBodyInit);
  });
}

export const isTrackedUpload = (context: Record<string, unknown>) =>
  typeof context.onUploadProgress === "function";

/** Sends one tracked upload on its own, reporting to the caller's progress state. */
export const uploadLink: TRPCLink<AppRouter> = runtime => options =>
  httpLink<AppRouter>({
    url: "/api/trpc",
    transformer: superjson,
    fetch: (input, init) =>
      xhrFetch(
        String(input),
        init as RequestInit,
        options.op.context.onUploadProgress as OnProgress
      ),
  })(runtime)(options);
