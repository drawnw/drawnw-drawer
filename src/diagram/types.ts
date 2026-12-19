// Node and edge components by type, for <ReactFlow nodeTypes edgeTypes>.
import { Link } from "./edges";
import { AreaFrame, Cloud, Device, Missing, None, Unknown } from "./nodes";

export const nodeTypes = { area: AreaFrame, device: Device, cloud: Cloud, unknown: Unknown, none: None, missing: Missing };
export const edgeTypes = { link: Link };
