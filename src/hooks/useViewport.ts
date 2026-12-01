import { useMemo, useState } from 'react';
import { DEFAULT_VIEWPORT_ID, SUPPORTED_VIEWPORTS, ViewportConfig } from '../config';

export function useViewport(initialViewportId: string = DEFAULT_VIEWPORT_ID) {
  const [viewportId, setViewportId] = useState<string>(initialViewportId);

  const activeViewport: ViewportConfig = useMemo(() => {
    return (
      SUPPORTED_VIEWPORTS.find((vp) => vp.id === viewportId) ?? SUPPORTED_VIEWPORTS[0]
    );
  }, [viewportId]);

  return {
    viewportId,
    setViewportId,
    activeViewport,
    viewports: SUPPORTED_VIEWPORTS,
  };
}
