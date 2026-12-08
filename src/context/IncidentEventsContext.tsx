import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from "react";

interface IncidentEventsContextValue {
  refreshTick: number;
  notifyIncidentChanged: () => void;
}

const IncidentEventsContext = createContext<IncidentEventsContextValue | null>(
  null
);

export function IncidentEventsProvider({ children }: { children: ReactNode }) {
  const [refreshTick, setRefreshTick] = useState(0);

  const notifyIncidentChanged = useCallback(() => {
    setRefreshTick((prev) => prev + 1);
  }, []);

  return (
    <IncidentEventsContext.Provider
      value={{ refreshTick, notifyIncidentChanged }}
    >
      {children}
    </IncidentEventsContext.Provider>
  );
}

export function useIncidentEvents(): IncidentEventsContextValue {
  const ctx = useContext(IncidentEventsContext);
  if (!ctx) {
    throw new Error(
      "useIncidentEvents must be used inside IncidentEventsProvider"
    );
  }
  return ctx;
}
