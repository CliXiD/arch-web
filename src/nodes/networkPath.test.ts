import { describe, expect, it } from "vitest";

import type { Edge } from "../api/nodes";
import { pathsNeighbourhood, pathsOutgoingPage } from "../test/nodes";
import { networkPath } from "./networkPath";

const edgeOf = (uid: string) => pathsOutgoingPage.items.find((e) => e.uid === uid) as Edge;

describe("networkPath", () => {
  it("returns the caller, each via in order and the target, by name and the id for a node not in nodes", () => {
    expect(networkPath(pathsNeighbourhood, edgeOf("uid-p-calls-pay"))).toEqual([
      { id: "orders-api", name: "Orders API" },
      { id: "vpc-prod", name: "VPC prod" },
      { id: "transit-gw", name: "transit-gw" },
      { id: "payments-api", name: "Payments API" },
    ]);
  });

  it("returns undefined for an edge without a path", () => {
    expect(networkPath(pathsNeighbourhood, edgeOf("uid-p-calls-ledger"))).toBeUndefined();
    expect(networkPath(pathsNeighbourhood, edgeOf("uid-p-depends"))).toBeUndefined();
  });

  it("returns undefined when the neighbourhood has no paths", () => {
    expect(networkPath({ ...pathsNeighbourhood, paths: [] }, edgeOf("uid-p-calls-pay"))).toBeUndefined();
  });
});
