// Checks the drawnw file whenever it changes.
import { useEffect } from "react";
import { startChecking } from "@/usecase/command/check";
import { T } from "./text";

export function useCheck() {
  useEffect(() => startChecking(T.coreFailed), []);
}
