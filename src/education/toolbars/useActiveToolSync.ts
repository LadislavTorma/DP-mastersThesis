import { useEffect, useState } from "react";
import { subscribeActiveToolChanges } from "../../viewer/DCMviewer/ToolService";

export function useActiveToolSync(toolGroupId: string) {
  const [, setVersion] = useState(0);

  useEffect(() => {
    return subscribeActiveToolChanges(toolGroupId, () => {
      setVersion((v) => v + 1);
    });
  }, [toolGroupId]);
}