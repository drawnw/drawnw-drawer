// Node and edge components by type, for <ReactFlow nodeTypes edgeTypes>.
import { Link, Tap } from "./edges";
import { AreaFrame, Cloud, Device, Missing, None, Segment, Unknown } from "./nodes";

export const nodeTypes = { area: AreaFrame, device: Device, cloud: Cloud, segment: Segment, unknown: Unknown, none: None, missing: Missing };
export const edgeTypes = { link: Link, tap: Tap };
