import { getRenderingEngine } from "@cornerstonejs/core";

export const onResize = () => {
  const re = getRenderingEngine("myRenderingEngine");
  if (re) re.resize();
};
