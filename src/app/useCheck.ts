// Checks the files whenever they change, and keeps the tab on the kind of the view shown.
import { useEffect } from "react";
import { startChecking } from "@/usecase/command/check";
import { startFollowingTabs } from "@/usecase/command/tabs";
import { T } from "./text";

export function useCheck() {
  useEffect(() => startChecking(T.coreFailed), []);
  useEffect(() => startFollowingTabs(), []);
}
