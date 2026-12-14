// Node and edge components by type, for <ReactFlow nodeTypes edgeTypes>.
import { Link } from "./edges";
import { Cloud, Device, Missing, SiteFrame, Unknown } from "./nodes";

export const nodeTypes = { site: SiteFrame, device: Device, cloud: Cloud, unknown: Unknown, missing: Missing };
export const edgeTypes = { link: Link };
