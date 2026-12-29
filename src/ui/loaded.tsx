"use client";

import type { ReactNode } from "react";
import { Button, Message } from "./controls";
import type { Resource } from "./use-resource";

interface LoadedProps<T> {
  resource: Resource<T>;
  what: string;
  children: (data: T) => ReactNode;
}

/** Shared loading, failure and ready states for anything read from the local library. */
export function Loaded<T>({ resource, what, children }: LoadedProps<T>) {
  return (
    <>
      {resource.error && (
        <Message tone="bad">
          <p>{resource.error}</p>
          <div>
            <Button onClick={() => void resource.reload()}>Try again</Button>
          </div>
        </Message>
      )}
      {resource.data !== undefined
        ? children(resource.data)
        : resource.loading && (
            <p className="quiet" role="status">
              Loading {what}…
            </p>
          )}
    </>
  );
}
