export type ReportingEdge = {
  previousParentId: string | null;
  newParentId: string | null;
  changedAt: string;
  operation: string;
};

type ReportingTree = Readonly<Record<string, { parentId: string | null; history: readonly ReportingEdge[] }>>;

/** A current reporting relationship cannot reveal actions from a gap in supervision. */
export function hasContinuousSupervision(tree: ReportingTree, viewer: string, seller: string, occurredAt: string): boolean {
  const start = Date.parse(occurredAt);
  if (!Number.isFinite(start) || seller === viewer) return false;

  const checkpoints = new Set([start]);
  const histories = new Map<string, { at: number; parent: string | null }[]>();
  for (const [memberId, member] of Object.entries(tree)) {
    let parent: string | null = null;
    let previousTime = -Infinity;
    const chain: { at: number; parent: string | null }[] = [];
    for (const [index, edge] of member.history.entries()) {
      const at = Date.parse(edge.changedAt);
      if (!Number.isFinite(at) || at < previousTime || edge.previousParentId !== parent || (index === 0) !== (edge.operation === "create")) {
        chain.length = 0;
        break;
      }
      if (parent !== edge.newParentId && index > 0) {
        if (at === start) checkpoints.add(start - 1);
        if (at >= start) checkpoints.add(at);
      }
      parent = edge.newParentId;
      previousTime = at;
      chain.push({ at, parent });
    }
    if (chain.length && parent === member.parentId) histories.set(memberId, chain);
  }

  for (const time of checkpoints) {
    const visited = new Set<string>();
    let member: string | null = seller;
    while (member !== viewer) {
      if (!member || visited.has(member)) return false;
      visited.add(member);
      const history = histories.get(member);
      let index = (history?.length ?? 0) - 1;
      while (history && index >= 0 && history[index].at > time) index--;
      if (!history || index < 0) return false;
      member = history[index].parent;
    }
  }
  return true;
}
